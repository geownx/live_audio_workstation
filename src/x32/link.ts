import { x32, type Link } from './client'
import { encode, i, s } from './osc'
import { SimConsole } from './sim'

/** 연습 모드: 브라우저 안의 가상 콘솔에 연결한다. */
export let sim: SimConsole | null = null
export function startDemo(): void {
  const con = new SimConsole()
  sim = con
  let ids: string[] = []
  let left = 0
  const t = setInterval(() => {
    if ((left -= 0.05) <= 0) { left = 7; ids.forEach((id) => con.handle(encode('/meters', s(id), i(1)))) }
    con.tick(0.05).forEach((p) => x32.onPacket(p))
  }, 50)
  const link: Link = {
    send: (b) => { const r = con.handle(b); if (r.replies.length) setTimeout(() => r.replies.forEach((p) => x32.onPacket(p)), 2) },
    ctl: (o) => { if (o.t === 'meters') { ids = o.ids as string[]; left = 0 } else if (o.t === 'disconnect') stopDemo() },
    close: () => clearInterval(t),
  }
  x32.attach(link)
  x32.patch({ bridge: 'demo', bus: null, locked: false })
  x32.onCtl({ t: 'status', state: 'on', console: { ip: '', name: con.name, model: 'X32', fw: '' } })
}
export function stopDemo(): void {
  sim = null
  x32.attach(null)
  x32.patch({ bridge: 'wait', status: 'off', console: null, locked: true })
  void openBridge()
}

let ws: WebSocket | null = null
let retry: ReturnType<typeof setTimeout> | undefined
const codeKey = 'law-x32-code'
export const savedCode = () => { try { return sessionStorage.getItem(codeKey) ?? '' } catch { return '' } }
const keep = (c: string) => { try { if (c) sessionStorage.setItem(codeKey, c); else sessionStorage.removeItem(codeKey) } catch { /* 이번에만 씀 */ } }

/** PC 앱이 띄운 페이지인지 확인하고 연결한다. 일반 웹사이트에서는 'none'이 된다. */
export async function openBridge(code = savedCode()): Promise<void> {
  if (sim || ws) return
  clearTimeout(retry)
  let meta: { law?: number; open?: boolean } | null = null
  if (location.protocol === 'http:') try { const r = await fetch('bridge.json', { cache: 'no-store' }); if (r.ok) meta = await r.json() } catch { /* 브리지 아님 */ }
  if (sim || ws) return
  if (meta?.law !== 1) return x32.patch({ bridge: x32.info.bridge === 'closed' ? 'closed' : 'none' })
  if (!meta.open && !code) return x32.patch({ bridge: 'pin', pinMsg: '' })
  const w = new WebSocket(`ws://${location.host}/ws${code ? `?code=${encodeURIComponent(code)}` : ''}`)
  ws = w
  w.binaryType = 'arraybuffer'
  let hello = false
  w.onmessage = (e) => {
    if (typeof e.data !== 'string') return x32.onPacket(new Uint8Array(e.data as ArrayBuffer))
    const m = JSON.parse(e.data) as Record<string, unknown>
    if (m.t === 'hello') { hello = true; keep(code) }
    x32.onCtl(m)
  }
  w.onclose = (e) => {
    if (ws !== w) return
    ws = null
    if (sim) return
    x32.attach(null)
    if (e.code === 4001 || (!hello && code)) { keep(''); return x32.patch({ bridge: 'pin', status: 'off', pinMsg: e.code === 4001 ? '번호가 맞지 않거나 바뀌었습니다.' : e.code === 4002 ? '여러 번 틀려서 1분 동안 막혔습니다.' : '컴퓨터의 앱에 연결하지 못했습니다. 같은 와이파이인지, 접속 허용이 켜져 있는지 확인해 주세요.' }) }
    if (e.code === 4002) return x32.patch({ bridge: 'pin', status: 'off', pinMsg: '여러 번 틀려서 1분 동안 막혔습니다.' })
    x32.patch({ bridge: 'closed', status: 'off' })
    retry = setTimeout(() => void openBridge(), 2000)
  }
  x32.attach({ send: (b) => { if (w.readyState === 1) w.send(b as Uint8Array<ArrayBuffer>) }, ctl: (o) => { if (w.readyState === 1) w.send(JSON.stringify(o)) }, close: () => { if (ws === w) ws = null; w.close() } })
}
