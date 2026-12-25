import type { Group } from '../domain/types'

// X32 파라미터 주소와 값 변환. 주소·범위는 공개 자료(X32-Behringer, Bitfocus Companion 모듈)에서 확인한 것만 쓴다.
export type Val = number | string
export const two = (n: number) => String(n).padStart(2, '0')
const span = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from)

export type Kind = 'ch' | 'auxin' | 'fxrtn' | 'bus' | 'mtx' | 'dca' | 'main' | 'mono'
export interface Strip {
  key: string // 주소 앞부분: /ch/01
  kind: Kind
  n: number
  short: string
  label: string
  solo: number // /-stat/solosw 번호
  sel: number | null // /-stat/selidx 번호
}
const strip = (kind: Kind, n: number, key: string, short: string, label: string, solo: number, sel: number | null): Strip => ({ kind, n, key, short, label, solo, sel })
export const CHS = span(32).map((n) => strip('ch', n, `/ch/${two(n)}`, two(n), `CH ${two(n)}`, n, n - 1))
export const AUXS = span(8).map((n) => strip('auxin', n, `/auxin/${two(n)}`, `A${n}`, `AUX ${n}`, n + 32, n + 31))
export const FXS = span(8).map((n) => strip('fxrtn', n, `/fxrtn/${two(n)}`, `FX${Math.ceil(n / 2)}${n % 2 ? 'L' : 'R'}`, `FX ${Math.ceil(n / 2)}${n % 2 ? 'L' : 'R'}`, n + 40, n + 39))
export const BUSES = span(16).map((n) => strip('bus', n, `/bus/${two(n)}`, `B${n}`, `Bus ${n}`, n + 48, n + 47))
export const MTXS = span(6).map((n) => strip('mtx', n, `/mtx/${two(n)}`, `M${n}`, `Matrix ${n}`, n + 64, n + 63))
export const MAIN = strip('main', 1, '/main/st', 'LR', 'Main LR', 71, 70)
export const MONO = strip('mono', 1, '/main/m', 'M/C', 'Mono/Center', 72, 71)
export const DCAS = span(8).map((n) => strip('dca', n, `/dca/${n}`, `D${n}`, `DCA ${n}`, n + 72, null))
export const STRIPS = [...CHS, ...AUXS, ...FXS, ...BUSES, ...MTXS, MAIN, MONO, ...DCAS]
export const stripOf = (key: string) => STRIPS.find((x) => x.key === key)
/** Bus로 보낼 수 있는 입력 */
export const isInput = (s: Strip) => s.kind === 'ch' || s.kind === 'auxin' || s.kind === 'fxrtn'

export const A = {
  name: (s: Strip) => `${s.key}/config/name`,
  color: (s: Strip) => `${s.key}/config/color`,
  fader: (s: Strip) => (s.kind === 'dca' ? `${s.key}/fader` : `${s.key}/mix/fader`),
  on: (s: Strip) => (s.kind === 'dca' ? `${s.key}/on` : `${s.key}/mix/on`),
  pan: (s: Strip) => `${s.key}/mix/pan`,
  send: (s: Strip, bus: number, leaf: 'on' | 'level' | 'pan' | 'type') => `${s.key}/mix/${two(bus)}/${leaf}`,
  solo: (s: Strip) => `/-stat/solosw/${two(s.solo)}`,
  haIndex: (n: number) => `/-ha/${two(n - 1)}/index`,
  gain: (ha: number) => `/headamp/${String(ha).padStart(3, '0')}/gain`,
  phantom: (ha: number) => `/headamp/${String(ha).padStart(3, '0')}/phantom`,
  link: (n: number) => { const a = n % 2 ? n : n - 1; return `/config/chlink/${a}-${a + 1}` },
  /** Ultranet(P16) 출력 16개. src는 보낼 신호, pos는 신호 위치 */
  p16: (n: number, leaf: 'src' | 'pos') => `/outputs/p16/${two(n)}/${leaf}`,
  busLink: (n: number) => { const a = n % 2 ? n : n - 1; return `/config/buslink/${a}-${a + 1}` },
}
export const hasPan = (s: Strip) => s.kind !== 'mtx' && s.kind !== 'dca' && s.kind !== 'mono'
export const eqBands = (s: Strip) => (s.kind === 'dca' ? 0 : isInput(s) ? 4 : 6)
export const hasDyn = (s: Strip) => s.kind !== 'auxin' && s.kind !== 'fxrtn' && s.kind !== 'dca'

