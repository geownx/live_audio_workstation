import { chName, makeOutput, pad, uid } from './ops'
import type { ConsoleModel } from './consoles'
import type { PmKey, Project } from './types'

// 연주자가 자기 소리를 직접 섞는 Personal Mixer. 확인한 사양만 적고, 모르는 것은 확인하라고 알린다.
export interface PmSystem { name: string; unit: string; net: string; sizes: number[]; hub: { name: string; ports: number } | null; max: number | null; models: string; notes: string[] }
export const PM: Record<PmKey, PmSystem> = {
  p16: {
    name: 'Behringer P16', unit: 'P16-M', net: 'Ultranet', sizes: [16], hub: { name: 'P16-D', ports: 8 }, max: 48, models: 'P16-M, P16-HQ',
    notes: ['P16-M은 전원이 필요합니다. P16-D나 P16-I에 꽂으면 랜선으로 받고, 아니면 전용 어댑터를 씁니다.', 'P16-D 한 대에 8명까지 꽂습니다.'],
  },
  aviom: {
    name: 'Aviom', unit: 'Aviom', net: 'A-Net', sizes: [16, 64], hub: { name: 'D400·D800', ports: 8 }, max: null, models: 'A360, A320, A-16II',
    notes: ['단자 모양은 같아도 Ultranet과 다른 규격입니다. P16용 단자에 꽂지 마세요.', '16개를 넘겨 보내려면 A360과 Pro16e를 지원하는 분배기가 필요합니다.'],
  },
  me: { name: 'Allen & Heath ME', unit: 'ME', net: 'ME', sizes: [16, 40], hub: { name: 'ME-U', ports: 10 }, max: null, models: 'ME-500(16채널), ME-1(40채널)', notes: ['ME-500은 16채널까지, ME-1은 40채널까지 다룹니다.'] },
  m48: { name: 'Roland M-48', unit: 'M-48', net: 'REAC', sizes: [40], hub: null, max: null, models: 'M-48', notes: ['40채널을 16개 그룹으로 묶어서 조절합니다.'] },
  etc: { name: '그 외', unit: 'Personal Mixer', net: 'Network', sizes: [8, 16, 24, 32, 40, 64], hub: null, max: null, models: 'Hear Back, Livemix, myMix 등', notes: ['채널 수와 연결 방법은 제품 설명서에서 확인하세요.'] },
}
export const PM_KEYS = Object.keys(PM) as PmKey[]
/** 콘솔 P16 출력의 신호 위치(pos 값 순서) */
export const TAPS = ['Input', 'Input + Mute', 'Pre EQ', 'Pre EQ + Mute', 'Post EQ', 'Post EQ + Mute', 'Pre Fader', 'Pre Fader + Mute', 'Post Fader']
export const isX32 = (con: ConsoleModel | null) => !!con && /^(X32|M32)/.test(con.model)

/** 이 콘솔에서 그 시스템까지 어떻게 가는지. direct면 콘솔에 단자가 있다. */
export function pmRoute(system: PmKey, con: ConsoleModel | null): { direct: boolean; text: string } {
  if (system === 'p16') {
    if (isX32(con)) return { direct: true, text: `${con!.model} 뒤 ULTRANET 단자에서 랜선(CAT5e)으로 P16-D나 P16-M에 바로 갑니다.` }
    return { direct: false, text: con ? `${con.model}에 Ultranet 단자가 없으면 P16-I를 거칩니다. 콘솔의 Analog 출력이나 ADAT을 P16-I에 꽂습니다.` : 'X32·M32는 ULTRANET 단자에서 바로 가고, 다른 콘솔은 P16-I(Analog 16개 또는 ADAT)를 거칩니다.' }
  }
  if (system === 'aviom') return { direct: false, text: `${isX32(con) ? `${con!.model}에는 A-Net 단자가 없습니다. ` : ''}Analog 출력을 AN-16/i에 꽂거나, Dante로 D400-Dante·D800-Dante에 보냅니다.${isX32(con) ? ' Dante는 확장 Slot에 X-DANTE 카드가 있어야 하고, SuperRack용 카드와 같은 자리를 씁니다.' : ''}` }
  if (system === 'me') return con?.maker === 'Allen & Heath' ? { direct: true, text: 'ME-U를 거쳐 연결합니다. ME-500을 콘솔에 바로 꽂을 수 있는지는 모델마다 다르니 설명서를 확인하세요.' } : { direct: false, text: 'ME-U에 Dante나 MADI 카드를 넣어서 연결합니다.' }
  if (system === 'm48') return { direct: false, text: 'Roland 콘솔은 REAC으로, MADI가 있는 콘솔은 REAC MADI Bridge로 연결합니다.' }
  return { direct: false, text: '제품 설명서에서 콘솔과 연결하는 방법을 확인하세요.' }
}

