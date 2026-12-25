import { chName, makeChannel, pad, uid } from '../domain/ops'
import { cueName } from '../domain/run'
import type { Channel, Project } from '../domain/types'
import { asciiName } from './ascii'
import { x32 } from './client'
import { A, BLOCKS, BUSES, CHS, COLORS, colorGroup, dbFader, dec, enc, GROUP_COLOR, inputJacks, MAIN, R, two, type Jack, type Val } from './params'

/** 프로젝트의 Stagebox가 콘솔 어디에 꽂혀 있는지 */
export type BoxMap = Record<string, { bank: 'local' | 'A' | 'B'; first: number }>
export type Part = '이름' | '색' | '입력 소스' | '48V' | 'Stereo' | 'DCA' | 'Main 보내기' | 'Bus 이름' | 'Monitor Mix'
export const PARTS: Part[] = ['이름', '색', '입력 소스', '48V', 'Stereo', 'DCA', 'Main 보내기', 'Bus 이름', 'Monitor Mix']
export interface Row { part: Part; where: string; addr: string; from: string; to: string; v: Val; ch?: number }
export const ROUTE = '/config/routing/routswitch'
export const MIX_DB = [null, -20, -10, 0]

export const consoleJacks = (): (Jack | null)[] =>
  inputJacks(BLOCKS.map((b) => x32.vals.get(`/config/routing/IN/${b}`) as number | undefined), CHS.map((c) => x32.vals.get(`/config/userrout/in/${two(c.n)}`) as number | undefined))
const jackOf = (c: Channel, map: BoxMap): Jack | null => {
  if (c.src.port == null) return null
  if (c.src.box === 'local') return { bank: 'local', port: c.src.port }
  const m = map[c.src.box]
  return m ? { bank: m.bank, port: m.first + c.src.port - 1 } : null
}
const jackName = (j: Jack | null | undefined) => (j ? `${j.bank === 'local' ? 'Local' : `AES50-${j.bank}`} ${j.port}` : '알 수 없음')
export const sourceName = (v: number, jacks = consoleJacks()) => (v === 0 ? '끔' : v <= 32 ? jackName(jacks[v - 1]) : v <= 40 ? `AUX ${v - 32}` : `내부 ${v}`)
/** 채널에 물린 Preamp 번호. SuperRack을 거치는 중에는 콘솔이 모른다고 답하므로 원래 입력 단자로 계산한다. */
export const headamp = (ch: number): number | null => {
  const h = x32.num(A.haIndex(ch), -1)
  if (h >= 0) return h
  if (!x32.num(ROUTE)) return null
  const j = consoleJacks()[x32.num(`${CHS[ch - 1].key}/config/source`) - 1]
  return j?.bank === 'local' ? j.port - 1 : j?.bank === 'A' ? j.port + 31 : null
}

