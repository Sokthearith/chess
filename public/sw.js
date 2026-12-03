/*
 * Oukplay's service worker. The build (vite.config.ts, plugin "oukplay-sw")
 * fills in VERSION and PRECACHE: the app shell, every bundle chunk (the lazy
 * puzzle and opening-book chunks too), the engine and the icons. So the
 * computer game, puzzles, lessons and analysis work with no connection.
 *
 * - Page loads: network first, the cached app shell when offline.
 * - Precached files: cache first (they are fingerprinted or versioned here).
 * - Google Fonts: cached as used, refreshed in the background.
 * - /api and /ws (online play, accounts): never cached.
 */
const VERSION = '__VERSION__'
const PRECACHE = /*__PRECACHE__*/ []
const SHELL = `oukplay-shell-${VERSION}`
const FONTS = 'oukplay-fonts'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('oukplay-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// The page asks a waiting worker to take over once the player chooses Reload.
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONTS).then(async (cache) => {
        const hit = await cache.match(req)
        const fresh = fetch(req)
          .then((res) => {
            if (res.ok || res.type === 'opaque') cache.put(req, res.clone())
            return res
          })
          .catch(() => hit)
        return hit ?? fresh
      }),
    )
    return
  }
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/') || url.pathname === '/ws' || url.pathname === '/sw.js') return

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => (await caches.match('/index.html', { cacheName: SHELL })) ?? Response.error()),
    )
    return
  }

  event.respondWith(caches.match(req, { cacheName: SHELL, ignoreSearch: true }).then((hit) => hit ?? fetch(req)))
})