export interface PmSource { key: string; name: string; from: string; group?: Project['channels'][number]['group'] }
/** 할당한 신호. 지워진 채널이면 null */
export function pmSource(p: Project, key: string | null | undefined): PmSource | null {
  if (!key) return null
  const id = key.slice(3)
  if (key.startsWith('ch:')) { const k = p.channels.findIndex((c) => c.id === id), c = p.channels[k]; return c ? { key, name: chName(c), from: `CH ${pad(k + 1)}`, group: c.group } : null }
  const o = p.outputs.find((x) => x.id === id)
  return o ? { key, name: chName(o), from: o.kind === 'main' ? `Main${o.side ? ` ${o.side}` : ''}` : `${o.kind === 'mix' ? 'Bus' : 'Matrix'} ${o.bus ?? '?'}` } : null
}
export const pmSlots = (p: Project): (PmSource | null)[] => Array.from({ length: p.pm.size }, (_, k) => pmSource(p, p.pm.slots[k]))
export const pmUsed = (p: Project) => pmSlots(p).filter(Boolean).length
/** 칸 하나를 바꾼다. Stereo L을 넣었는데 다음 칸이 비어 있으면 R도 같이 넣는다. */
export function setSlot(p: Project, k: number, key: string | null): Project {
  const slots = Array.from({ length: p.pm.size }, (_, i) => p.pm.slots[i] ?? null)
  slots[k] = key
  const id = key?.slice(3)
  const all = key?.startsWith('ch:') ? p.channels : p.outputs
  const l = all.find((x) => x.id === id), r = l?.side === 'L' && all.find((x) => x.pair === l.pair && x.side === 'R')
  if (r && k + 1 < p.pm.size && !slots[k + 1]) { const rk = key!.slice(0, 3) + r.id; if (!slots.includes(rk)) slots[k + 1] = rk }
  return { ...p, pm: { ...p.pm, slots } }
}

const DRUM_FIRST = /킥|kick|스네어|snare|sn\b/i
/** 자리가 모자라면 노래·말·재생·건반·기타·베이스·킥·스네어 순서로 남긴다. */
export function autoSlots(p: Project): string[] {
  const rank = (c: Project['channels'][number]) => (c.group === 'drum' ? (DRUM_FIRST.test(c.name) ? 2 : 8) : { vocal: 0, speech: 1, bass: 3, keys: 4, guitar: 5, track: 6, etc: 7 }[c.group])
  const blocks = p.channels.filter((c) => c.side !== 'R').map((c) => ({ c, ids: c.pair ? p.channels.filter((x) => x.pair === c.pair) : [c] }))
  const keep = new Set<string>()
  for (const b of [...blocks].sort((x, y) => rank(x.c) - rank(y.c))) if (keep.size + b.ids.length <= p.pm.size) b.ids.forEach((x) => keep.add(x.id))
  return p.channels.filter((c) => keep.has(c.id)).map((c) => `ch:${c.id}`)
}
/** 어느 칸에도 안 들어간 채널. 묶음 Bus로 가는 채널은 들어간 것으로 본다. */
export function pmLeft(p: Project): string[] {
  const on = new Set(p.pm.slots.flatMap((k) => (!k ? [] : k.startsWith('ch:') ? [k.slice(3)] : Object.keys(p.mix[lead(p.outputs, k.slice(3))] ?? {}))))
  const main = p.pm.slots.some((k) => k?.startsWith('ou:') && p.outputs.find((o) => o.id === k.slice(3))?.kind === 'main')
  return p.channels.filter((c) => c.side !== 'R' && !on.has(c.id) && !(main && c.main)).map((c) => c.name || '이름 없음')
}
const lead = (l: { id: string; pair: string | null; side: string | null }[], id: string) => { const o = l.find((x) => x.id === id); return o?.side === 'R' ? l.find((x) => x.pair === o.pair && x.side === 'L')?.id ?? id : id }
/** Personal Mixer로만 가서 콘솔 출력 단자가 필요 없는 Bus */
export const pmOnly = (p: Project, o: { id: string; dest: { port: number | null } }) => o.dest.port == null && p.pm.slots.includes(`ou:${o.id}`)

export const DRUMS = '드럼 묶음'
/** 드럼을 Stereo Bus 하나로 묶어 두 칸만 쓰고 나머지를 채운다. 비어 있는 Bus 한 쌍(홀수에서 시작)이 없으면 null */
export function drumBus(p: Project, buses = 16): Project | null {
  let q = p
  let l = p.outputs.find((o) => o.kind === 'mix' && o.name === DRUMS && o.side === 'L')
  if (!l) {
    const used = new Set(p.outputs.filter((o) => o.kind === 'mix').map((o) => o.bus))
    let n = 1
    while (n < buses && (used.has(n) || used.has(n + 1))) n += 2
    if (n >= buses) return null
    const base = { kind: 'mix' as const, use: 'etc' as const, name: DRUMS, pair: uid(), notes: 'Personal Mixer로만 보냄' }
    l = makeOutput({ ...base, bus: n, side: 'L' })
    q = { ...p, outputs: [...p.outputs, l, makeOutput({ ...base, bus: n + 1, side: 'R' })] }
  }
  const r = q.outputs.find((o) => o.pair === l.pair && o.side === 'R')
  const drums = Object.fromEntries(p.channels.filter((c) => c.group === 'drum' && c.side !== 'R').map((c) => [c.id, 3]))
  q = { ...q, mix: { ...q.mix, [l.id]: { ...drums, ...q.mix[l.id] } } }
  const rest = autoSlots({ ...q, channels: q.channels.filter((c) => c.group !== 'drum'), pm: { ...q.pm, size: q.pm.size - 2 } })
  return { ...q, pm: { ...q.pm, slots: [`ou:${l.id}`, ...(r ? [`ou:${r.id}`] : []), ...rest] } }
}