/** 콘솔 값과 다른 것만 뽑는다. Fader·EQ·Gain은 건드리지 않는다. */
export function pushPlan(p: Project, map: BoxMap): { rows: Row[]; notes: string[] } {
  const rows: Row[] = [], notes: string[] = []
  const jacks = consoleJacks()
  const add = (part: Part, where: string, addr: string, v: Val, text: (v: Val) => string, ch?: number) => {
    const cur = x32.vals.get(addr)
    if (cur === undefined || cur === v) return
    rows.push({ part, where, addr, from: text(cur), to: text(v), v, ch })
  }
  const onoff = (v: Val) => (v ? '켬' : '끔')
  if (p.channels.length > 32) notes.push(`X32 입력은 32채널이라 ${p.channels.length - 32}개는 보내지 않습니다.`)
  p.channels.slice(0, 32).forEach((c, k) => {
    const st = CHS[k], where = `CH ${st.short}`
    add('이름', where, A.name(st), asciiName(chName(c)), (v) => String(v) || '(없음)')
    add('색', where, A.color(st), GROUP_COLOR[c.group], (v) => COLORS[Number(v) % 8] + (Number(v) > 7 ? ' 반전' : ''))
    let src = x32.num(`${st.key}/config/source`)
    const want = jackOf(c, map)
    let moved = false
    if (want) {
      const slot = jacks.findIndex((j) => j && j.bank === want.bank && j.port === want.port)
      if (slot < 0) notes.push(`${where} ${chName(c)}: ${jackName(want)} 단자가 콘솔 입력 Routing에 없습니다. 콘솔의 ROUTING 화면에서 먼저 넣어 주세요.`)
      else { moved = slot + 1 !== src; src = slot + 1; add('입력 소스', where, `${st.key}/config/source`, slot + 1, (v) => sourceName(Number(v), jacks)) }
    }
    if (c.phantom !== 'check') {
      const h = headamp(st.n), v = c.phantom === 'on' ? 1 : 0
      const cur = h == null ? undefined : x32.vals.get(A.phantom(h))
      if (moved || (cur !== undefined && cur !== v)) rows.push({ part: '48V', where, addr: `48v:${st.n}`, from: moved || cur === undefined ? '소스를 바꾼 뒤 확인' : onoff(cur), to: onoff(v), v, ch: st.n })
    }
    add('DCA', where, `${st.key}/grp/dca`, c.dcas.filter((d) => d <= 8).reduce((m, d) => m | (1 << (d - 1)), 0), (v) => [1, 2, 3, 4, 5, 6, 7, 8].filter((d) => Number(v) & (1 << (d - 1))).join(', ') || '없음')
    add('Main 보내기', where, `${st.key}/mix/st`, c.main ? 1 : 0, onoff)
    if (c.side === 'L') {
      const r = p.channels[k + 1]
      if (k % 2 === 0 && r?.pair === c.pair) add('Stereo', `CH ${st.short}-${two(st.n + 1)}`, A.link(st.n), 1, (v) => (v ? '묶음' : '따로'))
      else notes.push(`${chName(c)}: X32는 홀수 번호에서 시작하는 두 채널만 Stereo로 묶을 수 있습니다.`)
    } else if (!c.side && k % 2 === 0 && p.channels[k + 1] && !p.channels[k + 1].side) add('Stereo', `CH ${st.short}-${two(st.n + 1)}`, A.link(st.n), 0, (v) => (v ? '묶음' : '따로'))
  })
  for (const o of p.outputs) {
    if (o.kind !== 'mix' || !o.bus || o.bus > 16) continue
    const b = BUSES[o.bus - 1]
    add('Bus 이름', b.label, A.name(b), asciiName(chName(o)), (v) => String(v) || '(없음)')
    if (o.side === 'L' && o.bus % 2 === 1 && p.outputs.some((x) => x.pair === o.pair && x.side === 'R' && x.bus === o.bus! + 1)) add('Stereo', `Bus ${o.bus}-${o.bus + 1}`, A.busLink(o.bus), 1, (v) => (v ? '묶음' : '따로'))
    const mix = p.mix[p.outputs.find((x) => o.pair && x.pair === o.pair && x.side === 'L')?.id ?? o.id] ?? {}
    p.channels.slice(0, 32).forEach((c, k) => {
      const lead = c.pair ? p.channels.find((x) => x.pair === c.pair && x.side === 'L')?.id ?? c.id : c.id
      const d = MIX_DB[mix[lead] ?? 0]
      if (d != null) add('Monitor Mix', `CH ${two(k + 1)} → ${b.label}`, A.send(CHS[k], o.bus!, 'level'), Math.round(dbFader(d) * 1000) / 1000, (v) => (Number(v) ? `${Math.round((Number(v) >= 0.5 ? 40 * Number(v) - 30 : Number(v) >= 0.25 ? 80 * Number(v) - 50 : 160 * Number(v) - 70) * 10) / 10}dB` : '-∞'))
    })
  }
  return { rows, notes: [...new Set(notes)] }
}
export const mixAddrs = (p: Project) => p.outputs.filter((o) => o.kind === 'mix' && o.bus && o.bus <= 16).flatMap((o) => p.channels.slice(0, 32).map((_, k) => A.send(CHS[k], o.bus!, 'level')))

