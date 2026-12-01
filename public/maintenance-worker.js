// Retire the offline shell so each new navigation must pass Authelia.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  await caches.delete('wrench-shell-v1')
  await self.clients.claim()
})()))
