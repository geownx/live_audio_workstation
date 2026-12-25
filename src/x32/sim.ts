import { decode, encode, f, i, s, type Msg } from './osc'
import { A, AUXS, BUSES, CHS, DCAS, dbFader, enc, everything, faderDb, globals, MAIN, MONO, R, RTA_HZ, STRIPS, basics, two, typeOf, type Val } from './params'

// 연습 모드와 자동 테스트에 쓰는 가상 콘솔. 실제 X32의 응답 형식을 흉내 낼 뿐 소리는 처리하지 않는다.
const SCENE: [string, number][] = [
  ['Kick', 1], ['Snare', 1], ['HiHat', 1], ['OH L', 1], ['OH R', 1], ['Bass', 5], ['E.Gtr 1', 3], ['E.Gtr 2', 3], ['A.Gtr', 3], ['Keys L', 2], ['Keys R', 2], ['Lead Vox', 4], ['Vox 1', 4], ['Vox 2', 4], ['Speech', 7], ['', 0], ['PC L', 6], ['PC R', 6],
]
export class SimConsole {
  vals = new Map<string, Val>()
  private meters = new Map<string, number>()
  private t = 0
  private howl = 0
  constructor(public name = '연습용 콘솔', public ip = '0.0.0.0') {
    const ha = Array.from({ length: 32 }, (_, n) => n)
    for (const a of [...everything(ha), ...STRIPS.flatMap(basics), ...globals()]) this.vals.set(a, typeOf(a) === 's' ? '' : 0)
    for (let n = 1; n <= 32; n++) this.vals.set(`/config/userrout/in/${two(n)}`, n)
    const v = (a: string, x: Val) => this.vals.set(a, x)
    for (const st of STRIPS) {
      if (st.kind !== 'dca') { v(A.on(st), 1); v(`${st.key}/eq/on`, 1) } else v(A.on(st), 1)
      if (this.vals.has(A.pan(st))) v(A.pan(st), 0.5)
      for (let b = 1; b <= 6; b++) if (this.vals.has(`${st.key}/eq/${b}/f`)) { v(`${st.key}/eq/${b}/type`, 2); v(`${st.key}/eq/${b}/f`, enc(R.freq, [100, 400, 2000, 8000, 10000, 12000][b - 1])); v(`${st.key}/eq/${b}/g`, 0.5); v(`${st.key}/eq/${b}/q`, enc(R.eqq, 2)) }
      if (this.vals.has(`${st.key}/dyn/thr`)) { v(`${st.key}/dyn/thr`, enc(R.dthr, -18)); v(`${st.key}/dyn/ratio`, 5); v(`${st.key}/dyn/attack`, enc(R.attack, 10)); v(`${st.key}/dyn/hold`, enc(R.hold, 10)); v(`${st.key}/dyn/release`, enc(R.release, 150)); v(`${st.key}/dyn/mix`, 1) }
      if (this.vals.has(`${st.key}/gate/thr`)) { v(`${st.key}/gate/mode`, 3); v(`${st.key}/gate/thr`, enc(R.gthr, -45)); v(`${st.key}/gate/range`, enc(R.grange, 40)); v(`${st.key}/gate/hold`, enc(R.hold, 50)); v(`${st.key}/gate/release`, enc(R.release, 200)) }
      for (let b = 1; b <= 16; b++) if (this.vals.has(A.send(st, b, 'on'))) { v(A.send(st, b, 'on'), 1); if (b % 2) v(A.send(st, b, 'pan'), 0.5) }
      if (this.vals.has(`${st.key}/preamp/trim`)) v(`${st.key}/preamp/trim`, 0.5)
    }
    ;['1-8', '9-16', '17-24', '25-32'].forEach((b, k) => { v(`/config/routing/IN/${b}`, k); v(`/config/routing/PLAY/${b}`, 16 + k); v(`/config/routing/CARD/${b}`, k) })
    CHS.forEach((c, k) => {
      const [name, color] = SCENE[k] ?? ['', 0]
      v(A.name(c), name); v(A.color(c), color); v(`${c.key}/config/source`, c.n); v(`${c.key}/mix/st`, 1); v(A.haIndex(c.n), k); v(`${c.key}/preamp/hpf`, enc(R.hpf, 100)); v(`${c.key}/preamp/hpslope`, 1)
      v(A.fader(c), name ? dbFader([-6, -8, -14, -12, -12, -5, -9, -9, -11, -8, -8, -3, -7, -7, -4, -90, -10, -10][k]) : 0)
      v(A.gain(k), enc(R.gain, name ? 30 : 0))
      if (['HiHat', 'OH L', 'OH R'].includes(name)) v(A.phantom(k), 1)
      if (color === 1) v(`${c.key}/grp/dca`, 1); else if (color === 4) v(`${c.key}/grp/dca`, 8); else if (color) v(`${c.key}/grp/dca`, 4)
      if (name) for (const b of [1, 2, 3, 4]) v(A.send(c, b, 'level'), dbFader(-20 + ((k * b) % 5) * 3))
    })
    for (const n of [4, 10]) if (n % 2 === 0) v(A.link(n), n === 10 ? 1 : 0)
    v(A.link(18), 1)
    ;['Lead Mon', 'Vox Mon', 'Drum Mon', 'Gtr Mon'].forEach((x, k) => { v(A.name(BUSES[k]), x); v(A.fader(BUSES[k]), dbFader(0)) })
    ;['Drums', '', 'Band', 'Vocals'].forEach((x, k) => v(A.name(DCAS[k]), x))
    DCAS.forEach((d) => v(A.fader(d), dbFader(0)))
    for (let n = 1; n <= 16; n++) { v(A.p16(n, 'src'), 25 + n); v(A.p16(n, 'pos'), 2) } // 콘솔 기본값: 채널 1~16의 Direct Out
    v(A.fader(MAIN), dbFader(-5)); v(A.name(MAIN), 'LR'); v(A.fader(MONO), 0)
    AUXS.forEach((a) => v(`${a.key}/config/name`, ''))
  }
  /** 받은 패킷에 대한 답. set이면 바뀐 주소를 changed에 담는다. */
  handle(buf: Uint8Array): { replies: Uint8Array[]; changed: string | null; meters?: string } {
    const m = decode(buf)
    if (!m) return { replies: [], changed: null }
    if (m.addr === '/xinfo') return { replies: [encode('/xinfo', s(this.ip), s(this.name), s('X32'), s('4.06'))], changed: null }
    if (m.addr === '/info') return { replies: [encode('/info', s('V2.07'), s(this.name), s('X32'), s('4.06'))], changed: null }
    if (m.addr === '/xremote') return { replies: [], changed: null }
    if (m.addr === '/meters' && m.args[0]?.t === 's') { this.meters.set(m.args[0].v, 10); return { replies: [], changed: null, meters: m.args[0].v } }
    if (m.addr === '/-action/clearsolo') { STRIPS.forEach((x) => this.vals.set(A.solo(x), 0)); return { replies: STRIPS.map((x) => this.packet(A.solo(x))!), changed: null } }
    if (!this.vals.has(m.addr)) return { replies: [], changed: null } // 실제 콘솔도 모르는 주소에는 답하지 않는다
    const ha = /^\/-ha\/(\d\d)\/index$/.exec(m.addr)
    if (ha && this.num('/config/routing/routswitch') && this.num(`/config/routing/PLAY/${['1-8', '9-16', '17-24', '25-32'][Number(ha[1]) >> 3]}`) >= 16) return { replies: [encode(m.addr, i(-1))], changed: null }
    if (!m.args.length) return { replies: [this.packet(m.addr)!], changed: null }
    this.set(m)
    return { replies: [], changed: m.addr }
  }
  private set(m: Msg) {
    const a = m.args[0]
    if (a.t === 'b') return
    const want = typeOf(m.addr)
    if (want === 's') { if (a.t === 's') this.vals.set(m.addr, a.v.slice(0, 12)) }
    else if (a.t !== 's') this.vals.set(m.addr, want === 'f' ? Math.fround(Math.min(1, Math.max(0, a.v))) : Math.round(a.v))
  }
  packet(addr: string): Uint8Array | null {
    const v = this.vals.get(addr)
    if (v == null) return null
    const t = typeOf(addr)
    return encode(addr, t === 's' ? s(String(v)) : t === 'f' ? f(Number(v)) : i(Number(v)))
  }
  num = (a: string) => Number(this.vals.get(a) ?? 0)
  /** SuperRack 컴퓨터가 살아 있는지(연습·시험용) */
  rack = true
  ringing(on: boolean) { this.howl = on ? 1 : 0 }
  /** 50ms마다 부른다. 구독 중인 미터 패킷을 돌려준다. */
  tick(dt: number): Uint8Array[] {
    this.t += dt
    const t = this.t
    const out: Uint8Array[] = []
    const beat = (hz: number, ph: number, sharp: number) => Math.exp(-(((t * hz + ph) % 1) * sharp))
    const lv = CHS.map((_, k) => {
      const color = SCENE[k]?.[1] ?? 0
      if (this.num('/config/routing/routswitch') && !this.rack && this.num(`/config/routing/PLAY/${['1-8', '9-16', '17-24', '25-32'][k >> 3]}`) >= 16) return 0 // 카드에서 받는데 컴퓨터가 멈춤
      if (!SCENE[k]?.[0]) return 1e-5
      const g = 10 ** ((this.num(A.gain(k)) * 72 - 12 - 30) / 20)
      const base = color === 1 ? 0.5 * beat(k === 0 ? 1.1 : k === 1 ? 0.55 : 2.2, k * 0.5, 7) + 0.004 : color === 7 ? 0.002 : 0.12 + 0.08 * Math.sin(t * (1.7 + (k % 5) * 0.6) + k)
      return base * g
    })
    const gated = CHS.map((c, k) => (this.num(`${c.key}/gate/on`) && linDb(lv[k]) < this.num(`${c.key}/gate/thr`) * 80 - 80 ? 0.05 : 1))
    const comp = CHS.map((c, k) => { if (!this.num(`${c.key}/dyn/on`)) return 1; const over = linDb(lv[k]) - (this.num(`${c.key}/dyn/thr`) * 60 - 60); return over > 0 ? 10 ** ((-over * 0.66) / 20) : 1 })
    const sum = (gain: (k: number) => number) => Math.sqrt(CHS.reduce((x, _, k) => x + (lv[k] * gated[k] * comp[k] * gain(k)) ** 2, 0))
    const lin = (x: number) => 10 ** (faderDb(x) / 20) || 0
    const dca = (c: (typeof CHS)[number]) => DCAS.reduce((x, d, k) => (this.num(`${c.key}/grp/dca`) & (1 << k) ? x * (this.num(A.on(d)) ? lin(this.num(A.fader(d))) : 0) : x), 1)
    const main = sum((k) => (this.num(A.on(CHS[k])) ? lin(this.num(A.fader(CHS[k]))) * dca(CHS[k]) : 0)) * lin(this.num(A.fader(MAIN))) * (this.num(A.on(MAIN)) ? 1 : 0)
    const bus = BUSES.map((b) => sum((k) => (this.num(A.send(CHS[k], b.n, 'on')) && this.num(A.on(CHS[k])) ? lin(this.num(A.send(CHS[k], b.n, 'level'))) : 0)) * lin(this.num(A.fader(b))) * this.num(A.on(b)))
    for (const [id, left] of this.meters) {
      if (left <= 0) { this.meters.delete(id); continue }
      this.meters.set(id, left - dt)
      if (id === '/meters/1') out.push(blob(id, [...lv, ...gated, ...comp]))
      if (id === '/meters/2') out.push(blob(id, [...bus, 0, 0, 0, 0, 0, 0, main, main * 0.97, 0, ...new Array(24).fill(1)]))
      if (id === '/meters/3') out.push(blob(id, new Array(22).fill(1e-5)))
      if (id === '/meters/15') {
        const b = new Uint8Array(204), v = new DataView(b.buffer)
        v.setInt32(0, 50, true)
        RTA_HZ.forEach((hz, k) => {
          let d = 20 * Math.log10(main + 1e-5) - 22 - 9 * Math.abs(Math.log10(hz / 250)) + 3 * Math.sin(t * 3 + k * 0.7) + 2 * Math.sin(t * 7.1 + k * 1.9)
          d += Math.max(0, 9 + this.cut(RTA_HZ[37]) * 1) * Math.exp(-(((k - 37) / 1.2) ** 2)) // 260Hz 부근 공진
          if (this.howl && Math.abs(k - 75) < 1) d = Math.max(d, -14 + this.cut(RTA_HZ[75]) * 2)
          v.setInt16(4 + k * 2, Math.max(-32768, Math.round(Math.min(0, d) * 256)), true)
        })
        out.push(encode(id, { t: 'b', v: b }))
      }
    }
    return out
  }
  /** Main EQ로 그 주파수를 줄이면 연습용 Feedback도 줄어든다 */
  private cut(hz: number): number {
    let d = 0
    for (let b = 1; b <= 6; b++) { const fr = 20 * 1000 ** this.num(`/main/st/eq/${b}/f`); if (Math.abs(Math.log2(fr / hz)) < 0.15) d += this.num(`/main/st/eq/${b}/g`) * 30 - 15 }
    return d
  }
}
const linDb = (x: number) => 20 * Math.log10(Math.max(x, 1e-6))
function blob(id: string, l: number[]): Uint8Array {
  const b = new Uint8Array(4 + l.length * 4), v = new DataView(b.buffer)
  v.setInt32(0, l.length, true)
  l.forEach((x, k) => v.setFloat32(4 + k * 4, x, true))
  return encode(id, { t: 'b', v: b })
}
