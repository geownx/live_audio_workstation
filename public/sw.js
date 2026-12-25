// 한 번 열어 본 뒤에는 인터넷 없이도 열리게 한다. 화면 파일은 이름에 해시가 있어 바뀌지 않으므로 저장본을 먼저 쓴다.
const NAME = 'law-1'
const find = (r) => caches.match(r, { ignoreVary: true }) // 서버가 붙이는 Vary 때문에 못 찾는 일을 막는다
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(['./', 'capture-worklet.js', 'manifest.webmanifest', 'icon.svg'])).then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('message', (e) => { if (Array.isArray(e.data)) e.waitUntil(caches.open(NAME).then(async (c) => { for (const u of e.data) if (!(await c.match(u, { ignoreVary: true }))) await c.add(u).catch(() => {}) })) })
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/bridge.json')) return
  const save = (r) => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(NAME).then((c) => c.put(e.request.mode === 'navigate' ? './' : e.request, copy))) } return r }
  if (u.pathname.includes('/assets/')) return e.respondWith(find(e.request).then((r) => r ?? fetch(e.request).then(save)))
  e.respondWith(fetch(e.request).then(save).catch(async () => (await find(e.request.mode === 'navigate' ? './' : e.request)) ?? Response.error()))
})
