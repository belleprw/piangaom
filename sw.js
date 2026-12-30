// เปิดใช้ได้ตอนไม่มีเน็ต: ลองโหลดของใหม่ก่อน ถ้าไม่ได้ค่อยใช้ของที่เก็บไว้
const CACHE = 'piangaom-v1';
const FILES = ['./', 'config.js', 'store.js', 'auth.js', 'auth.css', 'vendor/supabase.js', 'fonts/fonts.css',
  ...['400', '600', '700'].flatMap((w) => ['thai', 'latin'].map((l) => `fonts/prompt-${l}-${w}-normal.woff2`)),
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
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
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request);
      if (res.ok) await cache.put(e.request.mode === 'navigate' ? './' : e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
