import { GROUPS, OUT_KINDS, PHANTOMS } from './catalog'
import { chName, pad, portLabel } from './ops'
import type { Baseline, Channel, Output } from './types'

export interface DiffRow {
  id: string
  kind: 'add' | 'del' | 'mod'
  name: string
  changes: { field: string; from: string; to: string }[]
}

/** 같은 ID 먼저, 없으면 같은 이름끼리 맞춘다(직접 만든 두 프로젝트도 비교 가능). */
function match<T extends { id: string; name: string; side: string | null }>(a: T[], b: T[]): [T | null, T | null][] {
  const left = new Set(a)
  const pairs: [T | null, T | null][] = []
  const rest: T[] = []
  for (const y of b) {
    const x = a.find((v) => v.id === y.id)
    if (x) left.delete(x), pairs.push([x, y])
    else rest.push(y)
  }
  for (const y of rest) {
    const x = [...left].find((v) => v.name && v.name === y.name && v.side === y.side) ?? null
    if (x) left.delete(x)
    pairs.push([x, y])
  }
  for (const x of left) pairs.push([x, null])
  return pairs
}

export function diffChannels(a: Baseline, b: Baseline): DiffRow[] {
  const view = (p: Baseline, c: Channel): Record<string, string> => ({
    번호: pad(p.channels.indexOf(c) + 1), 이름: chName(c), 종류: GROUPS[c.group], '마이크·DI': c.mic || '없음', 포트: portLabel(p, c.src), '48V': PHANTOMS[c.phantom],
    DCA: c.dcas.join(', ') || '없음', Main: c.main ? '보냄' : '안 보냄', 스탠드: c.stand || '없음', 메모: c.notes || '없음',
  })
  return rows(match(a.channels, b.channels), (x) => view(a, x), (y) => view(b, y))
}
export function diffOutputs(a: Baseline, b: Baseline): DiffRow[] {
  const view = (p: Baseline, o: Output): Record<string, string> => ({
    이름: chName(o), Bus: OUT_KINDS[o.kind] + (o.bus ? ` ${o.bus}` : ''), 포트: portLabel(p, o.dest), 메모: o.notes || '없음',
  })
  return rows(match(a.outputs, b.outputs), (x) => view(a, x), (y) => view(b, y))
}
export function diffItems(a: Baseline, b: Baseline): { added: string[]; removed: string[]; moved: string[] } {
  const A = new Map(a.items.map((i) => [i.id, i]))
  const B = new Map(b.items.map((i) => [i.id, i]))
  return {
    added: b.items.filter((i) => !A.has(i.id)).map((i) => i.label),
    removed: a.items.filter((i) => !B.has(i.id)).map((i) => i.label),
    moved: b.items.filter((i) => { const o = A.get(i.id); return o && Math.hypot(o.x - i.x, o.y - i.y) > 0.25 }).map((i) => i.label),
  }
}
function rows<T extends { id: string; name: string; side: 'L' | 'R' | null }>(pairs: [T | null, T | null][], va: (x: T) => Record<string, string>, vb: (y: T) => Record<string, string>): DiffRow[] {
  const out: DiffRow[] = []
  for (const [x, y] of pairs) {
    if (!x) out.push({ id: y!.id, kind: 'add', name: chName(y!), changes: [] })
    else if (!y) out.push({ id: x.id, kind: 'del', name: chName(x), changes: [] })
    else {
      const f = va(x), t = vb(y)
      const changes = Object.keys(t).filter((k) => f[k] !== t[k]).map((k) => ({ field: k, from: f[k], to: t[k] }))
      if (changes.length) out.push({ id: y.id, kind: 'mod', name: chName(y), changes })
    }
  }
  return out
}
