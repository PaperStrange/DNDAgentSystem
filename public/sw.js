// The game requires a live server. Only public application files may be cached:
// never accounts, campaign snapshots, purchase status, or authenticated requests.
const CACHE = 'lantern-road-shell-v4.2';
const SHELL = [
  '/', '/index.html', '/campaign.html', '/rules.html', '/manifest.webmanifest',
  '/css/campaign.css', '/js/net.mjs', '/js/identity-storage.mjs',
  '/js/campaign/app.mjs', '/js/campaign/ui.mjs', '/js/campaign/canvas.mjs', '/js/campaign/i18n.mjs',
  '/js/campaign/storybook.mjs', '/js/campaign/diorama.mjs',
  '/js/campaign/audio.mjs', '/js/campaign/solo.mjs', '/js/campaign/viewport.mjs',
  '/js/campaign/media.mjs', '/js/campaign/cast.mjs', '/js/campaign/estuary.mjs', '/js/campaign/guide.mjs',
  '/js/campaign/provinces.mjs', '/js/campaign/landmarks.mjs', '/js/campaign/travelers.mjs', '/js/campaign/goals.mjs',
  '/js/campaign/landing.mjs', '/js/campaign/landscape.mjs', '/js/campaign/moments.mjs',
  '/js/campaign/sculpt.mjs', '/js/campaign/terrain-cache.mjs', '/js/campaign/view-camera.mjs', '/js/campaign/woodcuts.mjs',
  '/shared/reedwake.mjs', '/js/campaign/routes.mjs',
  '/js/campaign-art.mjs', '/js/campaign-tabletop.mjs', '/shared/campaign-content.mjs', '/shared/campaign-contract.mjs', '/shared/campaign-messages.mjs',
];
const HTML = new Set(['/', '/index.html', '/campaign.html', '/rules.html']);
function cacheable(request, url) {
  return request.method === 'GET' && url.origin === self.location.origin && !request.headers.has('authorization') &&
    !request.headers.has('range') &&
    (SHELL.includes(url.pathname) || url.pathname.startsWith('/assets/campaign/') ||
     url.pathname.startsWith('/vendor/three/') && url.pathname.endsWith('.js'));
}
function keyFor(url) {
  // Invitations and purchase-return parameters must not remain in cache keys.
  return new Request(url.origin + url.pathname);
}
self.addEventListener('install', event => {
  // A failed upgrade must leave the previous working worker/cache active.
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key !== CACHE && (key.startsWith('dnd-shell-') || key.startsWith('lantern-road-shell-')))
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  let url;
  try { url = new URL(request.url); } catch { return; }
  if (!cacheable(request, url) || (request.cache === 'only-if-cached' && request.mode !== 'same-origin')) return;
  const key = keyFor(url);
  event.respondWith(fetch(request).then(response => {
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(key, copy)).catch(() => {}));
    }
    return response;
  }).catch(async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(key);
    if (cached) return cached;
    if (request.mode === 'navigate' && HTML.has(url.pathname)) {
      const shell = await cache.match('/campaign.html');
      if (shell) return shell;
    }
    // Never respond with HTML to a failed module/image/API request.
    return new Response('The game server is unavailable. Reconnect to continue. / 游戏服务器暂不可用，请重新连接。', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }));
});
