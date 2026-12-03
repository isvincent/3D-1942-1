/* 1942：飢餓之路 — Service Worker
 * 策略：
 *  - 頁面（HTML）：網路優先，離線時回退快取，再不行顯示 offline.html
 *  - 本站 CSS/JS/圖示：Stale-While-Revalidate（先用快取、背景更新）
 *  - CDN 函式庫（jsDelivr、unpkg、Google Fonts）：快取優先（網址含版本號，不會變動）
 *  - 地圖圖磚與地形：網路優先 + 有上限的快取，避免無限制占用空間
 */
const VERSION = 'v3.0.0';
const SHELL = `shell-${VERSION}`;
const CDN = 'cdn-v3';
const TILES = 'tiles-v3';
const TILE_LIMIT = 400;

const SHELL_FILES = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/audio.js',
  './js/bundle-game.js',
  './js/characters.js',
  './js/dashboards.js',
  './js/data.js',
  './js/desk-globe.js',
  './js/geomap.js',
  './js/globe.js',
  './js/grain-lab.js',
  './js/history-data.js',
  './js/illustrations.js',
  './js/loader.js',
  './js/prism.js',
  './js/pwa.js',
  './js/sel-data.js',
  './js/sel.js',
  './js/textures.js',
  './js/three-stage.js',
  './js/world.js',
  './assets/icons/sprite.svg',
  './assets/icons/favicon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png',
  './assets/icons/apple-touch-icon.png'
];

const CDN_HOSTS = ['cdn.jsdelivr.net', 'unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];
const TILE_HOSTS = ['tiles.openfreemap.org', 's3.amazonaws.com', 'services.arcgisonline.com', 'server.arcgisonline.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => Promise.allSettled(SHELL_FILES.map((u) => c.add(new Request(u, { cache: 'reload' })))))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = [SHELL, CDN, TILES];
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k)));
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

async function trim(cacheName, max) {
  const c = await caches.open(cacheName);
  const keys = await c.keys();
  if (keys.length > max) await Promise.all(keys.slice(0, keys.length - max).map((k) => c.delete(k)));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // 1) 頁面導覽：網路優先
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const preload = await event.preloadResponse;
          const res = preload || (await fetch(req));
          if (res.ok && url.origin === self.location.origin) {
            const c = await caches.open(SHELL);
            c.put('./index.html', res.clone());
          }
          return res;
        } catch {
          return (await caches.match(req, { ignoreSearch: true })) || (await caches.match('./index.html')) || caches.match('./offline.html');
        }
      })()
    );
    return;
  }

  // 2) 本站資源：stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const c = await caches.open(SHELL);
        const cached = await c.match(req, { ignoreSearch: true });
        const network = fetch(req)
          .then((res) => {
            if (res.ok) c.put(req, res.clone());
            return res;
          })
          .catch(() => null);
        return cached || (await network) || new Response('', { status: 504 });
      })()
    );
    return;
  }

  // 3) CDN 函式庫與字型：快取優先
  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(
      (async () => {
        const c = await caches.open(CDN);
        const cached = await c.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res.ok || res.type === 'opaque') c.put(req, res.clone());
          return res;
        } catch {
          return new Response('', { status: 504 });
        }
      })()
    );
    return;
  }

  // 4) 圖磚：網路優先 + 上限快取
  if (TILE_HOSTS.includes(url.hostname)) {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok) {
            const c = await caches.open(TILES);
            c.put(req, res.clone());
            trim(TILES, TILE_LIMIT);
          }
          return res;
        } catch {
          return (await caches.match(req)) || new Response('', { status: 504 });
        }
      })()
    );
  }
});
