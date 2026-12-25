import { useCallback, useSyncExternalStore } from 'react'
import { decode, encode, f, i, meterFloats, rtaDb, s } from './osc'
import { A, basics, BLOCKS, CHS, globals, isLevel, STRIPS, two, typeOf, type Val } from './params'

export type Status = 'off' | 'connecting' | 'on' | 'lost'
export interface Found { ip: string; name: string; model: string; fw: string }
export interface Info {
  /** none: PC 앱이 아님, wait: 확인 중, pin: 번호 필요, open: 브리지 연결됨, demo: 연습 */
  bridge: 'wait' | 'none' | 'pin' | 'open' | 'closed' | 'demo'
  pinMsg: string
  status: Status
  console: Found | null
  /** null이면 전체 조작, 숫자면 그 Bus Monitor만 조작 */
  bus: number | null
  locked: boolean
  load: { done: number; total: number } | null
  found: Found[] | null
  finding: boolean
  lan: { on: boolean; urls: string[]; pin: string; guests: Record<string, string> } | null
  /** 콘솔이 답하지 않은 값의 수(펌웨어·모델에 따라 없을 수 있다) */
  silent: number
  undo: string | null
  error: string
}
export interface Link { send(b: Uint8Array): void; ctl(o: Record<string, unknown>): void; close(): void }
type Entry = [string, Val]
interface Step { label: string; key: string; at: number; from: Map<string, Val>; to: Map<string, Val> }

const same = (a: Val | undefined, b: Val | undefined) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.006 : a === b)
const WINDOW = 40

export class X32 {
  info: Info = { bridge: 'wait', pinMsg: '', status: 'off', console: null, bus: null, locked: true, load: null, found: null, finding: false, lan: null, silent: 0, undo: null, error: '' }
  vals = new Map<string, Val>()
  meters: Record<string, Float32Array> = {}
  private link: Link | null = null
  private infoSubs = new Set<() => void>()
  private subs = new Map<string, Set<() => void>>()
  private meterSubs = new Set<() => void>()
  private wants = new Map<string, number>()
  private steps: Step[] = []

  // ---------- 상태 ----------
  patch(p: Partial<Info>) { this.info = { ...this.info, ...p }; this.infoSubs.forEach((x) => x()) }
  subInfo = (fn: () => void) => { this.infoSubs.add(fn); return () => void this.infoSubs.delete(fn) }
  sub(addr: string, fn: () => void) {
    let l = this.subs.get(addr)
    if (!l) this.subs.set(addr, (l = new Set()))
    l.add(fn)
    return () => { l.delete(fn); if (!l.size) this.subs.delete(addr) }
  }
  num = (a: string, d = 0) => { const v = this.vals.get(a); return typeof v === 'number' ? v : d }
  str = (a: string) => String(this.vals.get(a) ?? '')
  private store(a: string, v: Val) { if (this.vals.get(a) === v) return; this.vals.set(a, v); this.subs.get(a)?.forEach((x) => x()) }

  // ---------- 연결 ----------
  attach(link: Link | null) { this.link?.close(); this.link = link; if (!link) this.clear() }
  private clear() {
    this.vals.clear(); this.meters = {}; this.steps = []; this.queue = []; this.pend.clear(); this.jobs = []
    clearTimeout(this.pumpT); this.pumpT = undefined
    this.subs.forEach((l) => l.forEach((x) => x())); this.meterSubs.forEach((x) => x())
    this.patch({ undo: null, load: null, silent: 0 })
  }
  ctl(o: Record<string, unknown>) { this.link?.ctl(o) }
  onCtl(m: Record<string, unknown>) {
    if (m.t === 'status') {
      const st = m.state as Status
      const before = this.info.status
      this.patch({ status: st, console: (m.console as Found) ?? null, error: String(m.error ?? '') })
      if (st === 'on' && before !== 'on') void this.sync()
      if (st === 'off') { this.clear(); this.patch({ locked: true }) }
    } else if (m.t === 'hello') this.patch({ bridge: 'open', bus: (m.bus as number) ?? null, locked: m.bus == null })
    else if (m.t === 'found') this.patch({ found: m.list as Found[], finding: false })
    else if (m.t === 'lan') this.patch({ lan: m as unknown as Info['lan'] })
  }
  onPacket(b: Uint8Array) {
    const m = decode(b)
    if (!m || !m.args.length) return
    const a = m.args[0]
    if (m.addr.startsWith('/meters/')) {
      if (a.t === 'b') { this.meters[m.addr] = m.addr === '/meters/15' ? rtaDb(a.v) : meterFloats(a.v); this.meterSubs.forEach((x) => x()) }
      return
    }
    if (a.t === 'b' || m.addr === '/xinfo') return
    const p = this.pend.get(m.addr)
    if (p) { this.pend.delete(m.addr); this.settle(m.addr); this.pump() }
    // 손으로 움직이는 중인 값은 늦게 도착한 옛 값으로 덮지 않는다
    if (!this.busy.has(m.addr)) this.store(m.addr, a.v)
  }

