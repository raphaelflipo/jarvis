import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { ENGINE_BYTES, ENGINE_CACHE, ENGINE_FILES, engineURL, legacyEngineCache } from '../engine.js';

const scope = 'https://example.test/jarvis/app/';
const shell = 'jarvis-local-shell-3.3.0-rc.2-web.6';
const modelCache = 'jarvis-local-models-v1';
const partialCache = 'jarvis-local-downloads-v1';
const files = Object.keys(ENGINE_FILES);
const digest = data => createHash('sha256').update(data).digest('hex');
const engine = readFileSync(new URL('../engine.js', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const fixture = file => 'fixture: ' + file;
const mockWorker = files.reduce((script, file) =>
  script.replace(ENGINE_FILES[file], digest(fixture(file))), engine.replaceAll('export ', '')) +
  '\n' + worker.replace(/^import .*?;\n/, '');

function createWorker() {
  const handlers = new Map();
  const storage = new Map();
  const fetched = [];
  let online = true, corrupt = false;
  const href = input => new URL(typeof input === 'string' ? input : input.url, scope).href;
  async function fetch(input) {
    if (!online) throw new TypeError('Network unavailable');
    const url = new URL(href(input));
    fetched.push(url.href);
    if (!url.pathname.includes('/vendor/')) return new Response(url.href);
    const file = url.pathname.split('/').at(-1);
    return new Response(corrupt && file.endsWith('.wasm') ? 'wrong release' : fixture(file));
  }
  const caches = {
    async open(name) {
      if (!storage.has(name)) storage.set(name, new Map());
      const saved = storage.get(name);
      return {
        async addAll(requests) {
          for (const request of requests) saved.set(href(request), await fetch(request));
        },
        async match(file, { ignoreSearch } = {}) {
          const url = new URL(href(file));
          if (ignoreSearch) url.search = '';
          const response = saved.get(url.href);
          if (!response) return undefined;
          const body = await response.text();
          saved.set(url.href, new Response(body));
          return new Response(body);
        },
        async put(file, response) { saved.set(href(file), response); },
      };
    },
    async keys() { return Array.from(storage.keys()); },
    async delete(name) { return storage.delete(name); },
  };
  const self = {
    registration: { scope },
    location: new URL(scope),
    clients: { async claim() {} },
    addEventListener(name, handler) { handlers.set(name, handler); },
  };
  runInNewContext(mockWorker, { self, URL, Request, Response, caches, fetch, crypto: webcrypto });
  function event(name, request) {
    const jobs = [];
    let response;
    handlers.get(name)({
      request,
      waitUntil(job) { jobs.push(job); },
      respondWith(value) { response = value; },
    });
    return { jobs: Promise.all(jobs), response };
  }
  return {
    event, caches, fetched,
    fetchEngine(file, options) { return event('fetch', new Request(engineURL(file, scope), options)).response; },
    offline() { online = false; },
    corrupt(flag) { corrupt = flag; },
  };
}

test('all three vendored engine assets have the pinned release fingerprints', () => {
  let bytes = 0;
  for (const file of files) {
    const asset = readFileSync(new URL('../vendor/' + file, import.meta.url));
    assert.equal(digest(asset), ENGINE_FILES[file]);
    bytes += asset.byteLength;
    if (file.endsWith('.wasm')) assert.equal(WebAssembly.validate(asset), true);
  }
  assert.equal(bytes, ENGINE_BYTES);
});

test('shell install leaves the engine on demand and keeps language requests offline', async () => {
  const sw = createWorker();
  await sw.event('install').jobs;
  await sw.event('activate').jobs;
  assert.ok(sw.fetched.length > 0);
  assert.ok(sw.fetched.every(url => !url.includes('/vendor/')));
  const scopes = await sw.caches.keys();
  assert.ok(scopes.includes(shell));
  sw.offline();
  const f = sw.event('fetch', new Request(scope + '?lang=en'));
  assert.equal(await (await f.response).text(), scope);
});

test('a concurrent engine load fetches a single complete release for later offline use', async () => {
  const sw = createWorker();
  const live = await Promise.all(files.map(file => sw.fetchEngine(file)));
  for (const [i, response] of live.entries()) assert.equal(await response.text(), fixture(files[i]));
  sw.offline();
  for (const file of files) assert.equal(await (await sw.fetchEngine(file)).text(), fixture(file));
  assert.equal(sw.fetched.length, files.length);
  assert.ok(sw.fetched.every(url => new URL(url).searchParams.has('v')));
});

test('a mismatched engine response refuses the entire release and can be retried', async () => {
  const sw = createWorker();
  sw.corrupt(true);
  assert.equal((await sw.fetchEngine(files[0])).status, 503);
  const target = await sw.caches.open(ENGINE_CACHE);
  for (const file of files) assert.equal(await target.match(engineURL(file, scope)), undefined);
  sw.corrupt(false);
  assert.equal(await (await sw.fetchEngine(files[0])).text(), fixture(files[0]));
});

for (const legacy of ['jarvis-local-shell-3.3.0-rc.2', 'jarvis-local-shell-3.3.0-rc.2-web.1', legacyEngineCache]) {
  test('an offline upgrade verifies and migrates ' + legacy, async () => {
    const sw = createWorker();
    const previous = await sw.caches.open(legacy);
    for (const file of files) await previous.put(engineURL(file, scope, true), new Response(fixture(file)));
    await sw.caches.open(modelCache);
    await sw.caches.open(partialCache);
    await sw.event('install').jobs;
    sw.offline();
    await sw.event('activate').jobs;
    const names = await sw.caches.keys();
    assert.ok(!names.includes(legacy));
    assert.ok(names.includes(modelCache));
    assert.ok(names.includes(partialCache));
    for (const file of files) assert.equal(await (await sw.fetchEngine(file)).text(), fixture(file));
  });
}

test('an incomplete legacy set remains available for a later verified migration', async () => {
  const sw = createWorker();
  const previous = await sw.caches.open(legacyEngineCache);
  await previous.put(engineURL(files[0], scope, true), new Response(fixture(files[0])));
  await sw.event('install').jobs;
  await sw.event('activate').jobs;
  assert.ok((await sw.caches.keys()).includes(legacyEngineCache));
  assert.equal(await (await sw.fetchEngine(files[0])).text(), fixture(files[0]));
  assert.equal(sw.fetched.filter(url => url.includes('/vendor/')).length, 2);
  assert.ok(!(await sw.caches.keys()).includes(legacyEngineCache));
});

test('the engine excludes other routes, methods, releases and range requests', async () => {
  const sw = createWorker();
  for (const request of [
    new Request('https://huggingface.co/weights.onnx'),
    new Request('https://example.test/about/'),
    new Request(engineURL(files[0], scope), { method: 'POST' }),
  ]) {
    assert.equal(sw.event('fetch', request).response, undefined);
  }
  assert.equal((await sw.event('fetch', new Request(scope + 'engine/other/' + files[0])).response).status, 404);
  assert.equal((await sw.fetchEngine(files[2], { headers: { Range: 'bytes=0-512' } })).status, 416);
});
