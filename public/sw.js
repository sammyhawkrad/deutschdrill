const CACHE_NAME = 'deutschdrill-shell-v4'
const APP_BASE_URL = new URL('./', self.location.href)
const APP_BASE_PATH = APP_BASE_URL.pathname
const appPath = (path) => new URL(path, APP_BASE_URL).pathname
const STATIC_URLS = [
  'favicon.ico',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-512-maskable.png',
].map((path) => new URL(path, APP_BASE_URL).href)

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shellResponse = await fetch(APP_BASE_URL)
      if (!shellResponse.ok) {
        throw new Error(`Could not precache the app shell: ${shellResponse.status}`)
      }

      const html = await shellResponse.clone().text()
      const assetUrls = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
        .map((match) => match[1])
        .map((url) => new URL(url, APP_BASE_URL))
        .filter((url) => url.origin === APP_BASE_URL.origin && url.pathname.startsWith(APP_BASE_PATH))
        .map((url) => url.href)
      const cache = await caches.open(CACHE_NAME)
      await cache.put(APP_BASE_URL.href, shellResponse.clone())
      await cache.put(appPath('index.html'), shellResponse.clone())
      await cache.addAll([...new Set([...STATIC_URLS, ...assetUrls])])
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting())
  }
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
            await cache.put(APP_BASE_URL.href, response.clone())
            await cache.put(appPath('index.html'), response.clone())
          }
          return response
        } catch (error) {
          const cachedPage = await caches.match(appPath('index.html'), { ignoreVary: true })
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
