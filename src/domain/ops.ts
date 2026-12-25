import { DEFAULT_GEAR, itemType, phantomFor, type ItemType } from './catalog'
import {
  SCHEMA_VERSION,
  type Baseline, type Channel, type Gear, type Group, type Library, type OutKind, type Output, type OutUse, type PortRef, type Project, type Side, type Stagebox, type StageItem,
} from './types'

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : Math.random().toString(36).slice(2, 12) + Date.now().toString(36)

export const today = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function newProject(name: string): Project {
  const now = Date.now()
  return {
    schema: SCHEMA_VERSION, id: uid(), name, venue: '', date: today(), memo: '', template: false, createdAt: now, updatedAt: now,
    stage: { width: 10, height: 6, unit: 'm', shape: 'rect', grid: 0.5 },
    items: [], channels: [], outputs: [], boxes: [], consoleId: null, mix: {}, pm: { system: null, size: 16, slots: [], tap: 7, via: 'net' }, songs: [], startAt: '', endAt: '', checks: {}, packed: {}, base: null, shareId: null,
  }
}

export function newLibrary(): Library {
  return { schema: SCHEMA_VERSION, updatedAt: 0, gear: DEFAULT_GEAR.map((g, i) => ({ ...g, id: `base-${i}` })), consoleEdits: {}, consoles: [] }
}

const LOCAL: PortRef = { box: 'local', port: null }
export function makeChannel(p: Partial<Channel> = {}): Channel {
  return {
    id: uid(), name: '', group: 'etc', itemId: null, mic: '', connector: 'XLR', phantom: 'check', pair: null, side: null,
    src: { ...LOCAL }, dcas: [], main: true, stand: '', notes: '', ...p,
  }
}
export function makeOutput(p: Partial<Output> = {}): Output {
  return { id: uid(), kind: 'mix', use: 'wedge', name: '', bus: null, pair: null, side: null, dest: { ...LOCAL }, itemId: null, notes: '', ...p }
}

// ---------- 이름 ----------
export const chName = (c: { name: string; side: Side | null }): string => (c.name || '이름 없음') + (c.side ? ` ${c.side}` : '')
export const pad = (n: number): string => String(n).padStart(2, '0')
export function portLabel(p: Pick<Project, 'boxes'>, r: PortRef): string {
  if (r.port == null) return '미배정'
  const name = r.box === 'local' ? 'Local' : p.boxes.find((b) => b.id === r.box)?.name ?? '?'
  return `${name} ${pad(r.port)}`
}
function uniqueName(base: string, used: Set<string>): string {
  if (!used.has(base)) return base
  for (let i = 2; ; i++) if (!used.has(`${base} ${i}`)) return `${base} ${i}`
}

// ---------- 무대 장비 ----------
export function makeItem(type: ItemType, x: number, y: number, label?: string): StageItem {
  return { id: uid(), type: type.key, label: label ?? type.name, person: '', x, y, w: type.w, h: type.h, rot: 0, locked: false }
}

/** 장비를 놓는다. Stagebox는 Patch에 쓸 박스도 같이 만든다. */
export function addItem(p: Project, key: string, x: number, y: number): { project: Project; item: StageItem } {
  const t = itemType(key)
  const label = t.box ? uniqueName('SB1', new Set(p.boxes.map((b) => b.name))).replace(/^SB1 (\d+)$/, 'SB$1') : uniqueName(t.name, new Set(p.items.map((i) => i.label)))
  const item = makeItem(t, x, y, label)
  const boxes = t.box ? [...p.boxes, { id: uid(), name: label, model: '', ins: 16, outs: 8, protocol: '미정' as const, itemId: item.id }] : p.boxes
  const pm = t.pm && !p.pm.system ? { ...p.pm, system: t.pm } : p.pm
  return { project: { ...p, pm, items: t.under ? [item, ...p.items] : [...p.items, item], boxes }, item }
}

