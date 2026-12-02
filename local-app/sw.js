import { ENGINE_CACHE, ENGINE_FILES, engineURL, legacyEngineCache, legacyShell, prepareEngine } from './engine.js';

const SHELL_CACHE = 'jarvis-local-shell-3.3.0-rc.2-web.6';
const FILES = [
  './', './index.html', './styles.css', './app.js', './models.js', './download.js', './inference-worker.js',
  './history.js', './engine.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
];
const scope = self.registration.scope;
const engineURLs = new Set(Object.keys(ENGINE_FILES).map(file => engineURL(file, scope)));
const enginePrefix = new URL('./engine/', scope).href;
let enginePreparation;

async function olderCaches() {
  const names = await caches.keys();
  return names.filter(name => name === legacyEngineCache ||
    (name !== ENGINE_CACHE && name.startsWith('jarvis-local-engine-set-')) ||
    (name !== SHELL_CACHE && legacyShell(name)));
}

async function cleanup(older, fullEngine) {
  for (const name of older) {
    if (fullEngine) {
      await caches.delete(name);
    } else if (legacyShell(name)) {
      const cache = await caches.open(name);
      const legacyAssets = await Promise.all(Object.keys(ENGINE_FILES).map(file => cache.match(engineURL(file, scope, true))));
      if (!legacyAssets.some(Boolean)) await caches.delete(name);
    }
  }
}

async function prepare(download) {
  const older = await olderCaches();
  const complete = await prepareEngine(scope, { legacy: older, download });
  await cleanup(older, complete).catch(() => {});
  return complete;
}

self.addEventListener('install', event => event.waitUntil(caches.open(SHELL_CACHE).then(cache =>
  cache.addAll(FILES.map(file => new Request(new URL(file, scope), { cache: 'reload' }))))));

self.addEventListener('activate', event => event.waitUntil((async () => {
  await prepare(false).catch(() => {});
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(scope)) return;
  if (url.href.startsWith(enginePrefix)) {
    event.respondWith((async () => {
      if (!engineURLs.has(url.href)) return new Response(null, { status: 404 });
      if (event.request.headers.has('Range')) return new Response(null, { status: 416 });
      enginePreparation ??= prepare(true).finally(() => { enginePreparation = undefined; });
      try {
        await enginePreparation;
        return (await (await caches.open(ENGINE_CACHE)).match(url.href)) ?? new Response(null, { status: 503 });
      } catch {
        return new Response(null, { status: 503 });
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(event.request, { ignoreSearch: true });
    if (cached) return cached;
    try { return await fetch(event.request); }
    catch (error) {
      if (event.request.mode === 'navigate') return cache.match('./index.html');
      throw error;
    }
  })());
});
