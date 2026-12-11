// Service worker: offline support for the installed app + notification handling.
//
// Strategy
//  - App shell (HTML, CSS, JS, manifest): network first, so updates show up as soon as you
//    are online; falls back to the cached copy when offline.
//  - Images (GATE icons, hatchlings, background): stale-while-revalidate, so they show
//    instantly and refresh in the background.
// Bump CACHE_VERSION to force every device to drop its old caches.
const CACHE_VERSION = 'v1';
const SHELL_CACHE = 'gate-shell-' + CACHE_VERSION;
const IMAGE_CACHE = 'gate-images-' + CACHE_VERSION;

const SHELL = [
  './',
  'index.html',
  'style.css',
  'script.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

// Known images, cached up front so the page also looks right offline. Any that
// don't exist yet are skipped without breaking the install.
const IMAGES = [
  'images/background.jpg',
  'images/saucer.webp',
  'images/air-force-one.webp',
  'images/cliffhanger.webp',
  'images/leap-of-faith.webp',
  'images/any-way-the-wind-blows.webp',
  'images/the-slice-is-right.webp',
  'images/wayward-hatchling.webp',
  'images/storm-hatchling.webp',
  'images/serpent-hatchling.webp',
  'images/flame-hatchling.webp',
  'images/black-chocobo-chick.webp',
  'images/princely-hatchling.webp',
  'images/heavy-hatchling.webp',
  'favicon.ico',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(SHELL);
    const images = await caches.open(IMAGE_CACHE);
    await Promise.all(IMAGES.map((url) => images.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL_CACHE, IMAGE_CACHE];
    for (const key of await caches.keys()) {
      if (key.startsWith('gate-') && !keep.includes(key)) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

const isImage = (req, url) =>
  req.destination === 'image' || /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(url.pathname);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // leave other sites alone

  if (isImage(req, url)) {
    event.respondWith(staleWhileRevalidate(req));
  } else {
    event.respondWith(networkFirst(req));
  }
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(req, { cache: 'no-cache' }); // revalidate, don't trust the HTTP cache
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const page = await cache.match('index.html');
      if (page) return page;
    }
    return new Response('Offline', { status: 503, statusText: 'Offline' });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(IMAGE_CACHE);
  const hit = await cache.match(req);
  const update = fetch(req).then((res) => {
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  return hit || (await update) || Response.error();
}

// ---- Notifications: focus the page when a notification is tapped ----
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) return c.focus();
      }
      return self.clients.openWindow('./');
    })
  );
});