/** 장비 삭제. withLinked면 연결된 채널·출력도 지우고, 아니면 연결만 끊는다. */
export function removeItems(p: Project, ids: string[], withLinked: boolean): Project {
  const gone = new Set(ids)
  let q: Project = { ...p, items: p.items.filter((i) => !gone.has(i.id)) }
  if (withLinked) {
    q = removeChannels(q, q.channels.filter((c) => c.itemId && gone.has(c.itemId)).map((c) => c.id))
    q = removeOutputs(q, q.outputs.filter((o) => o.itemId && gone.has(o.itemId)).map((o) => o.id))
    for (const b of q.boxes.filter((b) => b.itemId && gone.has(b.itemId))) q = removeBox(q, b.id)
  }
  const cut = <T extends { itemId: string | null }>(l: T[]) => l.map((x) => (x.itemId && gone.has(x.itemId) ? { ...x, itemId: null } : x))
  return { ...q, channels: cut(q.channels), outputs: cut(q.outputs), boxes: cut(q.boxes) }
}
export const linkedCount = (p: Project, ids: string[]) => {
  const s = new Set(ids)
  const has = (x: { itemId: string | null }) => !!x.itemId && s.has(x.itemId)
  return { channels: p.channels.filter(has).length, outputs: p.outputs.filter(has).length, boxes: p.boxes.filter(has).length }
}

// ---------- 배치도 → 채널·출력 후보 ----------
export interface Draft {
  key: string
  itemId: string
  itemLabel: string
  target: 'in' | 'out'
  use: boolean
  name: string
  mic: string
  group: Group
  stereo: boolean
  stand: string
  kind: OutKind
  outUse: OutUse
  connector: Channel['connector']
}

/** 아직 채널·출력이 없는 장비에서 후보를 만든다. 사용자가 확인해야 실제로 들어간다. */
export function draftsFrom(p: Project, itemIds?: string[]): Draft[] {
  const only = itemIds && new Set(itemIds)
  const out: Draft[] = []
  // 기타 앰프가 있으면 그 수만큼은 앰프 마이크로 받는다고 보고 DI 채널을 따로 권하지 않는다. 직접 고르면 만들 수 있다.
  let amps = only ? 0 : p.items.filter((i) => i.type === 'gamp').length
  for (const it of p.items) {
    if (only && !only.has(it.id)) continue
    if (it.type === 'egtr' && amps-- > 0) continue
    const t = itemType(it.type)
    const base = { itemId: it.id, itemLabel: it.label, use: true, stand: '', kind: 'mix' as OutKind, outUse: 'etc' as OutUse, connector: 'XLR' as const }
    if (t.ch && !p.channels.some((c) => c.itemId === it.id))
      t.ch.forEach((s, i) =>
        out.push({
          ...base, key: `${it.id}-i${i}`, target: 'in', mic: s.mic, group: s.group, stereo: !!s.stereo, stand: s.stand ?? '', connector: s.connector ?? 'XLR',
          name: t.ch!.length === 1 ? it.label : it.label === t.name ? s.name : `${it.label} ${s.name}`,
        }),
      )
    if (t.out && !p.outputs.some((o) => o.itemId === it.id))
      t.out.forEach((s, i) =>
        out.push({ ...base, key: `${it.id}-o${i}`, target: 'out', name: it.person ? `${it.label} (${it.person})` : it.label, mic: '', group: 'etc', stereo: !!s.stereo, kind: s.kind, outUse: s.use }),
      )
  }
  return out
}

export function applyDrafts(p: Project, drafts: Draft[], gear: Gear[]): Project {
  const channels = [...p.channels]
  const outputs = [...p.outputs]
  const kindOf = (mic: string) => gear.find((g) => g.name === mic)?.kind
  for (const d of drafts) {
    if (!d.use) continue
    const pair = d.stereo ? uid() : null
    const sides: (Side | null)[] = d.stereo ? ['L', 'R'] : [null]
    for (const side of sides) {
      if (d.target === 'in')
        channels.push(makeChannel({ name: d.name, group: d.group, itemId: d.itemId, mic: d.mic, connector: d.connector, phantom: phantomFor(kindOf(d.mic)), stand: d.stand, pair, side }))
      else outputs.push(makeOutput({ name: d.name, kind: d.kind, use: d.outUse, itemId: d.itemId, pair, side }))
    }
  }
  return numberBuses({ ...p, channels, outputs })
}

/** 번호 없는 Mix·Matrix 출력에 비어 있는 가장 작은 Bus 번호를 준다. */
export function numberBuses(p: Project): Project {
  const outputs = p.outputs.map((o) => ({ ...o }))
  for (const kind of ['mix', 'matrix'] as const) {
    const used = new Set(outputs.filter((o) => o.kind === kind && o.bus != null).map((o) => o.bus))
    let n = 1
    for (const o of outputs) {
      if (o.kind !== kind || o.bus != null) continue
      while (used.has(n)) n++
      o.bus = n
      used.add(n)
    }
  }
  for (const o of outputs) if (o.kind === 'main' || o.kind === 'sub') o.bus = null
  return { ...p, outputs }
}

