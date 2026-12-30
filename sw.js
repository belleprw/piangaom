// เปิดใช้ได้ตอนไม่มีเน็ต: ลองโหลดของใหม่ก่อน ถ้าไม่ได้ค่อยใช้ของที่เก็บไว้
const CACHE = 'piangaom-v1';
const FILES = ['./', 'store.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('piangaom-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !font)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = () => cache.match(e.request, { ignoreSearch: !font });
    if (font) {
      const hit = await saved();
      if (hit) return hit;
    }
    try {
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') await cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = (await saved()) || (e.request.mode === 'navigate' && (await cache.match('./')));
      if (hit) return hit;
      throw err;
    }
  })());
});
