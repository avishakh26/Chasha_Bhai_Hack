/* Chasha Bhai service worker: pages, scripts and styles network-first (so a fix shows on the next load) with cached fallback; images, fonts and libraries cache-first. */
const VER = 'chasha-v3-17';
const SHELL = ['./', './index.html', './assets/chasha-ui.css', './assets/chasha-motion.css', './assets/motion.js', './assets/ui-parts.css', './assets/ui-parts.js', './assets/ui-shell.js', './assets/theme.js', './assets/logo-clear.webp', './assets/logo-clear-dark.webp', './assets/logo-mark.png', './assets/chasha-core.js', './assets/chasha-v2.js', './assets/sat-enhance.js', './assets/data-enhance.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
const API_KEEP = 40; // saved API replies; the least recently used go first
async function saveApi(req, res) {
  const c = await caches.open(VER + '-api');
  await c.delete(req); await c.put(req, res); // re-adding moves it to the end
  const keys = await c.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - API_KEEP)).map(k => c.delete(k)));
}
// The page must be able to tell a saved reply from a new one
const marked = r => { const h = new Headers(r.headers); h.set('X-Chasha-Cached', '1'); return new Response(r.body, { status: r.status, headers: h }); };
self.addEventListener('install', e => { e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isApi = url.origin === location.origin && url.pathname.includes('/api/');
  if (isApi) {
    // only cache read-only, non-personal endpoints
    if (!/\/api\/(weather|outbreak|geocode|status)$/.test(url.pathname)) return;
    e.respondWith(fetch(req).then(r => { if (r.ok) e.waitUntil(saveApi(req, r.clone()).catch(() => {})); return r; })
      .catch(() => caches.open(VER + '-api').then(c => c.match(req)).then(r => r ? marked(r) : new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } }))));
    return;
  }
  if (url.origin === location.origin || /unpkg\.com|fonts\.(googleapis|gstatic)\.com|cdnjs/.test(url.host)) {
    const isPage = req.mode === 'navigate';
    const save = r => { if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(VER).then(c => c.put(req, cp)); } return r; };
    // offline: the exact copy, else the same file under another ?v=, else (pages only) the app itself
    const saved = () => caches.match(req).then(r => r || caches.match(req, { ignoreSearch: true })).then(r => r || (isPage ? caches.match('./index.html') : undefined));
    if (url.origin === location.origin && (isPage || /\.(js|css)$/.test(url.pathname))) {
      // 'no-cache' revalidates, so the browser's own 4-hour copy cannot hide an update
      const net = fetch(req, { cache: 'no-cache' }).then(save);
      e.waitUntil(net.catch(() => {}));
      // weak village network: after 4 s use the saved copy, if there is one
      const slow = new Promise(res => setTimeout(res, 4000)).then(saved).then(r => r || net);
      e.respondWith(Promise.race([net, slow]).catch(() => saved().then(r => r || Response.error())));
      return;
    }
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(save).catch(() => Response.error())));
  }
});