export async function push(rows: Row[], quiet: boolean): Promise<{ sent: number; failed: string[] }> {
  const main = rows.filter((r) => !r.addr.startsWith('48v:')), pv = rows.filter((r) => r.addr.startsWith('48v:'))
  const a = await x32.send('프로젝트 보내기', main.map((r) => [r.addr, r.v]))
  if (!pv.length) return a
  // 소스가 바뀌면 채널에 물린 Preamp도 바뀌므로 콘솔에 다시 물어본 번호에만 48V를 보낸다
  await x32.load(pv.map((r) => A.haIndex(r.ch!)))
  const list = pv.flatMap((r): [string, Val, string][] => { const h = headamp(r.ch!); return h == null ? [] : [[A.phantom(h), r.v, `CH ${two(r.ch!)} 48V`]] })
  const lost = pv.filter((r) => headamp(r.ch!) == null).map((r) => `CH ${two(r.ch!)} 48V`)
  await x32.load(list.map(([x]) => x))
  const change = list.filter(([x, v]) => x32.num(x) !== v)
  const mutes = [A.on(MAIN), '/main/m/mix/on', ...BUSES.map(A.on)].filter((x) => x32.num(x) === 1)
  const hush = quiet && change.length > 0
  if (hush) await x32.send('', mutes.map((x) => [x, 0]), false)
  const b = await x32.send('48V 보내기', change.map(([x, v]) => [x, v]))
  if (hush) { await new Promise((ok) => setTimeout(ok, 1500)); const r = await x32.send('', mutes.map((x) => [x, 1]), false); b.failed.push(...r.failed) }
  return { sent: a.sent + b.sent, failed: [...a.failed, ...b.failed, ...lost] }
}

/** 콘솔의 채널 이름·색·48V·DCA·Stereo·입력 단자를 프로젝트로 가져온다. */
export function pull(p: Project, map: BoxMap): { project: Project; added: number; changed: number } {
  const jacks = consoleJacks()
  const last = Math.max(p.channels.length, ...CHS.filter((c) => x32.str(A.name(c))).map((c) => c.n))
  const channels = p.channels.slice()
  let added = 0, changed = 0
  for (const st of CHS.slice(0, last)) {
    const old = channels[st.n - 1]
    const raw = x32.str(A.name(st))
    const link = !!x32.num(A.link(st.n))
    const h = headamp(st.n)
    const j = jacks[x32.num(`${st.key}/config/source`) - 1]
    const box = !j ? null : j.bank === 'local' ? 'local' : Object.entries(map).find(([id, m]) => { const b = p.boxes.find((x) => x.id === id); return b && m.bank === j.bank && j.port >= m.first && j.port < m.first + b.ins })?.[0]
    const patch: Partial<Channel> = {
      group: old && GROUP_COLOR[old.group] === x32.num(A.color(st)) ? old.group : colorGroup(x32.num(A.color(st))),
      dcas: [1, 2, 3, 4, 5, 6, 7, 8].filter((d) => x32.num(`${st.key}/grp/dca`) & (1 << (d - 1))), main: !!x32.num(`${st.key}/mix/st`),
      ...(h != null && x32.vals.has(A.phantom(h)) ? { phantom: x32.num(A.phantom(h)) ? 'on' as const : 'off' as const } : {}),
      ...(j && box ? { src: { box, port: box === 'local' ? j.port : j.port - map[box].first + 1 } } : {}),
    }
    const side = link ? (st.n % 2 ? 'L' as const : 'R' as const) : null
    const plain = side ? raw.replace(/[ .]?[LR]$/, '') || raw : raw
    if (!old) { channels.push(makeChannel({ ...patch, name: plain || `CH ${pad(st.n)}` })); added++ }
    else {
      const next = { ...old, ...patch, name: !raw || asciiName(chName(old)) === raw ? old.name : plain }
      if (JSON.stringify(next) !== JSON.stringify(old)) { channels[st.n - 1] = next; changed++ }
    }
  }
  for (let k = 0; k + 1 < channels.length && k < 32; k += 2) {
    const [a, b] = [channels[k], channels[k + 1]]
    if (x32.num(A.link(k + 1)) && !a.pair && !b.pair) { const pair = uid(); channels[k] = { ...a, pair, side: 'L' }; channels[k + 1] = { ...b, pair, side: 'R', name: a.name } }
  }
  return { project: { ...p, channels }, added, changed }
}

