import { josa } from './josa'
import { limit, type ConsoleModel } from './consoles'
import { chName, pad, portLabel } from './ops'
import { itemType } from './catalog'
import { PM, pmOnly, pmRoute, pmSlots, pmUsed } from './pmix'
import type { Gear, Project } from './types'

export type Level = 'error' | 'warn' | 'info'
export interface Issue {
  id: string
  level: Level
  area: 'in' | 'out' | 'box' | 'console' | 'stage' | 'gear'
  text: string
  fix?: string
  refs: string[]
}
export const LEVELS: Record<Level, string> = { error: '오류', warn: '주의', info: '참고' }

/** 프로젝트 전체 검사. 확실하지 않은 것은 '호환'으로 단정하지 않고 확인하라고 알린다. */
export function checkProject(p: Project, con: ConsoleModel | null, gear: Gear[]): Issue[] {
  const out: Issue[] = []
  const add = (i: Omit<Issue, 'id'>) => out.push({ ...i, id: `${i.area}-${i.level}-${i.text}` })
  const no = new Map(p.channels.map((c, i) => [c.id, i + 1]))
  const tag = (id: string) => {
    const c = p.channels.find((x) => x.id === id)!
    return `${pad(no.get(id)!)} ${chName(c)}`
  }
  const S = con?.specs

  // 입력 포트
  const ports = new Map<string, string[]>()
  for (const c of p.channels) if (c.src.port != null) ports.set(`${c.src.box}:${c.src.port}`, [...(ports.get(`${c.src.box}:${c.src.port}`) ?? []), c.id])
  for (const ids of ports.values())
    if (ids.length > 1) {
      const c = p.channels.find((x) => x.id === ids[0])!
      add({ level: 'error', area: 'in', refs: ids, text: `입력 포트 ${josa(portLabel(p, c.src), '이/가')} 겹칩니다: ${ids.map(tag).join(', ')}`, fix: '일부러 나눠 쓰는 경우가 아니면 한 채널의 포트를 바꾸세요.' })
    }
  const free = p.channels.filter((c) => c.src.port == null)
  if (free.length) add({ level: 'warn', area: 'in', refs: free.map((c) => c.id), text: `포트를 배정하지 않은 입력 채널 ${free.length}개`, fix: 'Patch 화면의 자동 배정을 쓰면 빈 포트부터 채웁니다.' })

  const localIn = limit(S?.localIn)
  const localOut = limit(S?.localOut)
  for (const c of p.channels) {
    if (c.src.port == null) continue
    const b = p.boxes.find((x) => x.id === c.src.box)
    if (c.src.box !== 'local' && !b) add({ level: 'error', area: 'in', refs: [c.id], text: `${tag(c.id)}: 없는 Stagebox에 연결돼 있습니다` })
    const max = b ? b.ins : localIn
    if (max != null && c.src.port > max) add({ level: 'error', area: 'in', refs: [c.id], text: `${tag(c.id)}: ${josa(portLabel(p, c.src), '은/는')} 없는 포트입니다 (입력 ${max}개)` })
  }
  // Analog Multi는 결국 콘솔 본체 입력을 쓴다
  if (localIn != null) {
    const analog = new Set(['local', ...p.boxes.filter((b) => b.protocol === 'Analog Multi').map((b) => b.id)])
    const used = p.channels.filter((c) => analog.has(c.src.box) && c.src.port != null)
    if (used.length > localIn) add({ level: 'error', area: 'in', refs: used.map((c) => c.id), text: `콘솔 본체 입력이 모자랍니다: ${used.length}개 필요, ${con!.model} 본체는 ${localIn}개`, fix: 'Digital Stagebox를 쓰거나 채널을 줄이세요.' })
  }

  // 채널 설정
  for (const c of p.channels) {
    if (c.side === 'R') continue
    const kind = gear.find((g) => g.name === c.mic)?.kind
    if ((kind === 'condenser' || kind === 'di-active') && c.phantom === 'off')
      add({ level: 'error', area: 'in', refs: [c.id], text: `${tag(c.id)}: ${josa(c.mic, '은/는')} 48V가 필요할 수 있는데 꺼져 있습니다`, fix: '배터리로 쓰는 장비가 아니면 48V를 켜세요.' })
    if (kind === 'ribbon' && c.phantom === 'on')
      add({ level: 'error', area: 'in', refs: [c.id], text: `${tag(c.id)}: Ribbon 마이크에 48V가 켜져 있습니다`, fix: '제품에 따라 고장 날 수 있으니 끄고 매뉴얼을 확인하세요.' })
    if (c.phantom === 'check') add({ level: 'warn', area: 'in', refs: [c.id], text: `${tag(c.id)}: 48V 필요 여부를 확인하세요` })
    if (!c.name) add({ level: 'warn', area: 'in', refs: [c.id], text: `${pad(no.get(c.id)!)}번 채널에 이름이 없습니다` })
  }
  for (const c of p.channels.filter((x) => x.side === 'L')) {
    const r = p.channels.find((x) => x.pair === c.pair && x.side === 'R')
    if (r && no.get(r.id)! !== no.get(c.id)! + 1) add({ level: 'warn', area: 'in', refs: [c.id, r.id], text: `${c.name}: Stereo L과 R이 떨어져 있습니다` })
    else if (r && no.get(c.id)! % 2 === 0) add({ level: 'info', area: 'in', refs: [c.id, r.id], text: `${tag(c.id)}: 짝수 번호에서 Stereo가 시작합니다`, fix: '홀수·짝수로만 묶이는 콘솔이 많으니 확인하세요.' })
  }

  // 출력
  const outs = new Map<string, string[]>()
  for (const o of p.outputs) if (o.dest.port != null) outs.set(`${o.dest.box}:${o.dest.port}`, [...(outs.get(`${o.dest.box}:${o.dest.port}`) ?? []), o.id])
  for (const ids of outs.values())
    if (ids.length > 1) {
      const os = ids.map((i) => p.outputs.find((o) => o.id === i)!)
      add({ level: 'error', area: 'out', refs: ids, text: `출력 포트 ${josa(portLabel(p, os[0].dest), '이/가')} 겹칩니다: ${os.map(chName).join(', ')}` })
    }
  const freeO = p.outputs.filter((o) => o.dest.port == null && !pmOnly(p, o))
  if (freeO.length) add({ level: 'warn', area: 'out', refs: freeO.map((o) => o.id), text: `포트를 배정하지 않은 출력 ${freeO.length}개` })
  for (const o of p.outputs) {
    if (o.dest.port == null) continue
    const b = p.boxes.find((x) => x.id === o.dest.box)
    const max = o.dest.box === 'local' ? localOut : b?.outs ?? 0
    if (max != null && o.dest.port > max) add({ level: 'error', area: 'out', refs: [o.id], text: `${chName(o)}: ${josa(portLabel(p, o.dest), '은/는')} 없는 포트입니다 (출력 ${max}개)` })
  }
  for (const kind of ['mix', 'matrix'] as const) {
    const by = new Map<number, string[]>()
    for (const o of p.outputs) if (o.kind === kind && o.bus != null) by.set(o.bus, [...(by.get(o.bus) ?? []), o.id])
    for (const [n, ids] of by) if (ids.length > 1) add({ level: 'warn', area: 'out', refs: ids, text: `${kind === 'mix' ? 'Mix' : 'Matrix'} ${josa(String(n), '을/를')} 출력 ${ids.length}개가 같이 씁니다` })
    const max = limit(S?.[kind])
    const top = Math.max(0, ...by.keys())
    if (max != null && top > max) add({ level: 'error', area: 'console', refs: by.get(top)!, text: `${con!.model}의 ${kind === 'mix' ? 'Mix Bus' : 'Matrix'}는 ${max}개인데 ${top}번을 쓰고 있습니다` })
  }
  for (const o of p.outputs)
    if (['wedge', 'side', 'iem'].includes(o.use) && o.side !== 'R' && p.channels.length && !Object.keys(p.mix[o.id] ?? {}).length)
      add({ level: 'info', area: 'out', refs: [o.id], text: `${o.name}: Monitor로 보낼 채널을 아직 고르지 않았습니다` })

  // Personal Mixer
  const units = p.items.filter((i) => itemType(i.type).pm).length
  if (p.pm.system) {
    const sys = PM[p.pm.system], slots = pmSlots(p), used = pmUsed(p), route = pmRoute(p.pm.system, con)
    if (units && !used) add({ level: 'warn', area: 'out', refs: [], text: `${sys.name}: 보낼 채널을 아직 정하지 않았습니다`, fix: "'출력'의 'P16·Aviom'에서 채우세요." })
    const twice = slots.filter((s, k) => s && slots.findIndex((x) => x?.key === s.key) < k).map((s) => s!.name)
    if (twice.length) add({ level: 'warn', area: 'out', refs: [], text: `${sys.name}: 같은 신호가 두 번 들어 있습니다: ${[...new Set(twice)].join(', ')}` })
    if (sys.max && units > sys.max) add({ level: 'error', area: 'out', refs: [], text: `${sys.unit}은 ${sys.max}대까지 연결할 수 있는데 ${units}대가 있습니다` })
    if (used && con && !route.direct) add({ level: 'info', area: 'console', refs: [], text: `${sys.name}: ${route.text}` })
    if (used && !route.direct && p.pm.via === 'analog' && localOut != null) {
      const taken = p.outputs.filter((o) => o.dest.box === 'local' && o.dest.port != null).length
      if (taken + used > localOut) add({ level: 'error', area: 'out', refs: [], text: `콘솔 XLR 출력이 모자랍니다: ${sys.name}에 ${used}개, 다른 출력에 ${taken}개가 필요한데 ${con!.model}은 ${localOut}개입니다`, fix: 'Digital로 보내거나, 다른 출력을 Stagebox로 옮기세요.' })
    }
  }

  // 콘솔
  if (!con) {
    if (p.channels.length) add({ level: 'info', area: 'console', refs: [], text: '콘솔을 고르면 채널·Bus·포트 수를 같이 검사합니다' })
  } else {
    const max = limit(S?.inputCh)
    if (max != null && p.channels.length > max) add({ level: 'error', area: 'console', refs: [], text: `${con.model}의 입력 채널은 ${max}개인데 ${p.channels.length}개를 쓰고 있습니다` })
    const dca = limit(S?.dca)
    if (dca != null) for (const c of p.channels) if (c.side !== 'R' && c.dcas.some((d) => d > dca)) add({ level: 'error', area: 'console', refs: [c.id], text: `${tag(c.id)}: DCA ${Math.max(...c.dcas)}번은 ${con.model}에 없습니다 (${dca}개)` })
    const missing = (['inputCh', 'localIn', 'localOut', 'mix', 'matrix', 'dca'] as const).filter((k) => con.specs[k].v == null)
    if (missing.length) add({ level: 'info', area: 'console', refs: [], text: `${con.model}의 일부 사양이 미확인이라 그 항목은 검사하지 않았습니다` })
  }

  // Stagebox 프로토콜
  for (const b of p.boxes) {
    const inUse = p.channels.some((c) => c.src.box === b.id) || p.outputs.some((o) => o.dest.box === b.id)
    if (!inUse) continue
    if (b.protocol === '미정') add({ level: 'warn', area: 'box', refs: [b.id], text: `${b.name}: 연결 방식을 정하지 않았습니다` })
    else if (b.protocol !== 'Analog Multi' && con) {
      const have = con.specs.protocols
      if (have.v == null) add({ level: 'warn', area: 'box', refs: [b.id], text: `${b.name}: ${con.model}의 Digital 연결이 미확인이라 호환 여부 확인이 필요합니다` })
      else if (!have.v.includes(b.protocol)) add({ level: 'warn', area: 'box', refs: [b.id], text: `${b.name}: ${josa(b.protocol, '은/는')} ${con.model} 기본 사양에 없습니다. 확장 카드가 있는지 확인하세요` })
      else add({ level: 'info', area: 'box', refs: [b.id], text: `${b.name}: ${b.protocol} 방식은 맞습니다. 모델·펌웨어·Sample Rate 호환은 매뉴얼에서 확인하세요${have.note ? ` (${have.note})` : ''}` })
    }
  }

  // 배치도
  const idle = p.items.filter((i) => (itemType(i.type).ch && !p.channels.some((c) => c.itemId === i.id)) || (itemType(i.type).out && !p.outputs.some((o) => o.itemId === i.id)))
  if (idle.length) add({ level: 'info', area: 'stage', refs: idle.map((i) => i.id), text: `채널을 만들지 않은 무대 장비 ${idle.length}개: ${idle.slice(0, 4).map((i) => i.label).join(', ')}${idle.length > 4 ? ' 외' : ''}` })
  const outside = p.items.filter((i) => i.x < 0 || i.y < 0 || i.x > p.stage.width || i.y > p.stage.height)
  if (outside.length) add({ level: 'info', area: 'stage', refs: outside.map((i) => i.id), text: `무대 밖에 있는 장비 ${outside.length}개` })

  // 보유 수량
  for (const [name, n] of micCount(p)) {
    const g = gear.find((x) => x.name === name)
    if (g?.qty != null && n > g.qty - g.out) add({ level: 'warn', area: 'gear', refs: [], text: `${name}: ${n}개 필요, 쓸 수 있는 수량 ${Math.max(0, g.qty - g.out)}개` })
  }
  const rank = { error: 0, warn: 1, info: 2 }
  return out.sort((a, b) => rank[a.level] - rank[b.level])
}

