// 웹앱 ↔ X32 다리. 브라우저는 UDP를 보낼 수 없어서 이 프로그램이 대신 주고받는다.
//   node bridge/server.mjs            → http://127.0.0.1:5032
// 브라우저와는 WebSocket(문자 = 제어, 바이너리 = OSC 패킷 그대로), 콘솔과는 UDP 10023으로 통신한다.
import { createSocket } from 'node:dgram'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { randomInt, timingSafeEqual } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'

export const PORT = 5032
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' }

// ---- 최소 OSC (주소와 문자열 인자만) ----
const pad4 = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))])
const osc = (addr, tags = '', ...args) => Buffer.concat([pad4(Buffer.from(addr)), ...(tags ? [pad4(Buffer.from(',' + tags))] : []), ...args.map((a) => { if (typeof a === 'string') return pad4(Buffer.from(a)); const b = Buffer.alloc(4); b.writeInt32BE(a); return b })])
/** @returns {{addr: string, tags: string, rest: number} | null} */
export function head(buf) {
  const z = buf.indexOf(0)
  if (z < 1 || buf[0] !== 47 || buf.length % 4) return null
  const addr = buf.toString('latin1', 0, z)
  let p = (z + 4) & ~3
  if (p >= buf.length) return { addr, tags: '', rest: p }
  const y = buf.indexOf(0, p)
  if (y < 0 || buf[p] !== 44) return null
  const tags = buf.toString('latin1', p + 1, y)
  return { addr, tags, rest: (y + 4) & ~3 }
}
const strings = (buf, at) => { const out = []; while (at < buf.length) { const z = buf.indexOf(0, at); if (z < 0) break; out.push(buf.toString('utf8', at, z)); at = (z + 4) & ~3 } return out }

// 읽기는 상태 조회만, 쓰기는 믹싱에 필요한 주소만 통과시킨다(종료·초기화·씬 삭제 같은 명령은 막는다).
const READ = /^\/(?:(?:ch|auxin|fxrtn|bus|mtx|main|dca|headamp|config|-stat|-ha)\/[\w/-]+|outputs\/p16\/\d\d\/(?:src|pos))$/
const WRITE = /^\/(?:(?:ch|auxin|fxrtn|bus|mtx)\/\d\d\/(?:config|grp|preamp|gate|dyn|eq|mix|delay)\/[\w/]+|main\/(?:st|m)\/(?:config|dyn|eq|mix)\/[\w/]+|dca\/\d\/(?:on|fader|config\/\w+)|headamp\/\d{3}\/(?:gain|phantom)|config\/(?:chlink|buslink)\/\d+-\d+|config\/mute\/\d|config\/routing\/(?:routswitch|(?:IN|PLAY|CARD)\/(?:\d+-\d+|AUX))|outputs\/p16\/(?:0[1-9]|1[0-6])\/(?:src|pos)|-stat\/solosw\/\d\d|-action\/clearsolo)$/
/** 비상 전환은 콘솔 응답이 끊긴 것처럼 보여도 보낸다 */
const URGENT = '/config/routing/routswitch'
/** @param {number[] | null} buses 연주자가 쓸 수 있는 Bus. null이면 전체 조작 */
export function permits(buses, addr, tags) {
  if (!tags) return READ.test(addr)
  if (!/^[sif]$/.test(tags)) return false
  if (buses == null) return WRITE.test(addr)
  const m = /^\/(?:ch|auxin|fxrtn)\/\d\d\/mix\/(\d\d)\/(?:on|level)$/.exec(addr)
  return !!m && buses.includes(Number(m[1]))
}
/** 집·공연장 안 네트워크 주소만 콘솔로 받아들인다. */
export function isLocalIp(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (!m) return false
  const [a, b, c, d] = m.slice(1).map(Number)
  if ([a, b, c, d].some((x) => x > 255)) return false
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254)
}
const lanIps = () => Object.values(networkInterfaces()).flat().filter((x) => x && x.family === 'IPv4' && !x.internal)
const loop = (a) => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1'
const eq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }
const digits = () => String(randomInt(0, 1000000)).padStart(6, '0')