/** 이 순서에서 안 쓰는 채널을 끈다. 앞 순서 때문에 껐던 채널만 다시 켠다. */
let cueMuted = new Set<string>()
export function applySong(p: Project, songId: string | null): { off: number; on: number } | null {
  const song = p.songs.find((x) => x.id === songId)
  const off = new Set(p.channels.slice(0, 32).flatMap((c, k) => (song?.off.includes(c.id) ? [A.on(CHS[k])] : [])))
  const wake = [...cueMuted].filter((a) => !off.has(a))
  const mute = [...off].filter((a) => x32.num(a, 1) === 1)
  if (!x32.set(song ? `순서: ${cueName(song)}` : '순서 Mute 풀기', [...mute.map((a): [string, Val] => [a, 0]), ...wake.map((a): [string, Val] => [a, 1])])) return null
  cueMuted = new Set([...mute, ...[...cueMuted].filter((a) => off.has(a))])
  return { off: mute.length, on: wake.length }
}

/** EQ의 빈 밴드로 한 주파수를 줄인다(기본 3dB). 이미 줄이던 자리면 그만큼 더 줄인다. */
export async function cut(key: string, bands: number, label: string, hz: number, by = { db: -3, q: 7 }): Promise<string> {
  const at = (b: number, x: string) => `${key}/eq/${b}/${x}`
  const ids = Array.from({ length: bands }, (_, k) => k + 1)
  await x32.load([`${key}/eq/on`, ...ids.flatMap((b) => ['type', 'f', 'g', 'q'].map((x) => at(b, x)))])
  const g = (b: number) => dec(R.eqg, x32.num(at(b, 'g'), 0.5))
  const bell = (b: number) => [2, 3].includes(x32.num(at(b, 'type'), -1))
  const flat = (b: number) => bell(b) && Math.abs(g(b)) < 0.2
  if (!x32.num(`${key}/eq/on`) && !ids.every(flat)) return `${label}의 EQ가 꺼져 있고 설정이 남아 있습니다. EQ를 확인하고 켠 뒤 다시 눌러 주세요.`
  const near = ids.find((b) => bell(b) && g(b) < -0.2 && Math.abs(Math.log2(dec(R.freq, x32.num(at(b, 'f'))) / hz)) < 0.12)
  const free = near ?? [...ids.slice(1, -1), ids[0], ids.at(-1)!].find(flat)
  if (!free) return `${label}에 남은 EQ Band가 없습니다.`
  const to = Math.max(-15, (near ? g(near) : 0) + by.db)
  if (near && to === g(near)) return `이미 -15dB입니다. ${label} 음량을 낮추거나 마이크 위치를 바꿔 보세요.`
  const f = hz >= 1000 ? `${(hz / 1000).toFixed(2)}kHz` : `${Math.round(hz)}Hz`
  const ok = x32.set(`${label} ${f} 컷`, [[`${key}/eq/on`, 1], [at(free, 'g'), enc(R.eqg, to)], ...(near ? [] : ([[at(free, 'type'), 2], [at(free, 'f'), enc(R.freq, hz)], [at(free, 'q'), enc(R.eqq, by.q)]] as [string, Val][]))])
  return ok ? `${label}에서 ${f}를 ${to}dB로 줄였습니다.` : '조작이 잠겨 있습니다.'
}
