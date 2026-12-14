// Solo guardar el armazón estático. Nunca páginas privadas, APIs ni respuestas RSC.
const CACHE = 'gym-shell-v1';
const SHELL = '/sin-conexion';
async function refresh() {
  const cache = await caches.open(CACHE);
  const response = await fetch(SHELL, { cache: 'no-store', credentials: 'omit' });
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  const assets = [
    ...new Set(
      Array.from(
        html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css)(?:\?[^"]*)?)"/g),
        (m) => m[1],
      ),
    ),
  ];
  if (!assets.length) return;
  const missing = [];
  for (const url of assets) if (!(await cache.match(url))) missing.push(url);
  await cache.addAll(missing);
  await cache.put(SHELL, response);
  for (const req of await cache.keys()) {
    const u = new URL(req.url);
    if (u.pathname !== SHELL && !assets.includes(u.pathname + u.search)) await cache.delete(req);
  }
}
self.addEventListener('install', (event) => event.waitUntil(refresh().then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('message', (event) => {
  if (event.data === 'refresh') event.waitUntil(refresh().catch(() => {}));
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' && ['/', '/hoy', SHELL].includes(url.pathname)) {
    event.respondWith(fetch(req).catch(async () => (await caches.match(SHELL)) || Response.error()));
  } else if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
  }
});
