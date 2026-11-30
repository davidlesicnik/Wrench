const shell = 'wrench-shell-v1'
const pagePath = /^\/(?:vehicles\/[1-9]\d*\/(?:home|expenses|stats|maintenance))?$/

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch('/', { cache: 'reload' })
    if (!response.ok) throw new Error('Wrench shell unavailable')
    const html = await response.clone().text()
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1])
    const cache = await caches.open(shell)
    await cache.addAll([...new Set(assets), '/icons/wrench-192.png', '/icons/wrench-512.png', '/manifest.webmanifest'])
    await cache.put('/', response)
  })())
})

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  const page = event.request.mode === 'navigate' && pagePath.test(url.pathname)
  if (!page && !/^\/(?:assets\/|icons\/|manifest\.webmanifest$)/.test(url.pathname)) return
  event.respondWith((async () => {
    const cache = await caches.open(shell)
    try {
      const response = await fetch(event.request)
      if (!response.ok) return await cache.match(page ? '/' : url.pathname) ?? response
      if (page) {
        const html = await response.clone().text()
        const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1])
        try {
          await Promise.all([...new Set(assets)].map(async path => {
            if (!await cache.match(path)) await cache.add(path)
          }))
          await cache.put('/', response.clone())
        } catch { /* Keep the last complete shell. */ }
      }
      return response
    } catch {
      return await cache.match(page ? '/' : url.pathname) ?? Response.error()
    }
  })())
})
