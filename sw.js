'use strict';

const CACHE_PREFIX = 'hk-em-quiz-';
const CACHE_NAME = 'hk-em-quiz-v11';

// Relative paths so everything works identically at root (/) and GitHub Pages subpath (/hk-em-quiz/)
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './data/questions.json',
  './data/flashcards.json',
  './data/citations.json',
  './data/glossary.json',
  './data/visuals.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // Bypass HTTP cache during SW install so updated shell/data are fetched cleanly
      return Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' }))
        )
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isSyncOrExternalRequest(url) {
  // Never cache or interfere with Cloudflare Worker sync API or cross-origin requests
  if (url.hostname.endsWith('.workers.dev')) return true;
  if (url.origin !== self.location.origin) return true;
  return false;
}

function isStaticImageOrIcon(pathname) {
  return (
    pathname.includes('/assets/images/') ||
    pathname.includes('/assets/icons/') ||
    pathname.includes('/img/') ||
    /\.(?:webp|png|jpg|jpeg|svg|ico)$/i.test(pathname)
  );
}

function isAppShellOrData(request, pathname) {
  if (request.mode === 'navigate') return true;
  if (pathname.endsWith('/') || pathname.endsWith('/index.html')) return true;
  if (pathname.includes('/data/') && pathname.endsWith('.json')) return true;
  if (pathname.endsWith('/manifest.json')) return true;
  return false;
}

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (fallbackUrl) {
      const fb = await cache.match(fallbackUrl);
      if (fb) return fb;
    }
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') {
    cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (isSyncOrExternalRequest(url)) return;

  if (isAppShellOrData(request, url.pathname)) {
    const fallback = request.mode === 'navigate' ? './index.html' : null;
    event.respondWith(networkFirst(request, fallback));
    return;
  }

  if (isStaticImageOrIcon(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(networkFirst(request, null));
});