  /** 처음 연결했거나 끊겼다 돌아왔을 때 화면에 필요한 값을 모두 다시 읽는다. */
  private async sync() {
    this.steps = []; this.patch({ undo: null })
    const list = [...STRIPS.flatMap(basics), ...globals()]
    const missing = await this.load(list, true)
    const ha = [...CHS.map((c) => this.num(A.haIndex(c.n), -1)).filter((x) => x >= 0), ...CHS.map((c) => c.n - 1)]
    const user = BLOCKS.some((x) => this.num(`/config/routing/IN/${x}`) >= 20) ? CHS.map((c) => `/config/userrout/in/${two(c.n)}`) : []
    const more = await this.load([...[...new Set(ha)].flatMap((h) => [A.gain(h), A.phantom(h)]), ...user, ...this.watched()], true)
    this.patch({ silent: missing.length + more.length })
    this.subscribe()
    // 입력 경로가 바뀌면 채널에 물린 Preamp도 바뀐다
    this.offRoute?.()
    this.offRoute = this.sub('/config/routing/routswitch', () => void this.load(CHS.map((c) => A.haIndex(c.n))))
  }
  private offRoute: (() => void) | null = null
  private watched = () => [...this.subs.keys()].filter((a) => a[0] === '/' && !this.vals.has(a))

  // ---------- 읽기: 한 번에 40개까지만 묻고, 답이 없으면 다시 묻는다 ----------
  private queue: string[] = []
  private pend = new Map<string, { at: number; n: number }>()
  private jobs: { left: Set<string>; missing: string[]; total: number; progress: boolean; ok: (m: string[]) => void }[] = []
  private pumpT: ReturnType<typeof setTimeout> | undefined
  load(addrs: string[], progress = false): Promise<string[]> {
    const l = [...new Set(addrs)]
    if (!l.length || !this.link) return Promise.resolve([])
    return new Promise((ok) => {
      this.jobs.push({ left: new Set(l), missing: [], total: l.length, progress, ok })
      const have = new Set(this.queue)
      this.queue.push(...l.filter((a) => !this.pend.has(a) && !have.has(a)))
      this.pump()
    })
  }
  need(addrs: string[]): Promise<string[]> { return this.load(addrs.filter((a) => !this.vals.has(a))) }
  private settle(addr: string, lost = false) {
    for (const j of [...this.jobs]) {
      if (!j.left.delete(addr)) continue
      if (lost) j.missing.push(addr)
      if (j.progress && (j.left.size % 25 === 0)) this.patch({ load: j.left.size ? { done: j.total - j.left.size, total: j.total } : null })
      if (!j.left.size) { this.jobs = this.jobs.filter((x) => x !== j); j.ok(j.missing) }
    }
  }
  private pump() {
    const now = Date.now()
    for (const [a, p] of this.pend) {
      if (now - p.at < 350) continue
      if (p.n >= 4 || this.info.status !== 'on') { this.pend.delete(a); this.settle(a, true) }
      else { p.at = now; p.n++; this.link?.send(encode(a)) }
    }
    while (this.queue.length && this.pend.size < WINDOW) { const a = this.queue.shift()!; this.pend.set(a, { at: now, n: 1 }); this.link?.send(encode(a)) }
    if (this.pend.size && !this.pumpT) this.pumpT = setTimeout(() => { this.pumpT = undefined; this.pump() }, 60)
  }