// ---------- 채널 ----------
export const mates = <T extends { id: string; pair: string | null }>(list: T[], id: string): T[] => {
  const me = list.find((x) => x.id === id)
  if (!me) return []
  return me.pair ? list.filter((x) => x.pair === me.pair) : [me]
}
/** Stereo 짝끼리 항상 같아야 하는 값 */
const SHARED: (keyof Channel)[] = ['name', 'group', 'mic', 'phantom', 'dcas', 'main', 'itemId', 'connector', 'stand']
export function patchChannel(p: Project, id: string, patch: Partial<Channel>): Project {
  const me = p.channels.find((c) => c.id === id)
  if (!me) return p
  const shared = Object.fromEntries(Object.entries(patch).filter(([k]) => SHARED.includes(k as keyof Channel)))
  return {
    ...p,
    channels: p.channels.map((c) => (c.id === id ? { ...c, ...patch } : me.pair && c.pair === me.pair ? { ...c, ...shared } : c)),
  }
}
export function patchOutput(p: Project, id: string, patch: Partial<Output>): Project {
  const me = p.outputs.find((o) => o.id === id)
  if (!me) return p
  const { dest, bus, side, ...shared } = patch
  void dest, void bus, void side
  return { ...p, outputs: p.outputs.map((o) => (o.id === id ? { ...o, ...patch } : me.pair && o.pair === me.pair ? { ...o, ...shared } : o)) }
}

const prune = (p: Project, ids: Set<string>): Project => ({
  ...p,
  mix: Object.fromEntries(Object.entries(p.mix).filter(([k]) => !ids.has(k)).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([c]) => !ids.has(c)))])),
  checks: Object.fromEntries(Object.entries(p.checks).filter(([k]) => !ids.has(k))),
  pm: p.pm.slots.some((k) => k && ids.has(k.slice(3))) ? { ...p.pm, slots: p.pm.slots.map((k) => (k && ids.has(k.slice(3)) ? null : k)) } : p.pm,
  songs: p.songs.map((s) => (s.off.some((x) => ids.has(x)) ? { ...s, off: s.off.filter((x) => !ids.has(x)) } : s)),
})
/** 한쪽만 남은 Stereo는 Mono로 되돌린다. */
const mendPairs = <T extends { pair: string | null; side: Side | null }>(l: T[]): T[] =>
  l.map((x) => (x.pair && l.filter((y) => y.pair === x.pair).length < 2 ? { ...x, pair: null, side: null } : x))