/** @param {{root: string, port?: number, host?: string, x32Port?: number, testRemote?: (req: import('node:http').IncomingMessage) => boolean}} o */
export async function startBridge({ root, port = PORT, host = '0.0.0.0', x32Port = 10023, testRemote }) {
  const base = resolve(root)
  const isLoop = (req) => loop(req.socket.remoteAddress) && !testRemote?.(req)
  // ---- 접속 권한 ----
  let lanOn = false
  let pin = digits()
  /** Bus 번호 → 연주자 번호 */
  let guests = {}
  const fails = new Map()
  const blocked = (ip) => { const f = fails.get(ip); return !!f && f.n >= 5 && Date.now() - f.at < 60000 }
  const fail = (ip) => { const f = fails.get(ip); fails.set(ip, { n: f && Date.now() - f.at < 60000 ? f.n + 1 : 1, at: Date.now() }) }
  /** 다른 사이트가 이 주소로 몰래 접속하지 못하게 주소를 숫자 IP로만 받는다(DNS 리바인딩 방지). */
  const hostOk = (h) => typeof h === 'string' && /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?$/.test(h)

  // ---- 웹페이지 ----
  const http = createServer((req, res) => {
    const end = (code, text, type = 'text/plain; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }); res.end(text) }
    if (!hostOk(req.headers.host)) return end(403, '허용되지 않은 주소입니다.')
    if (!isLoop(req) && !lanOn) return end(403, '컴퓨터의 X32 화면에서 "휴대폰·아이패드 연결"을 켜 주세요.')
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, '')
    let path
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname) } catch { return end(400, '') }
    if (path === '/bridge.json') return end(200, JSON.stringify({ law: 1, open: isLoop(req) }), MIME['.json'])
    const file = normalize(join(base, path === '/' ? 'index.html' : path))
    if (!file.startsWith(base + sep) || !existsSync(file) || !statSync(file).isFile()) return end(404, '없는 페이지입니다.')
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': path.includes('/assets/') ? 'max-age=31536000, immutable' : 'no-cache' })
    if (req.method === 'HEAD') return res.end()
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  })

  // ---- 콘솔(UDP) ----
  const udp = createSocket('udp4')
  let state = 'off'
  let target = null
  let con = null
  let error = ''
  let heard = 0
  let found = null
  const tx = (buf, ip = target) => { if (ip) udp.send(buf, x32Port, ip, (e) => { if (e && ip === target) setState(state === 'on' ? 'lost' : state, '콘솔이 있는 네트워크로 보낼 수 없습니다. 유선·와이파이 연결을 확인해 주세요.') }) }
  const clients = new Set()
  /** Stereo로 묶인 Bus. 지나가는 값을 보고 기억한다. */
  const linked = new Set()
  const watchLink = (h, buf) => { const m = /^\/config\/buslink\/(\d+)-/.exec(h.addr); if (m && h.tags === 'i') { if (buf.readInt32BE(h.rest)) linked.add(Number(m[1])); else linked.delete(Number(m[1])) } }
  const busesOf = (bus) => { if (bus == null) return null; const odd = bus % 2 ? bus : bus - 1; return linked.has(odd) ? [odd, odd + 1] : [bus] }
  const all = (o) => { const t = JSON.stringify(o); for (const c of clients) if (c.ws.readyState === 1) c.ws.send(t) }
  const status = () => ({ t: 'status', state, console: con, error })
  function setState(s, e = '') { if (s === state && e === error) return; state = s; error = e; all(status()) }
  udp.on('error', (e) => setState(state, `네트워크 오류: ${e.message}`))
  udp.on('message', (msg, from) => {
    const h = head(msg)
    if (!h) return
    if (h.addr === '/xinfo') {
      const [ip, name, model, fw] = strings(msg, h.rest)
      const c = { ip: from.address, name: name || model || ip || 'X32', model: model || 'X32', fw: fw || '' }
      if (found) found.set(c.ip, c)
      if (from.address !== target) return
      heard = Date.now()
      const fresh = state !== 'on'
      if (!con || con.name !== c.name) { con = c; if (!fresh) all(status()) }
      if (fresh) { tx(osc('/xremote')); renew(); setState('on') }
      return
    }
    if (from.address !== target) return
    heard = Date.now()
    watchLink(h, msg)
    const meter = h.addr.startsWith('/meters/')
    for (const c of clients) if (c.ws.readyState === 1 && (!meter || (c.meters.has(h.addr) && c.ws.bufferedAmount < 65536))) c.ws.send(msg, { binary: true })
  })
  const meterIds = () => new Set([...clients].flatMap((c) => [...c.meters]))
  const renew = () => { for (const id of meterIds()) tx(osc('/meters', 'si', id, 1)) }
  let n = 0
  // 1초마다: 살아 있는지 확인. 8초마다: 변경 알림과 미터 구독 갱신(콘솔은 10초 뒤 끊는다)
  const beat = setInterval(() => {
    if (!target) return
    n++
    if (state !== 'on' || n % 2 === 0) tx(osc('/xinfo'))
    if (state === 'on' && n % 7 === 0) { tx(osc('/xremote')); renew() }
    if (state === 'on' && Date.now() - heard > 5000) setState('lost')
    if (state === 'connecting' && Date.now() - heard > 6000 && !error) setState('connecting', '아직 응답이 없습니다. 콘솔 전원, 랜선, IP 주소를 확인해 주세요.')
  }, 1000)
  function connect(ip) { target = ip; con = null; heard = Date.now(); n = 0; error = ''; state = 'connecting'; all(status()); tx(osc('/xinfo')) }
  function disconnect() { target = null; con = null; setState('off'); all(status()) }
  let finding = null
  function find() {
    if (finding) return finding
    found = new Map()
    const ask = () => {
      const to = new Set(['255.255.255.255'])
      for (const x of lanIps()) { const a = x.address.split('.').map(Number), m = x.netmask.split('.').map(Number); to.add(a.map((v, i) => (v & m[i]) | (~m[i] & 255)).join('.')) }
      for (const ip of to) udp.send(osc('/xinfo'), x32Port, ip, () => {}) // 갈 수 없는 대역은 건너뛴다
    }
    ask()
    const again = setTimeout(ask, 500)
    finding = new Promise((ok) => setTimeout(() => { clearTimeout(again); const l = [...found.values()]; found = null; finding = null; ok(l) }, 1500))
    return finding
  }

  // ---- 화면(WebSocket) ----
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  const lan = () => ({ t: 'lan', on: lanOn, pin, guests, urls: lanIps().map((x) => `http://${x.address}:${http.address()?.port ?? port}`) })
  const tellOps = () => { for (const c of clients) if (c.local) c.ws.send(JSON.stringify(lan())) }
  http.on('upgrade', (req, socket, headBuf) => {
    const u = new URL(req.url, 'http://x')
    const local = isLoop(req)
    const from = req.socket.remoteAddress
    if (u.pathname !== '/ws' || !hostOk(req.headers.host) || req.headers.origin !== `http://${req.headers.host}` || (!local && !lanOn)) return socket.destroy()
    let bus = null
    let bad = 0
    if (!local) {
      const code = u.searchParams.get('code') ?? ''
      if (blocked(from)) bad = 4002
      else if (!eq(code, pin)) {
        const g = Object.entries(guests).find(([, c]) => eq(code, c))
        if (g) bus = Number(g[0])
        else { fail(from); bad = blocked(from) ? 4002 : 4001 }
      }
    }
    wss.handleUpgrade(req, socket, headBuf, (ws) => {
      if (bad) return ws.close(bad)
      join_(ws, bus, local)
    })
  })
  function join_(ws, bus, local) {
    const c = { ws, bus, local, meters: new Set() }
    clients.add(c)
    ws.on('close', () => clients.delete(c))
    ws.on('error', () => ws.terminate())
    ws.send(JSON.stringify({ t: 'hello', bus }))
    ws.send(JSON.stringify(status()))
    if (local) ws.send(JSON.stringify(lan()))
    ws.on('message', async (data, binary) => {
      if (binary) {
        const h = head(data)
        if (!h || data.length > 256 || (state !== 'on' && !(state === 'lost' && h.addr === URGENT)) || !permits(busesOf(bus), h.addr, h.tags)) return
        watchLink(h, data)
        tx(data)
        // 콘솔은 보낸 쪽에 바뀐 값을 다시 알려주지 않으므로 다른 화면에는 여기서 전달한다
        if (h.tags && h.addr !== '/-action/clearsolo') for (const o of clients) if (o !== c && o.ws.readyState === 1) o.ws.send(data, { binary: true })
        return
      }
      let m
      try { m = JSON.parse(data.toString()) } catch { return }
      if (m?.t === 'meters' && Array.isArray(m.ids)) { c.meters = new Set(m.ids.filter((x) => typeof x === 'string' && /^\/meters\/\d{1,2}$/.test(x)).slice(0, 6)); if (state === 'on') for (const id of c.meters) tx(osc('/meters', 'si', id, 1)); return }
      if (bus != null) return
      if (m?.t === 'find') { const list = await find(); if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'found', list })) }
      else if (m?.t === 'connect') { if (typeof m.ip === 'string' && isLocalIp(m.ip)) connect(m.ip); else ws.send(JSON.stringify({ ...status(), error: '같은 네트워크 안의 주소만 쓸 수 있습니다. 예: 192.168.0.10' })) }
      else if (m?.t === 'disconnect') disconnect()
      else if (!local) return
      // 여기부터는 이 컴퓨터 화면에서만
      else if (m?.t === 'lan') {
        lanOn = !!m.on
        pin = digits(); guests = {}
        if (!lanOn) for (const o of clients) if (!o.local) o.ws.close()
        tellOps()
      } else if (m?.t === 'guest' && Number.isInteger(m.bus) && m.bus >= 1 && m.bus <= 16) {
        if (m.on) { let code; do code = digits(); while (code === pin || Object.values(guests).includes(code)); guests = { ...guests, [m.bus]: code } }
        else { const { [m.bus]: _x, ...rest } = guests; guests = rest; for (const o of clients) if (o.bus === m.bus) o.ws.close() }
        tellOps()
      }
    })
  }
  await new Promise((ok, no) => { udp.once('error', no); udp.bind(0, () => { udp.off('error', no); udp.setBroadcast(true); ok() }) })
  await new Promise((ok, no) => { http.once('error', no); http.listen(port, host, () => { http.off('error', no); ok() }) }).catch((e) => { clearInterval(beat); udp.close(); throw e })
  const actual = http.address().port
  return {
    port: actual, url: `http://127.0.0.1:${actual}`,
    close: () => { clearInterval(beat); for (const c of clients) c.ws.terminate(); wss.close(); udp.close(); http.closeAllConnections(); return new Promise((ok) => http.close(ok)) },
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(fileURLToPath(new URL('../dist', import.meta.url)))
  if (!existsSync(join(root, 'index.html'))) { console.error('먼저 npm run build 로 화면을 만들어 주세요.'); process.exit(1) }
  startBridge({ root }).then((b) => console.log(`브라우저에서 ${b.url} 을 여세요. 끝내려면 Ctrl+C`), (e) => { console.error(e.code === 'EADDRINUSE' ? `${PORT}번 포트를 이미 쓰고 있습니다. 앱이 이미 켜져 있는지 확인해 주세요.` : e.message); process.exit(1) })
}