  // ---------- 쓰기 ----------
  private busy = new Map<string, ReturnType<typeof setTimeout>>()
  private wait = new Map<string, ReturnType<typeof setTimeout>>()
  get canWrite() { return this.info.status === 'on' && !this.info.locked }
  /** 연주자 화면은 자기 Bus의 Send만 바꿀 수 있다(PC 앱에서도 한 번 더 막는다). */
  allowed(addr: string) {
    const b = this.info.bus
    if (b == null) return true
    const m = /^\/(?:ch|auxin|fxrtn)\/\d\d\/mix\/(\d\d)\/(?:on|level)$/.exec(addr)
    const n = m ? Number(m[1]) : 0
    return n === b || (!!n && Math.ceil(n / 2) === Math.ceil(b / 2) && !!this.num(A.busLink(b)))
  }
  private out(a: string, v: Val) { const t = typeOf(a); this.link?.send(encode(a, t === 's' ? s(String(v)) : t === 'f' ? f(Number(v)) : i(Number(v)))) }
  /** 값 하나를 바꾼다. 연속으로 움직이면 30ms마다 마지막 값만 보낸다. */
  private write(a: string, v: Val) {
    this.store(a, v)
    if (!this.wait.has(a)) { this.out(a, v); this.wait.set(a, setTimeout(() => { this.wait.delete(a); if (this.vals.get(a) !== v) this.out(a, this.vals.get(a)!) }, 30)) }
    clearTimeout(this.busy.get(a))
    // 손을 떼면 콘솔에 실제로 들어간 값을 다시 읽어 확인한다
    this.busy.set(a, setTimeout(() => { this.busy.delete(a); void this.load([a]) }, 400))
  }
  private remember(label: string, key: string, list: Entry[]) {
    const now = Date.now()
    let st = this.steps.at(-1)
    if (!st || !key || st.key !== key || now - st.at > 1200) { st = { label, key, at: now, from: new Map(), to: new Map() }; this.steps.push(st); if (this.steps.length > 60) this.steps.shift() }
    st.at = now
    for (const [a, v] of list) { if (!st.from.has(a)) st.from.set(a, this.vals.get(a) ?? v); st.to.set(a, v) }
    if (this.info.undo !== st.label) this.patch({ undo: st.label })
  }
  /** Stereo로 묶인 채널·Bus는 짝에도 같은 값을 보낸다. 팬·이름·입력 Gain은 각자 둔다. */
  private mirror(list: Entry[]): Entry[] {
    const out = new Map(list)
    for (const [a, v] of list) {
      const m = /^\/(ch|bus)\/(\d\d)\/(mix\/(?:fader|on|st)|(?:eq|gate|dyn|grp)\/.+|mix\/\d\d\/(?:on|level|type))$/.exec(a)
      if (!m) continue
      const n = Number(m[2])
      const other = two(n % 2 ? n + 1 : n - 1)
      if (this.num(m[1] === 'ch' ? A.link(n) : A.busLink(n))) out.set(`/${m[1]}/${other}/${m[3]}`, v)
    }
    for (const [a, v] of [...out]) {
      const m = /^(\/(?:ch|auxin|fxrtn)\/\d\d\/mix\/)(\d\d)(\/(?:on|level))$/.exec(a)
      if (m && this.num(A.busLink(Number(m[2])))) { const n = Number(m[2]); out.set(m[1] + two(n % 2 ? n + 1 : n - 1) + m[3], v) }
    }
    return [...out]
  }
  set(label: string, list: Entry[], key = ''): boolean {
    const l = this.mirror(list).filter(([a, v]) => this.vals.has(a) && this.allowed(a) && !(this.vals.get(a) === v))
    if (!this.canWrite) return false
    if (!l.length) return true
    this.remember(label, key, l)
    for (const [a, v] of l) this.write(a, v)
    return true
  }
  /** 여러 값을 한꺼번에 보낸다. Fader는 0.3초에 걸쳐 옮기고, 보낸 뒤 다시 읽어 실제로 들어갔는지 센다. */
  async send(label: string, list: Entry[], record = true): Promise<{ sent: number; failed: string[] }> {
    const l = list.filter(([a, v]) => this.allowed(a) && !same(this.vals.get(a), v))
    if (!this.canWrite || !l.length) return { sent: 0, failed: [] }
    if (record) this.remember(label, '', l)
    const fades = l.filter(([a]) => isLevel(a)).map(([a, v]) => ({ a, from: this.num(a), to: Number(v) }))
    let n = 0
    for (const [a, v] of l) if (!isLevel(a)) { this.store(a, v); this.out(a, v); if (++n % 12 === 0) await sleep(6) }
    for (let k = 1; k <= 8 && fades.length; k++) { for (const x of fades) { const v = k === 8 ? x.to : x.from + ((x.to - x.from) * k) / 8; this.store(x.a, v); this.out(x.a, v) } await sleep(38) }
    await sleep(60)
    let bad = l
    for (let k = 0; k < 2 && bad.length; k++) {
      if (k) { for (const [a, v] of bad) this.out(a, v); await sleep(80) }
      // 확인 답이 안 온 값은 들어갔다고 치지 않는다
      const lost = new Set(await this.load(bad.map(([a]) => a)))
      bad = bad.filter(([a, v]) => lost.has(a) || !same(this.vals.get(a), v))
    }
    return { sent: l.length - bad.length, failed: bad.map(([a]) => a) }
  }
  /** 마지막 조작을 되돌린다. 그 사이 다른 곳에서 또 바꾼 값은 건드리지 않는다. */
  async undo(): Promise<{ label: string; n: number; skipped: number } | null> {
    if (!this.canWrite) return null
    const st = this.steps.pop()
    if (!st) return null
    this.patch({ undo: this.steps.at(-1)?.label ?? null })
    const back = [...st.from].filter(([a]) => same(this.vals.get(a), st.to.get(a)))
    const r = await this.send(st.label, back, false)
    return { label: st.label, n: r.sent, skipped: st.from.size - back.length }
  }
  /** 비상 조작. 잠겨 있어도, 응답이 끊긴 것 같아도 바로 세 번 보내고 들어갔는지 확인한다. */
  async emergency(addr: string, v: Val): Promise<boolean> {
    if (this.info.bus != null || !this.link || this.info.status === 'off') return false
    this.store(addr, v)
    for (let k = 0; k < 12; k++) {
      this.out(addr, v)
      await sleep(k < 3 ? 25 : 120)
      if (k >= 2 && !(await this.load([addr])).length && this.vals.get(addr) === v) return true
    }
    return false
  }
  action(addr: string, v: number) { if (this.info.status === 'on' && this.info.bus == null) this.out(addr, v) }
  solo(addr: string, on: boolean) { if (this.canWrite && this.info.bus == null) { this.store(addr, on ? 1 : 0); this.out(addr, on ? 1 : 0) } }

  // ---------- 미터 ----------
  onMeter(ids: string[], fn: () => void) {
    this.meterSubs.add(fn)
    ids.forEach((x) => this.wants.set(x, (this.wants.get(x) ?? 0) + 1))
    this.subscribe()
    return () => { this.meterSubs.delete(fn); ids.forEach((x) => { const n = (this.wants.get(x) ?? 1) - 1; if (n) this.wants.set(x, n); else this.wants.delete(x) }); this.subscribe() }
  }
  private subT: ReturnType<typeof setTimeout> | undefined
  private subscribe() { clearTimeout(this.subT); this.subT = setTimeout(() => this.ctl({ t: 'meters', ids: [...this.wants.keys()] }), 20) }
}
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))

export const x32 = new X32()
export const useInfo = () => useSyncExternalStore(x32.subInfo, () => x32.info)
export function useVal(addr: string): Val | undefined {
  return useSyncExternalStore(useCallback((fn: () => void) => x32.sub(addr, fn), [addr]), () => x32.vals.get(addr))
}
export const useNum = (addr: string, d = 0): number => { const v = useVal(addr); return typeof v === 'number' ? v : d }
