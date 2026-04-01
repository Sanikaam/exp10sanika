// Service Worker - PWA caching strategies

const CACHE_VERSION = 'v1';
const STATIC_CACHE = `shopeasy-static-${CACHE_VERSION}`;
const DYNAMIC_CACHE = `shopeasy-dynamic-${CACHE_VERSION}`;
const IMAGE_CACHE = `shopeasy-images-${CACHE_VERSION}`;
const ALL_CACHES = [STATIC_CACHE, DYNAMIC_CACHE, IMAGE_CACHE];

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/assets/icons/icon-192x192.png',
  '/assets/icons/icon-512x512.png',

];

const OFFLINE_PAGE = '/offline.html';

// Install event - pre-cache static assets
self.addEventListener('install', event => {
  console.log('[SW] Install event fired.');

  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => {
        return cache.addAll(STATIC_ASSETS);
      })
      .then(() => {
        return self.skipWaiting();
      })
      .catch(err => {
        console.error('[SW] Pre-caching failed:', err);
      })
  );
});


// Activate event - clean up old caches
self.addEventListener('activate', event => {
  console.log('[SW] Activate event fired.');

  event.waitUntil(
    caches.keys()
      .then(cacheNames => {
        const deletePromises = cacheNames
          .filter(name => !ALL_CACHES.includes(name))
          .map(name => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          });

        return Promise.all(deletePromises);
      })
      .then(() => {
        return self.clients.claim();
      })
  );
});


// Fetch event - route requests to appropriate caching strategy
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;
  if (!url.protocol.startsWith('http')) return;

  if (isImageRequest(request)) {
    event.respondWith(staleWhileRevalidate(request, IMAGE_CACHE));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }

  if (isStaticAsset(request)) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  event.respondWith(networkFirst(request));
});


// Cache First strategy - serve cached, fallback to network
async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (err) {
    console.warn('[SW] Cache First → network failed:', request.url);
    return offlineFallback(request);
  }
}


// Network First strategy - fetch from network, fallback to cache
async function networkFirst(request) {
  try {
    const networkResponse = await fetch(request);

    if (networkResponse.ok) {
      const cache = await caches.open(DYNAMIC_CACHE);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (err) {
    const cached = await caches.match(request);
    if (cached) return cached;

    return offlineFallback(request);
  }
}


// Stale While Revalidate - serve cache instantly, update in background
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request)
    .then(networkResponse => {
      if (networkResponse.ok) cache.put(request, networkResponse.clone());
      return networkResponse;
    })
    .catch(() => null);

  if (cached) return cached;

  const fresh = await fetchPromise;
  return fresh || offlineFallback(request);
}


// Offline fallback handler
async function offlineFallback(request) {
  if (request.mode === 'navigate') {
    const offlinePage = await caches.match(OFFLINE_PAGE);
    if (offlinePage) return offlinePage;
  }

  if (isImageRequest(request)) {
    return new Response(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"
        viewBox="0 0 400 300">
        <rect width="400" height="300" fill="#f5f0e8"/>
        <text x="50%" y="50%" text-anchor="middle" fill="#c9a84c"
          font-size="16" font-family="sans-serif">Image Offline</text>
      </svg>`,
      { headers: { 'Content-Type': 'image/svg+xml' } }
    );
  }

  return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
}


// Message handler for SW updates
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Helper functions
function isImageRequest(request) {
  const url = request.url.toLowerCase();
  return (
    url.includes('unsplash.com') ||
    url.endsWith('.png') ||
    url.endsWith('.jpg') ||
    url.endsWith('.jpeg') ||
    url.endsWith('.gif') ||
    url.endsWith('.webp') ||
    url.endsWith('.svg') ||
    url.endsWith('.ico')
  );
}

function isStaticAsset(request) {
  const url = request.url.toLowerCase();
  return (
    url.endsWith('.js') ||
    url.endsWith('.css') ||
    url.endsWith('.woff') ||
    url.endsWith('.woff2') ||
    url.endsWith('.ttf') ||
    url.includes('fonts.googleapis.com') ||
    url.includes('fonts.gstatic.com') ||
    url.includes('cdn.jsdelivr.net')
  );
}
