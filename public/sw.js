const CACHE_NAME = 'deutschdrill-shell-v1'
const STATIC_URLS = [
  '/favicon.ico',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shellResponse = await fetch('/')
      if (!shellResponse.ok) {
        throw new Error(`Could not precache the app shell: ${shellResponse.status}`)
      }

      const html = await shellResponse.clone().text()
      const assetUrls = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
        .map((match) => match[1])
        .filter((url) => url.startsWith('/') && !url.startsWith('//'))
      const cache = await caches.open(CACHE_NAME)
      await cache.put('/', shellResponse.clone())
      await cache.put('/index.html', shellResponse.clone())
      await cache.addAll([...new Set([...STATIC_URLS, ...assetUrls])])
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys()
      await Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith('deutschdrill-shell-') && cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request)
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME)
            await cache.put('/', response.clone())
            await cache.put('/index.html', response.clone())
          }
          return response
        } catch (error) {
          const cachedPage = await caches.match('/index.html', { ignoreVary: true })
          if (cachedPage) return cachedPage
          throw error
        }
      })(),
    )
    return
  }

  event.respondWith(
    (async () => {
      const cachedResponse = await caches.match(request, { ignoreVary: true })
      if (cachedResponse) return cachedResponse

      const response = await fetch(request)
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE_NAME)
        await cache.put(request, response.clone())
      }
      return response
    })(),
  )
})
