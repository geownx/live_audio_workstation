import { OUT_KINDS } from './catalog'
import { chName, pad, portLabel } from './ops'
import { itemType } from './catalog'
import { PM, pmOnly, pmSlots } from './pmix'
import type { Group, Project } from './types'

// 흐름도는 따로 저장하지 않고 Patch 데이터에서 매번 계산한다. 그래서 둘이 어긋날 수 없다.
export type Col = 0 | 1 | 2 | 3 | 4 | 5
export const COLS = ['소스', '입력 포트', '채널', 'Bus', '출력 포트', '도착지']
export interface FlowNode {
  id: string
  col: Col
  title: string
  sub: string
  group?: Group
  ref?: { type: 'ch' | 'out'; id: string }
  bad?: boolean
}
export interface FlowEdge {
  from: string
  to: string
  kind: 'analog' | 'digital' | 'internal'
}
export interface Flow {
  nodes: FlowNode[]
  edges: FlowEdge[]
  dcas: { n: number; channels: string[] }[]
}

export function buildFlow(p: Project): Flow {
  const nodes: FlowNode[] = []
  const edges: FlowEdge[] = []
  const seen = new Set<string>()
  const add = (n: FlowNode) => { if (!seen.has(n.id)) seen.add(n.id), nodes.push(n) }
  const digital = (box: string) => { const b = p.boxes.find((x) => x.id === box); return !!b && b.protocol !== 'Analog Multi' && b.protocol !== '미정' }
  const dup = (box: string, port: number) => p.channels.filter((c) => c.src.box === box && c.src.port === port).length > 1
  const dupO = (box: string, port: number) => p.outputs.filter((o) => o.dest.box === box && o.dest.port === port).length > 1

  p.channels.forEach((c, i) => {
    const ref = { type: 'ch' as const, id: c.id }
    add({ id: `s-${c.id}`, col: 0, title: chName(c), sub: c.mic || '마이크 미정', group: c.group, ref })
    add({ id: `c-${c.id}`, col: 2, title: `CH ${pad(i + 1)}`, sub: chName(c), group: c.group, ref })
    if (c.src.port == null) add({ id: `i-${c.id}`, col: 1, title: '미배정', sub: '포트 없음', bad: true, ref })
    else add({ id: `i-${c.src.box}-${c.src.port}`, col: 1, title: portLabel(p, c.src), sub: c.connector, bad: dup(c.src.box, c.src.port), ref })
    const port = c.src.port == null ? `i-${c.id}` : `i-${c.src.box}-${c.src.port}`
    if (c.src.port != null) {
      edges.push({ from: `s-${c.id}`, to: port, kind: 'analog' }, { from: port, to: `c-${c.id}`, kind: digital(c.src.box) ? 'digital' : 'analog' })
    }
    for (const o of p.outputs) {
      const id = o.pair ? p.outputs.find((x) => x.pair === o.pair && x.side === 'L')?.id ?? o.id : o.id
      const side = !c.side || !o.side || c.side === o.side
      if (side && ((o.kind === 'main' && c.main) || (o.kind === 'mix' && p.mix[id]?.[mixKey(p, c.id)]))) edges.push({ from: `c-${c.id}`, to: `b-${o.id}`, kind: 'internal' })
    }
  })
  const mains = p.outputs.filter((o) => o.kind === 'main')
  for (const o of p.outputs) {
    const ref = { type: 'out' as const, id: o.id }
    add({ id: `b-${o.id}`, col: 3, title: OUT_KINDS[o.kind] + (o.bus ? ` ${o.bus}` : o.side ? ` ${o.side}` : ''), sub: chName(o), ref })
    // Sub와 Matrix는 Main에서 받는 것으로 그린다
    if (o.kind === 'sub' || o.kind === 'matrix') for (const m of mains) if (!o.side || !m.side || o.side === m.side) edges.push({ from: `b-${m.id}`, to: `b-${o.id}`, kind: 'internal' })
    if (pmOnly(p, o)) continue
    const port = o.dest.port == null ? `o-${o.id}` : `o-${o.dest.box}-${o.dest.port}`
    add(o.dest.port == null ? { id: port, col: 4, title: '미배정', sub: '포트 없음', bad: true, ref } : { id: port, col: 4, title: portLabel(p, o.dest), sub: '출력', bad: dupO(o.dest.box, o.dest.port), ref })
    add({ id: `d-${o.id}`, col: 5, title: chName(o), sub: o.notes || '', ref })
    if (o.dest.port != null) edges.push({ from: `b-${o.id}`, to: port, kind: digital(o.dest.box) ? 'digital' : 'analog' }, { from: port, to: `d-${o.id}`, kind: 'analog' })
  }
  if (p.pm.system) {
    const sys = PM[p.pm.system], units = p.items.filter((i) => itemType(i.type).pm).length
    pmSlots(p).forEach((s, k) => {
      if (!s) return
      const [t, id] = [s.key.slice(0, 2), s.key.slice(3)]
      add({ id: `pm-${k}`, col: 4, title: `${sys.net} ${pad(k + 1)}`, sub: s.name, group: s.group })
      add({ id: 'pmd', col: 5, title: sys.unit, sub: units ? `${units}대` : sys.name })
      edges.push({ from: `${t === 'ch' ? 'c' : 'b'}-${id}`, to: `pm-${k}`, kind: 'internal' }, { from: `pm-${k}`, to: 'pmd', kind: 'digital' })
    })
  }
  const dcas = [...new Set(p.channels.flatMap((c) => c.dcas))].sort((a, b) => a - b).map((n) => ({ n, channels: p.channels.filter((c) => c.dcas.includes(n)).map((c) => c.id) }))
  return { nodes, edges, dcas }
}

/** Monitor Mix 값은 Stereo 채널의 L쪽 ID에만 저장한다. */
export const mixKey = (p: Project, chId: string): string => {
  const c = p.channels.find((x) => x.id === chId)
  return c?.pair ? p.channels.find((x) => x.pair === c.pair && x.side === 'L')?.id ?? chId : chId
}

/** 한 노드에서 앞뒤로 이어지는 모든 노드 */
export function trace(f: Flow, id: string): Set<string> {
  const hit = new Set([id])
  const walk = (dir: 'from' | 'to') => {
    const q = [id]
    const seen = new Set(q)
    while (q.length) {
      const x = q.pop()!
      for (const e of f.edges) {
        const [a, b] = dir === 'to' ? [e.from, e.to] : [e.to, e.from]
        if (a === x && !seen.has(b)) seen.add(b), hit.add(b), q.push(b)
      }
    }
  }
  walk('to'), walk('from')
  return hit
}
