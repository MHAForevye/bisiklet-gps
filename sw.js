/* Uygulama dosyaları ve görülen/indirilen harita parçaları internetsiz açılsın */
importScripts('geo.js');
const APP = 'uygulama-5', MAP = 'harita';
const FILES = ['./', 'index.html', 'style.css', 'geo.js', 'app.js', 'supabase-config.js', 'supabase-client.js', 'manifest.webmanifest', 'maplibre-gl.css',
  'maplibre-gl-csp.js', 'maplibre-gl-csp-worker.js', 'trekking.brf', 'shortest.brf', 'icon-192.png', 'icon-512.png'];
const MAX_MAP = 6000;

self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== APP && k !== MAP).map(k => caches.delete(k)))).then(() => self.clients.claim())
));

let puts = 0;
async function save(cache, key, url, res) {
  const body = await res.arrayBuffer();
  await cache.put(key, new Response(body, { headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream', 'x-url': url } }));
  if (++puts % 200 === 0) {
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_MAP)).map(k => cache.delete(k)));
  }
}
async function mapRequest(e) {
  const url = e.request.url, key = self.Geo.tileKey(url) || url;
  const path = new URL(url).pathname;
  const fresh = path.startsWith('/styles/') || path === '/planet'; // önce ağ
  const cache = await caches.open(MAP);
  const hit = await cache.match(key);
  if (!fresh && hit && hit.headers.get('x-url') === url) return hit;
  try {
    const res = await fetch(e.request);
    if (res.ok) e.waitUntil(save(cache, key, url, res.clone()).catch(() => { }));
    return res;
  } catch (err) {
    if (hit) return hit;
    throw err;
  }
}
async function appRequest(e) {
  const cache = await caches.open(APP);
  try {
    const res = await fetch(e.request, { cache: 'no-cache' });
    if (res.ok) e.waitUntil(cache.put(e.request, res.clone()));
    return res;
  } catch (err) {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.hostname === 'tiles.openfreemap.org') e.respondWith(mapRequest(e));
  else if (u.origin === location.origin && u.pathname.startsWith(new URL('./', location.href).pathname)) e.respondWith(appRequest(e));
});
