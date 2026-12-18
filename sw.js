// Offline support: the app's own files are fetched fresh when online (so updates show at once) and kept for offline
// use; fonts and instrument samples are kept after their first download.
const APP = 'chalkband-app-v2', LIB = 'chalkband-lib-v1';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== APP && k !== LIB) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin) e.respondWith((async () => { const c = await caches.open(APP); try { const res = await fetch(r); if (res.ok) c.put(r, res.clone()); return res; } catch { return (await c.match(r)) || Response.error(); } })());
  else if (/fonts\.(googleapis|gstatic)\.com|gleitz\.github\.io|raw\.githubusercontent\.com/.test(u.host)) e.respondWith((async () => { const c = await caches.open(LIB), hit = await c.match(r); if (hit) return hit; const res = await fetch(r); if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; })());
});