export function micCount(p: Project): Map<string, number> {
  const m = new Map<string, number>()
  for (const c of p.channels) if (c.mic) m.set(c.mic, (m.get(c.mic) ?? 0) + 1)
  return m
}

/** 준비물 목록: 배치도와 입력 리스트에서 뽑는다. */
export function packingList(p: Project): { key: string; group: string; name: string; n: number }[] {
  const rows: { key: string; group: string; name: string; n: number }[] = []
  const push = (group: string, m: Map<string, number>) => [...m].forEach(([name, n]) => rows.push({ key: `${group}/${name}`, group, name, n }))
  push('마이크·DI', micCount(p))
  const count = (l: string[]) => l.filter(Boolean).reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())
  push('스탠드', count(p.channels.map((c) => c.stand)))
  push('케이블', count([...p.channels.filter((c) => c.connector !== 'USB' && c.connector !== '네트워크').map((c) => `${c.connector} 케이블`), ...p.outputs.filter((o) => !pmOnly(p, o)).map(() => 'XLR 케이블'), ...p.items.filter((i) => itemType(i.type).pm || i.type === 'p16d').map(() => 'CAT5e 케이블')]))
  push('Stagebox', count(p.boxes.map((b) => b.model || `${b.name} (${b.ins}입력/${b.outs}출력)`)))
  push('무대 장비', count(p.items.filter((i) => !['연주자', '마이크·DI'].includes(itemType(i.type).cat) && !['stagebox', 'note'].includes(i.type)).map((i) => itemType(i.type).name)))
  return rows
}
