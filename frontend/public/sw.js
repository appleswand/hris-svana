const cacheName = 'svana-shell-v7'
const offline = '/offline.html'
const staticFiles = ['/', offline, '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/logo.png', '/favicon.png', '/vana.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then(async (cache) => {
    await cache.addAll(staticFiles)
    const html = await (await cache.match('/')).text()
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
    await cache.addAll(assets)
    const styles = await Promise.all(assets.filter((asset) => asset.endsWith('.css'))
      .map(async (asset) => (await cache.match(asset)).text()))
    const fonts = [...new Set(styles.flatMap((css) => [...css.matchAll(/url\(["']?(\/assets\/[^)"']+\.woff2)["']?\)/g)].map((match) => match[1])))]
    await cache.addAll(fonts)
  }))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('svana-shell-') && key !== cacheName)
      .map((key) => caches.delete(key)))),
  ]))
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return
  if (event.request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/login' || url.pathname === '/app' || url.pathname.startsWith('/app/'))) {
    event.respondWith(fetch(event.request).catch(async () => (await caches.match('/')) ?? caches.match(offline)))
  } else if (url.pathname.startsWith('/assets/') || staticFiles.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName)
      const previous = await cache.match(url.href, { ignoreVary: true })
      if (previous) return previous
      const response = await fetch(event.request)
      if (response.ok) await cache.put(url.href, response.clone())
      return response
    })())
  }
})

// Notifikasi push dari mesin HRIS (Web Push). Isi: { title, body, link }.
self.addEventListener('push', (event) => {
  let data = { title: 'HRIS Svana', body: '', link: '/app' }
  try { data = { ...data, ...event.data.json() } } catch { /* isi bukan JSON */ }
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: '/icon-192.png', badge: '/favicon.png', data: { link: data.link || '/app' } }))
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = new URL(event.notification.data?.link || '/app', self.location.origin)
  // Hanya alamat aplikasi sendiri yang dibuka.
  if (link.origin !== self.location.origin) return
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((client) => 'focus' in client)
    return open ? open.navigate(link.href).then((client) => client?.focus()) : self.clients.openWindow(link.href)
  }))
})
