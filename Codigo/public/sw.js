// Armazón y guías públicas versionadas. Nunca páginas privadas, APIs ni respuestas RSC.
const PREFIX = 'gym-shell-';
const CACHE = PREFIX + new URL(self.location.href).searchParams.get('build');
const SHELL = '/sin-conexion';
async function refresh() {
  const cache = await caches.open(CACHE);
  const response = await fetch(SHELL, { cache: 'no-store', credentials: 'omit' });
  if (!response.ok || response.redirected) throw Error('Shell unavailable');
  const html = await response.clone().text();
  const assets = [
    ...new Set(
      Array.from(
        html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css)(?:\?[^"]*)?)"/g),
        (m) => m[1],
      ),
    ),
  ];
  if (!assets.length) throw Error('Shell incomplete');
  await cache.addAll(assets.map((url) => url.replaceAll('&amp;', '&')));
  await cache.put(SHELL, response);
}
// No activar un shell incompleto. Esperar a que se cierren las pestañas de la versión anterior.
self.addEventListener('install', (event) => event.waitUntil(refresh()));
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== CACHE);
      await Promise.all(old.map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  ),
);

async function staticAsset(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const fresh = await fetch(req);
    if (fresh.ok && !fresh.redirected && !fresh.headers.get('content-type')?.includes('text/html')) {
      await cache.put(req, fresh.clone()).catch(() => {});
      return fresh;
    }
    return (await cache.match(req)) || fresh;
  } catch {
    return (await cache.match(req)) || Response.error();
  }
}
// Independiente del shell. Una sola versión por lámina y ninguna descarga anticipada.
async function illustration(req) {
  let cache;
  try {
    cache = await caches.open('gym-guides-v1');
    const hit = await cache.match(req);
    if (hit) return hit;
  } catch { return fetch(req); }
  const response = await fetch(req);
  if (response.status === 200 && !response.redirected &&
      response.headers.get('content-type')?.split(';')[0] === 'image/svg+xml') {
    try {
      await cache.put(req, response.clone());
      const keys = await cache.keys(req, {ignoreSearch:true});
      await Promise.all(keys.filter(key => key.url !== req.url).map(key => cache.delete(key)));
    } catch { /* Sin espacio, la imagen sigue disponible en línea. */ }
  }
  return response;
}
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.destination === 'image' && /^\/(guias|ejercicios)\/[a-zA-Z0-9_-]+\.svg$/.test(url.pathname)
      && /^\?v=[a-f0-9]{16}$/.test(url.search)) {
    event.respondWith(illustration(req));
  } else if (req.mode === 'navigate' && ['/', '/hoy', SHELL].includes(url.pathname)) {
    event.respondWith(
      fetch(req).catch(async () => (await (await caches.open(CACHE)).match(SHELL)) || Response.error()),
    );
  } else if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(staticAsset(req));
  }
});