export function removeChannels(p: Project, ids: string[]): Project {
  const s = new Set(ids)
  return prune({ ...p, channels: mendPairs(p.channels.filter((c) => !s.has(c.id))) }, s)
}
export function removeOutputs(p: Project, ids: string[]): Project {
  const s = new Set(ids)
  return prune({ ...p, outputs: mendPairs(p.outputs.filter((o) => !s.has(o.id))) }, s)
}
export function moveChannel(p: Project, id: string, dir: -1 | 1): Project {
  return { ...p, channels: moveBlock(p.channels, id, dir) }
}
export function moveOutput(p: Project, id: string, dir: -1 | 1): Project {
  return { ...p, outputs: moveBlock(p.outputs, id, dir) }
}
/** 붙어 있는 Stereo 짝은 한 덩어리로 옮긴다. */
function moveBlock<T extends { id: string; pair: string | null }>(list: T[], id: string, dir: -1 | 1): T[] {
  const blocks: T[][] = []
  for (const x of list) {
    const last = blocks.at(-1)
    if (last && x.pair && last[0].pair === x.pair) last.push(x)
    else blocks.push([x])
  }
  const i = blocks.findIndex((b) => b.some((x) => x.id === id))
  const j = i + dir
  if (i < 0 || j < 0 || j >= blocks.length) return list
  ;[blocks[i], blocks[j]] = [blocks[j], blocks[i]]
  return blocks.flat()
}
export function duplicateChannel(p: Project, id: string): Project {
  const group = mates(p.channels, id)
  if (!group.length) return p
  const pair = group.length > 1 ? uid() : null
  const copies = group.map((c) => ({ ...c, id: uid(), pair, name: `${c.name} 사본`, itemId: null, src: { ...c.src, port: null } }))
  const at = p.channels.findIndex((c) => c.id === group.at(-1)!.id) + 1
  return { ...p, channels: [...p.channels.slice(0, at), ...copies, ...p.channels.slice(at)] }
}
/** Mono → Stereo: 바로 아래에 R을 만든다. Stereo → Mono: 둘을 독립 채널로 푼다. */
export function toggleStereo(p: Project, id: string): Project {
  const me = p.channels.find((c) => c.id === id)
  if (!me) return p
  if (me.pair) return { ...p, channels: p.channels.map((c) => (c.pair === me.pair ? { ...c, name: chName(c), pair: null, side: null } : c)) }
  const pair = uid()
  const at = p.channels.indexOf(me)
  const right: Channel = { ...me, id: uid(), pair, side: 'R', src: { ...me.src, port: null } }
  return { ...p, channels: [...p.channels.slice(0, at), { ...me, pair, side: 'L' }, right, ...p.channels.slice(at + 1)] }
}
export function toggleOutStereo(p: Project, id: string): Project {
  const me = p.outputs.find((o) => o.id === id)
  if (!me) return p
  if (me.pair) return { ...p, outputs: p.outputs.map((o) => (o.pair === me.pair ? { ...o, name: chName(o), pair: null, side: null } : o)) }
  const pair = uid()
  const at = p.outputs.indexOf(me)
  const right: Output = { ...me, id: uid(), pair, side: 'R', bus: null, dest: { ...me.dest, port: null } }
  return numberBuses({ ...p, outputs: [...p.outputs.slice(0, at), { ...me, pair, side: 'L' }, right, ...p.outputs.slice(at + 1)] })
}

// ---------- Stagebox·포트 ----------
export function removeBox(p: Project, id: string): Project {
  const cut = (r: PortRef): PortRef => (r.box === id ? { box: 'local', port: null } : r)
  return {
    ...p, boxes: p.boxes.filter((b) => b.id !== id),
    channels: p.channels.map((c) => (c.src.box === id ? { ...c, src: cut(c.src) } : c)),
    outputs: p.outputs.map((o) => (o.dest.box === id ? { ...o, dest: cut(o.dest) } : o)),
  }
}
/** 비어 있는 채널을 순서대로 빈 포트에 배정한다. 이미 배정된 것은 건드리지 않는다. */
export function autoPatchIn(p: Project, box: string, max: number): Project {
  const used = new Set(p.channels.filter((c) => c.src.box === box && c.src.port != null).map((c) => c.src.port))
  let n = 1
  return {
    ...p,
    channels: p.channels.map((c) => {
      if (c.src.port != null) return c
      while (used.has(n)) n++
      if (n > max) return c
      used.add(n)
      return { ...c, src: { box, port: n } }
    }),
  }
}
export function autoPatchOut(p: Project, box: string, max: number): Project {
  const used = new Set(p.outputs.filter((o) => o.dest.box === box && o.dest.port != null).map((o) => o.dest.port))
  let n = 1
  return {
    ...p,
    outputs: p.outputs.map((o) => {
      if (o.dest.port != null || p.pm.slots.includes(`ou:${o.id}`)) return o // Personal Mixer로만 가는 Bus는 단자가 필요 없다
      while (used.has(n)) n++
      if (n > max) return o
      used.add(n)
      return { ...o, dest: { box, port: n } }
    }),
  }
}
export const makeBox = (p: Project): Stagebox => ({
  id: uid(), name: `SB${[1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !p.boxes.some((b) => b.name === `SB${n}`)) ?? p.boxes.length + 1}`,
  model: '', ins: 16, outs: 8, protocol: '미정', itemId: null,
})

// ---------- 복제 ----------
export function baselineOf(p: Project): Baseline {
  return { name: p.name, date: p.date, channels: p.channels, outputs: p.outputs, items: p.items, boxes: p.boxes }
}
/** 채널 ID를 유지해서 원본과 비교할 수 있게 한다. 당일 체크 기록은 비운다. */
export function duplicateProject(p: Project, name: string): Project {
  const now = Date.now()
  return { ...structuredClone(p), id: uid(), name, date: today(), createdAt: now, updatedAt: now, template: false, checks: {}, packed: {}, base: baselineOf(p), shareId: null }
}

