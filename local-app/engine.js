export const ENGINE_RELEASE = 'transformers-3.8.1-onnx-1.22.0-dev.20250409-89f8206ba4';
export const ENGINE_CACHE = 'jarvis-local-engine-set-' + ENGINE_RELEASE;
export const ENGINE_BYTES = 22528676;
export const ENGINE_FILES = Object.freeze({
  'transformers.min.js': 'aa5002b70e789798da263f5f99c62bd3e8fcd0c119258a493c40c180648365fa',
  'ort-wasm-simd-threaded.jsep.mjs': '08fb86ec433c78bfb032c5d84a68b8e8e5a8d81268fa39e24314179a5767a5b9',
  'ort-wasm-simd-threaded.jsep.wasm': 'c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39',
});

export const engineURL = (file, scope, native = false) => new URL(
  native ? './vendor/' + file : './engine/' + ENGINE_RELEASE + '/' + file, scope,
).href;

export const legacyEngineCache = 'jarvis-local-engine-onnx-1.22.0-dev.20250409-89f8206ba4';
export const legacyShell = name => name.startsWith('jarvis-local-shell-');

export async function engineAvailable(scope, storage = caches) {
  if (!(await storage.keys()).includes(ENGINE_CACHE)) return false;
  const cache = await storage.open(ENGINE_CACHE);
  const entries = await Promise.all(Object.keys(ENGINE_FILES).map(file => cache.match(engineURL(file, scope))));
  return entries.every(Boolean);
}

async function verified(response, expected) {
  if (!response?.ok || response.status !== 200 || response.headers.has('Content-Range')) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer()));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') === expected;
}

export async function prepareEngine(scope, { legacy = [], download = true } = {}) {
  if (await engineAvailable(scope)) return true;
  const entries = [];
  const target = await caches.open(ENGINE_CACHE);
  const previous = await Promise.all(legacy.map(name => caches.open(name)));
  for (const [file, hash] of Object.entries(ENGINE_FILES)) {
    const currentURL = engineURL(file, scope);
    const originalURL = engineURL(file, scope, true);
    const current = await target.match(currentURL);
    if (await verified(current, hash)) {
      entries.push([currentURL, current]);
      continue;
    }
    let response;
    for (const cache of previous) {
      const prior = await cache.match(originalURL);
      if (await verified(prior, hash)) { response = prior; break; }
    }
    if (!response) {
      if (!download) return false;
      const url = new URL(originalURL);
      url.searchParams.set('v', ENGINE_RELEASE);
      response = await fetch(url.href, { cache: 'reload', credentials: 'same-origin' });
      if (!(await verified(response, hash))) throw new Error('Engine file failed its integrity check');
    }
    entries.push([currentURL, response]);
  }
  for (const [url, response] of entries) await target.put(url, response);
  return true;
}