// ---------- 값 변환 (콘솔은 0~1 실수를 쓴다) ----------
export interface Range { min: number; max: number; steps: number; log?: boolean; unit: string }
export const R = {
  trim: { min: -18, max: 18, steps: 144, unit: 'dB' }, gain: { min: -12, max: 60, steps: 144, unit: 'dB' }, hpf: { min: 20, max: 400, steps: 100, log: true, unit: 'Hz' },
  gthr: { min: -80, max: 0, steps: 160, unit: 'dB' }, grange: { min: 3, max: 60, steps: 57, unit: 'dB' }, attack: { min: 0, max: 120, steps: 120, unit: 'ms' },
  hold: { min: 0.02, max: 2000, steps: 100, log: true, unit: 'ms' }, release: { min: 5, max: 4000, steps: 100, log: true, unit: 'ms' },
  dthr: { min: -60, max: 0, steps: 120, unit: 'dB' }, knee: { min: 0, max: 5, steps: 5, unit: '' }, mgain: { min: 0, max: 24, steps: 48, unit: 'dB' }, wet: { min: 0, max: 100, steps: 20, unit: '%' },
  freq: { min: 20, max: 20000, steps: 200, log: true, unit: 'Hz' }, eqg: { min: -15, max: 15, steps: 120, unit: 'dB' }, eqq: { min: 10, max: 0.3, steps: 71, log: true, unit: 'Q' },
  pan: { min: -100, max: 100, steps: 100, unit: '' },
} satisfies Record<string, Range>
const clamp = (x: number) => Math.min(1, Math.max(0, x))
export const dec = (r: Range, x: number): number => (r.log ? r.min * (r.max / r.min) ** clamp(x) : r.min + (r.max - r.min) * clamp(x))
export const enc = (r: Range, v: number): number => clamp(Math.round((r.log ? Math.log(v / r.min) / Math.log(r.max / r.min) : (v - r.min) / (r.max - r.min)) * r.steps) / r.steps)
export const show = (r: Range, x: number): string => {
  const v = dec(r, x)
  if (r === R.pan) { const p = Math.round(v); return p === 0 ? 'C' : p < 0 ? `L${-p}` : `R${p}` }
  if (r.unit === 'Hz') return v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 1 : 2)}kHz` : `${Math.round(v)}Hz`
  if (r.unit === 'Q') return v.toFixed(1)
  return `${r.unit === 'dB' && v > 0 ? '+' : ''}${Math.abs(v) >= 10 || r.steps < 10 ? Math.round(v * 2) / 2 : Math.round(v * 100) / 100}${r.unit}`
}
/** Fader 위치(0~1) ↔ dB. 0은 -∞ */
export const faderDb = (x: number): number => (x >= 0.5 ? 40 * x - 30 : x >= 0.25 ? 80 * x - 50 : x >= 0.0625 ? 160 * x - 70 : x > 0 ? 480 * x - 90 : -Infinity)
export const dbFader = (d: number): number => clamp(d <= -90 ? 0 : d < -60 ? (d + 90) / 480 : d < -30 ? (d + 70) / 160 : d < -10 ? (d + 50) / 80 : (d + 30) / 40)
export const dbText = (x: number): string => { const d = faderDb(x); return d === -Infinity ? '-∞' : `${d > 0.04 ? '+' : ''}${Math.abs(d) < 0.05 ? '0.0' : d.toFixed(1)}` }
/** 미터 선형값 → 0~1 높이(-60~0dBFS) */
export const meterPos = (lin: number): number => clamp((20 * Math.log10(Math.max(lin, 1e-6)) + 60) / 60)
export const linDb = (lin: number): number => 20 * Math.log10(Math.max(lin, 1e-6))

export const GATE_MODES = ['Expander 2:1', 'Expander 3:1', 'Expander 4:1', 'Gate', 'Ducker']
export const RATIOS = ['1.1', '1.3', '1.5', '2', '2.5', '3', '4', '5', '7', '10', '20', '100']
export const EQ_TYPES = ['Low Cut', 'Low Shelf', 'PEQ', 'VEQ', 'High Shelf', 'High Cut']
export const COLORS = ['끔', '빨강', '초록', '노랑', '파랑', '자홍', '하늘', '흰색']
export const COLOR_HEX = ['#5a5e66', '#ff6b61', '#5fd08a', '#f3cf52', '#5b9dff', '#e883e0', '#62d3e8', '#f0f0ee']
export const colorHex = (v: Val | undefined) => COLOR_HEX[Number(v ?? 0) % 8]
/** 이 앱의 채널 종류 ↔ 콘솔 색 */
export const GROUP_COLOR: Record<Group, number> = { drum: 1, bass: 5, guitar: 3, keys: 2, vocal: 4, speech: 7, track: 6, etc: 0 }
export const colorGroup = (v: number): Group => (Object.entries(GROUP_COLOR).find(([, c]) => c === v % 8)?.[0] ?? 'etc') as Group

const FLOATS = new Set(['fader', 'level', 'mlevel', 'pan', 'trim', 'hpf', 'gain', 'thr', 'range', 'attack', 'hold', 'release', 'knee', 'mgain', 'mix', 'f', 'g', 'q', 'time'])
export function typeOf(addr: string): 's' | 'f' | 'i' {
  const leaf = addr.slice(addr.lastIndexOf('/') + 1)
  return leaf === 'name' ? 's' : FLOATS.has(leaf) ? 'f' : 'i'
}
export const isLevel = (addr: string) => /\/(fader|level|mlevel)$/.test(addr)

// ---------- 주소 묶음 ----------
export type Area = '이름·색' | 'Fader·Mute' | 'EQ' | 'Gate·Comp' | 'Monitor Send' | '입력 Gain·48V' | 'DCA·Mute 그룹' | 'P16'
export const AREAS: Area[] = ['Fader·Mute', 'EQ', 'Gate·Comp', 'Monitor Send', 'DCA·Mute 그룹', '이름·색', '입력 Gain·48V', 'P16']
export function areaOf(addr: string): Area {
  if (addr.startsWith('/outputs/p16/')) return 'P16'
  if (/\/config\/|\/config$|link\//.test(addr) && !addr.startsWith('/config/mute')) return '이름·색'
  if (addr.includes('/headamp/') || addr.includes('/preamp/') || addr.includes('/delay/')) return '입력 Gain·48V'
  if (addr.includes('/eq/')) return 'EQ'
  if (/\/(gate|dyn)\//.test(addr)) return 'Gate·Comp'
  if (/\/mix\/\d\d\//.test(addr)) return 'Monitor Send'
  if (addr.includes('/grp/') || addr.startsWith('/config/mute')) return 'DCA·Mute 그룹'
  return 'Fader·Mute'
}
const eqAddrs = (s: Strip) => (eqBands(s) ? [`${s.key}/eq/on`, ...span(eqBands(s)).flatMap((b) => ['type', 'f', 'g', 'q'].map((x) => `${s.key}/eq/${b}/${x}`))] : [])
const dynAddrs = (s: Strip) => (hasDyn(s) ? ['on', 'mode', 'det', 'env', 'thr', 'ratio', 'knee', 'mgain', 'attack', 'hold', 'release', 'mix', 'auto'].map((x) => `${s.key}/dyn/${x}`) : [])
const gateAddrs = (s: Strip) => (s.kind === 'ch' ? ['on', 'mode', 'thr', 'range', 'attack', 'hold', 'release'].map((x) => `${s.key}/gate/${x}`) : [])
const preAddrs = (s: Strip) => (s.kind === 'ch' ? ['trim', 'invert', 'hpon', 'hpslope', 'hpf'] : s.kind === 'auxin' ? ['trim', 'invert'] : []).map((x) => `${s.key}/preamp/${x}`)
const sendAddrs = (s: Strip) => (isInput(s) ? span(16).flatMap((b) => [A.send(s, b, 'on'), A.send(s, b, 'level'), ...(b % 2 ? [A.send(s, b, 'pan'), A.send(s, b, 'type')] : [])]) : [])

/** 화면에 처음 필요한 값 */
export const basics = (s: Strip): string[] => [
  A.name(s), A.color(s), A.fader(s), A.on(s), A.solo(s), ...(hasPan(s) ? [A.pan(s)] : []),
  ...(s.kind === 'ch' ? [`${s.key}/config/source`, `${s.key}/mix/st`, `${s.key}/preamp/hpon`] : []),
  ...(isInput(s) || s.kind === 'bus' ? [`${s.key}/grp/dca`, `${s.key}/grp/mute`] : []),
]
export const BLOCKS = ['1-8', '9-16', '17-24', '25-32']
export const globals = (): string[] => [
  ...span(16).map((n) => A.link(n * 2)), ...span(8).map((n) => A.busLink(n * 2)), ...span(6).map((n) => `/config/mute/${n}`), ...span(32).map((n) => A.haIndex(n)),
  '/config/routing/routswitch', '/config/routing/IN/AUX', '/config/routing/PLAY/AUX', ...BLOCKS.flatMap((b) => [`/config/routing/IN/${b}`, `/config/routing/PLAY/${b}`, `/config/routing/CARD/${b}`]),
]
/** 채널 하나를 자세히 볼 때 */
export const details = (s: Strip): string[] => [...preAddrs(s), ...gateAddrs(s), ...dynAddrs(s), ...eqAddrs(s), ...sendAddrs(s), ...(s.kind === 'ch' ? [`${s.key}/delay/on`, `${s.key}/delay/time`] : [])]
/** Snapshot에 담는 전체 값. Effect·Routing(P16 출력은 빼고)·화면 설정은 넣지 않는다. */
export const everything = (ha: number[]): string[] => [
  ...STRIPS.flatMap((s) => [...basics(s).filter((a) => !a.startsWith('/-stat') && !a.endsWith('/config/source')), ...details(s)]),
  ...globals().filter((a) => !a.startsWith('/-ha') && !a.startsWith('/config/routing')), ...[...new Set(ha)].flatMap((h) => [A.gain(h), A.phantom(h)]),
  ...span(16).flatMap((n) => [A.p16(n, 'src'), A.p16(n, 'pos')]),
]

// ---------- 입력 Routing ----------
export interface Jack { bank: 'local' | 'A' | 'B'; port: number }
/** /config/routing/IN 블록 값과 userrout 값으로 32개 입력 자리에 어떤 단자가 들어오는지 계산한다. 모르는 것은 null */
export function inputJacks(blocks: (number | undefined)[], user: (number | undefined)[]): (Jack | null)[] {
  return span(32, 0).map((slot) => {
    const b = blocks[slot >> 3]
    const at = slot % 8
    if (b == null || b < 0) return null
    if (b < 4) return { bank: 'local', port: b * 8 + at + 1 }
    if (b < 10) return { bank: 'A', port: (b - 4) * 8 + at + 1 }
    if (b < 16) return { bank: 'B', port: (b - 10) * 8 + at + 1 }
    if (b >= 20 && b < 24) {
      const u = user[(b - 20) * 8 + at] ?? 0
      return u >= 1 && u <= 32 ? { bank: 'local', port: u } : u >= 33 && u <= 80 ? { bank: 'A', port: u - 32 } : u >= 81 && u <= 128 ? { bank: 'B', port: u - 80 } : null
    }
    return null
  })
}

// ---------- EQ 곡선 ----------
export interface Band { type: number; f: number; g: number; q: number }
/** Digital 필터 근사로 그린 응답(dB). 콘솔 내부 필터와 조금 다를 수 있다. */
export function bandDb(b: Band, hz: number): number {
  const fs = 96000
  const w0 = (2 * Math.PI * b.f) / fs, A1 = 10 ** (b.g / 40), cos = Math.cos(w0), al = Math.sin(w0) / (2 * (b.type === 0 || b.type === 5 ? Math.SQRT1_2 : Math.max(0.3, b.q)))
  const sq = 2 * Math.sqrt(A1) * al
  let c: number[]
  if (b.type === 0) c = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + al, -2 * cos, 1 - al]
  else if (b.type === 5) c = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + al, -2 * cos, 1 - al]
  else if (b.type === 1) c = [A1 * (A1 + 1 - (A1 - 1) * cos + sq), 2 * A1 * (A1 - 1 - (A1 + 1) * cos), A1 * (A1 + 1 - (A1 - 1) * cos - sq), A1 + 1 + (A1 - 1) * cos + sq, -2 * (A1 - 1 + (A1 + 1) * cos), A1 + 1 + (A1 - 1) * cos - sq]
  else if (b.type === 4) c = [A1 * (A1 + 1 + (A1 - 1) * cos + sq), -2 * A1 * (A1 - 1 + (A1 + 1) * cos), A1 * (A1 + 1 + (A1 - 1) * cos - sq), A1 + 1 - (A1 - 1) * cos + sq, 2 * (A1 - 1 - (A1 + 1) * cos), A1 + 1 - (A1 - 1) * cos - sq]
  else c = [1 + al * A1, -2 * cos, 1 - al * A1, 1 + al / A1, -2 * cos, 1 - al / A1]
  const w = (2 * Math.PI * hz) / fs
  const mag = (x: number, y: number, z: number) => { const re = x + y * Math.cos(w) + z * Math.cos(2 * w), im = -(y * Math.sin(w) + z * Math.sin(2 * w)); return re * re + im * im }
  return 10 * Math.log10(Math.max(1e-12, mag(c[0], c[1], c[2]) / mag(c[3], c[4], c[5])))
}

// ---------- RTA ----------
export const RTA_HZ = span(100, 0).map((k) => 20 * 1000 ** (k / 99))
/** 주변보다 튀어나온 채 버티는 대역을 Feedback 후보로 고른다. 최종 판단은 귀로 한다. */
export class RtaHowl {
  private since = new Map<number, number>()
  push(db: ArrayLike<number>, t: number): { hz: number; level: number; over: number; secs: number }[] {
    const out: { hz: number; level: number; over: number; secs: number }[] = []
    for (let k = 2; k < db.length - 2; k++) {
      const near: number[] = []
      for (let j = Math.max(0, k - 9); j <= Math.min(db.length - 1, k + 9); j++) if (Math.abs(j - k) > 2) near.push(db[j])
      near.sort((a, b) => a - b)
      const over = db[k] - near[near.length >> 1]
      const top = db[k] >= db[k - 1] && db[k] > db[k + 1]
      if (!top || db[k] < -55 || over < 15) { if (!top && (this.since.has(k - 1) || this.since.has(k + 1))) this.since.delete(k); else if (over < 12) this.since.delete(k); continue }
      const from = this.since.get(k) ?? this.since.get(k - 1) ?? this.since.get(k + 1) ?? t
      this.since.delete(k - 1); this.since.delete(k + 1); this.since.set(k, from)
      if (t - from >= 0.6) out.push({ hz: RTA_HZ[k], level: db[k], over, secs: t - from })
    }
    return out.sort((a, b) => b.over - a.over).slice(0, 5)
  }
}