// ---------- 불러오기 검사 ----------
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const str = (x: unknown, max = 2000): string => (typeof x === 'string' ? x.slice(0, max) : typeof x === 'number' ? String(x) : '')
const num = (x: unknown, d: number, lo = -1e4, hi = 1e4): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d)
const pick = <T extends string>(x: unknown, all: readonly T[], d: T): T => (all.includes(x as T) ? (x as T) : d)
const list = (x: unknown, max = 500): Record<string, unknown>[] => (Array.isArray(x) ? x.filter(isObj).slice(0, max) : [])
const sid = (x: unknown): string | null => (typeof x === 'string' && x ? x.slice(0, 40) : null)
const port = (x: unknown): PortRef => (isObj(x) ? { box: sid(x.box) ?? 'local', port: typeof x.port === 'number' ? Math.round(num(x.port, 1, 1, 999)) : null } : { ...LOCAL })

const pmOf = (x: unknown): Project['pm'] => {
  const o = isObj(x) ? x : {}
  const size = Math.round(num(o.size, 16, 1, 64))
  return {
    system: (['p16', 'aviom', 'me', 'm48', 'etc'] as const).find((k) => k === o.system) ?? null, size, tap: Math.round(num(o.tap, 7, 0, 8)), via: o.via === 'analog' ? 'analog' : 'net',
    slots: Array.isArray(o.slots) ? o.slots.slice(0, size).map((k) => (typeof k === 'string' && /^(ch|ou):.{1,40}$/.test(k) ? k : null)) : [],
  }
}
const hm = (x: unknown): string => (typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : '')
/** 외부 파일·서버에서 온 데이터를 현재 스키마로 맞춘다. 형식이 아니면 null. */
export function parseProject(raw: unknown): Project | null {
  if (!isObj(raw) || typeof raw.name !== 'string' || !Array.isArray(raw.channels) || !Array.isArray(raw.items)) return null
  if (typeof raw.schema === 'number' && raw.schema > SCHEMA_VERSION) return null
  const d = newProject(str(raw.name, 120) || '이름 없음')
  const st = isObj(raw.stage) ? raw.stage : {}
  const items = list(raw.items).map((i): StageItem => ({
    id: sid(i.id) ?? uid(), type: str(i.type, 30), label: str(i.label, 120), person: str(i.person, 120), x: num(i.x, 1), y: num(i.y, 1),
    w: num(i.w, 0.5, 0.05, 100), h: num(i.h, 0.5, 0.05, 100), rot: num(i.rot, 0), locked: i.locked === true,
  }))
  const side = (x: unknown): Side | null => (x === 'L' || x === 'R' ? x : null)
  const channels = mendPairs(list(raw.channels).map((c) => makeChannel({
    id: sid(c.id) ?? uid(), name: str(c.name, 120), group: pick(c.group, ['drum', 'bass', 'guitar', 'keys', 'vocal', 'speech', 'track', 'etc'], 'etc'),
    itemId: sid(c.itemId), mic: str(c.mic, 120), connector: pick(c.connector, ['XLR', 'TRS', 'RCA', 'AES/EBU', 'USB', '네트워크'], 'XLR'),
    phantom: pick(c.phantom, ['on', 'off', 'check'], 'check'), pair: sid(c.pair), side: side(c.side), src: port(c.src),
    dcas: Array.isArray(c.dcas) ? c.dcas.filter((n): n is number => typeof n === 'number').slice(0, 32) : [], main: c.main !== false, stand: str(c.stand, 120), notes: str(c.notes),
  })))
  const outputs = mendPairs(list(raw.outputs).map((o) => makeOutput({
    id: sid(o.id) ?? uid(), kind: pick(o.kind, ['main', 'sub', 'mix', 'matrix'], 'mix'), use: pick(o.use, ['pa', 'wedge', 'side', 'iem', 'fill', 'delay', 'record', 'stream', 'etc'], 'etc'),
    name: str(o.name, 120), bus: typeof o.bus === 'number' ? Math.round(num(o.bus, 1, 1, 999)) : null, pair: sid(o.pair), side: side(o.side), dest: port(o.dest), itemId: sid(o.itemId), notes: str(o.notes),
  })))
  const boxes = list(raw.boxes, 50).map((b): Stagebox => ({
    id: sid(b.id) ?? uid(), name: str(b.name, 60), model: str(b.model, 120), ins: Math.round(num(b.ins, 16, 0, 256)), outs: Math.round(num(b.outs, 8, 0, 256)),
    protocol: pick(b.protocol, ['미정', 'Analog Multi', 'AES50', 'Dante', 'SLink', 'MADI', 'AVB'], '미정'), itemId: sid(b.itemId),
  }))
  const mix: Project['mix'] = {}
  if (isObj(raw.mix)) for (const [k, v] of Object.entries(raw.mix)) if (isObj(v)) mix[k] = Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] >= 1 && e[1] <= 3))
  const checks: Project['checks'] = {}
  if (isObj(raw.checks)) for (const [k, v] of Object.entries(raw.checks)) if (isObj(v) && (v.state === 'ok' || v.state === 'bad')) checks[k] = { state: v.state, note: str(v.note), at: num(v.at, 0, 0, 1e15) }
  const base = isObj(raw.base) ? parseProject({ ...raw.base, base: null }) : null
  return {
    ...d, id: sid(raw.id) ?? uid(), venue: str(raw.venue, 200), date: str(raw.date, 20), memo: str(raw.memo, 20000), template: raw.template === true,
    createdAt: num(raw.createdAt, d.createdAt, 0, 1e15), updatedAt: num(raw.updatedAt, d.updatedAt, 0, 1e15),
    stage: { width: num(st.width, 10, 1, 200), height: num(st.height, 6, 1, 200), unit: st.unit === 'ft' ? 'ft' : 'm', shape: pick(st.shape, ['rect', 'curve', 'thrust'], 'rect'), grid: num(st.grid, 0.5, 0.05, 10) },
    items, channels, outputs, boxes, consoleId: sid(raw.consoleId), mix, checks,
    pm: pmOf(raw.pm), startAt: hm(raw.startAt), endAt: hm(raw.endAt),
    songs: list(raw.songs, 200).map((s) => ({ id: sid(s.id) ?? uid(), kind: pick(s.kind, ['song', 'talk', 'break', 'change'], 'song'), sec: typeof s.sec === 'number' ? Math.round(num(s.sec, 0, 0, 86400)) : null, title: str(s.title, 200), key: str(s.key, 20), bpm: typeof s.bpm === 'number' ? num(s.bpm, 100, 20, 400) : null, lead: str(s.lead, 120), notes: str(s.notes), off: Array.isArray(s.off) ? s.off.filter((x): x is string => typeof x === 'string') : [] })),
    packed: isObj(raw.packed) ? Object.fromEntries(Object.entries(raw.packed).map(([k, v]) => [k, v === true])) : {},
    base: base && baselineOf(base), shareId: sid(raw.shareId),
  }
}
export function parseLibrary(raw: unknown): Library {
  const d = newLibrary()
  if (!isObj(raw)) return d
  const edits: Library['consoleEdits'] = {}
  if (isObj(raw.consoleEdits)) for (const [m, f] of Object.entries(raw.consoleEdits)) if (isObj(f)) for (const [k, e] of Object.entries(f)) if (isObj(e))
    (edits[m] ??= {})[k] = { v: str(e.v, 200), at: num(e.at, 0, 0, 1e15), history: list(e.history, 50).map((h) => ({ v: str(h.v, 200), at: num(h.at, 0, 0, 1e15) })) }
  return {
    schema: SCHEMA_VERSION, updatedAt: num(raw.updatedAt, 0, 0, 1e15),
    gear: Array.isArray(raw.gear) ? list(raw.gear, 2000).map((g): Gear => ({
      id: sid(g.id) ?? uid(), name: str(g.name, 120), kind: pick(g.kind, ['dynamic', 'condenser', 'ribbon', 'wireless', 'di-active', 'di-passive', 'speaker', 'iem', 'pmix', 'stand', 'cable', 'etc'], 'etc'),
      qty: typeof g.qty === 'number' ? Math.round(num(g.qty, 0, 0, 9999)) : null, out: Math.round(num(g.out, 0, 0, 9999)), place: str(g.place, 200), note: str(g.note),
    })) : d.gear,
    consoleEdits: edits, consoles: list(raw.consoles, 100).map((x) => ({ id: sid(x.id) ?? uid(), maker: str(x.maker, 80), model: str(x.model, 80) })),
  }
}
