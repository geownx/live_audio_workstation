import type { ReactNode } from 'react'
import { itemType } from '../domain/catalog'
import type { Project, StageItem } from '../domain/types'

// 무대 그림. 단위는 cm, 아래쪽이 객석. 색은 CSS 변수라서 화면·인쇄에서 같은 그림을 쓴다.
const S = { fill: 'var(--sym)', stroke: 'var(--sym-line)', strokeWidth: 1.6, vectorEffect: 'non-scaling-stroke' as const, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
const D = { ...S, fill: 'var(--sym-dark)' }
const N = { ...S, fill: 'none' }
const A = { fill: 'var(--g)', stroke: 'none' }
const range = (n: number) => Array.from({ length: n }, (_, i) => i)

const Person = ({ y = 0 }: { y?: number }) => <g transform={`translate(0 ${y})`}><ellipse rx="25" ry="12" {...S} /><circle r="10" cy="1" {...D} /></g>
const Stand = () => <g><path d="M0 0 L-16 10 M0 0 L16 10 M0 0 L0 -17" {...N} /><circle r="3.5" {...D} /></g>
const Mic = ({ x = 0, y = 0, r = 0 }: { x?: number; y?: number; r?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`}><rect x="-2.6" y="-1" width="5.2" height="15" rx="2" {...D} /><circle cy="-4" r="5" {...A} /></g>
)
const Guitar = ({ long = 0 }: { long?: number }) => (
  <g transform="translate(-10 17) rotate(-14)">
    <path d="M-20 -8 C-10 -14 -4 -4 2 -8 C10 -12 12 8 2 8 C-4 6 -10 14 -20 8 C-28 4 -28 -4 -20 -8Z" fill="var(--g)" stroke="var(--sym-line)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
    <rect x="6" y="-2" width={38 + long} height="4" rx="1" {...D} /><rect x={43 + long} y="-3.4" width="8" height="6.8" rx="1.5" {...D} />
  </g>
)
const Amp = ({ w, h }: { w: number; h: number }) => (
  <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx="3" {...S} /><rect x={-w / 2 + 4} y={h / 2 - 9} width={w - 8} height="6" rx="1" {...D} />
    {range(5).map((i) => <circle key={i} cx={-w / 2 + 10 + i * 8} cy={-h / 2 + 7} r="1.8" {...A} />)}</g>
)
const Drum = ({ x, y, r, d }: { x: number; y: number; r: number; d?: boolean }) => <g><circle cx={x} cy={y} r={r} {...S} /><circle cx={x} cy={y} r={r - 3.5} {...(d ? A : D)} opacity={d ? 0.9 : 1} /></g>
const Cym = ({ x, y, r }: { x: number; y: number; r: number }) => <g><circle cx={x} cy={y} r={r} {...S} fillOpacity="0.75" /><circle cx={x} cy={y} r={r * 0.45} {...N} /><circle cx={x} cy={y} r="2.2" {...A} /></g>
const Kit = () => (
  <g><rect x="-28" y="12" width="56" height="42" rx="6" {...S} /><rect x="-28" y="47" width="56" height="7" rx="3" {...A} />
    <Drum x={34} y={-28} r={17} d /><Drum x={18} y={10} r={14} /><Drum x={-14} y={10} r={15} /><Drum x={-48} y={-18} r={20} />
    <Cym x={62} y={-8} r={18} /><Cym x={52} y={34} r={21} /><Cym x={-58} y={28} r={24} /><circle cx="0" cy="-48" r="15" {...D} /></g>
)
const Keys = ({ w, h }: { w: number; h: number }) => (
  <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx="3" {...S} /><rect x={-w / 2 + 5} y={-h / 2 + 4} width={w - 10} height={h * 0.48} fill="var(--sym-key)" stroke="var(--sym-line)" vectorEffect="non-scaling-stroke" />
    {range(Math.floor((w - 12) / 6)).filter((i) => ![2, 6].includes(i % 7)).map((i) => <rect key={i} x={-w / 2 + 9 + i * 6} y={-h / 2 + 4 + h * 0.18} width="3" height={h * 0.3} fill="var(--sym-dark)" />)}
    <rect x={-w / 2 + 6} y={h / 2 - 9} width="22" height="4" rx="1" {...A} /></g>
)
const Speaker = ({ w, h, sub }: { w: number; h: number; sub?: boolean }) => (
  <g><path d={sub ? `M${-w / 2} ${-h / 2}H${w / 2}V${h / 2}H${-w / 2}Z` : `M${-w / 2 + 12} ${-h / 2}H${w / 2 - 12}L${w / 2} ${h / 2}H${-w / 2}Z`} {...S} />
    <rect x={-w / 2 + 3} y={h / 2 - 7} width={w - 6} height="5" {...D} />
    <path d={sub ? 'M-14 2 L0 14 L14 2' : 'M-10 0 L0 12 L10 0 M-6 -9 L0 -2 L6 -9'} {...N} /></g>
)

function Shape({ type }: { type: string }): ReactNode {
  switch (type) {
    case 'vocal': return <g><Person y={-12} /><g transform="translate(0 18)"><Stand /></g><Mic y={9} r={0} /></g>
    case 'actor': case 'speaker': return <g><Person y={-4} /><Mic x={13} y={11} r={-35} /></g>
    case 'brass': return <g><Person y={-6} /><path d="M-4 4 C6 6 8 14 16 16 L27 10 V28 L15 23 C4 21 0 14 -6 9Z" {...S} /><circle cx="24" cy="19" r="3" {...A} /></g>
    case 'dj': return <g><rect x="-69" y="-28" width="138" height="56" rx="4" {...S} /><circle cx="-42" r="20" {...D} /><circle cx="-42" r="4" {...A} /><circle cx="42" r="20" {...D} /><circle cx="42" r="4" {...A} /><path d="M-10 -16 V10 M0 -16 V10 M10 -16 V10 M-12 19 H12" {...N} /></g>
    case 'egtr': return <g><Person y={-6} /><Guitar /></g>
    case 'agtr': return <g><Person y={-6} /><g transform="scale(1.12)"><Guitar /><circle cx="-13" cy="18" r="3.4" fill="var(--sym-dark)" /></g></g>
    case 'bass': return <g><Person y={-6} /><Guitar long={12} /></g>
    case 'choir': return <g>{range(5).map((i) => <g key={i} transform={`translate(${-116 + i * 58} -26)`}><Person /></g>)}{range(4).map((i) => <g key={i} transform={`translate(${-87 + i * 58} 4)`}><Person /></g>)}<Mic x={-60} y={38} /><Mic x={60} y={38} /></g>
    case 'drums': return <Kit />
    case 'edrum': return <g transform="scale(0.74)"><path d="M-70 40 C-70 -30 70 -30 70 40" {...N} /><Drum x={34} y={-24} r={17} d /><Drum x={18} y={14} r={15} d /><Drum x={-16} y={14} r={15} d /><Drum x={-48} y={-10} r={17} d /><Cym x={66} y={0} r={17} /><Cym x={-62} y={36} r={19} /><Cym x={56} y={38} r={19} /><circle cx="0" cy="-46" r="15" {...D} /></g>
    case 'cajon': return <g><rect x="-17" y="-18" width="34" height="36" rx="3" {...S} /><rect x="-17" y="12" width="34" height="6" rx="2" {...A} /></g>
    case 'keys': return <Keys w={130} h={38} />
    case 'piano': return <g><path d="M-72 -78 H72 V-40 C72 0 40 4 30 34 C20 66 4 88 -28 88 C-58 88 -72 70 -72 40Z" {...S} /><g transform="translate(0 -66)"><Keys w={144} h={24} /></g><path d="M-60 -40 C-20 -30 20 -30 50 -40" {...N} /></g>
    case 'gamp': return <Amp w={65} h={34} />
    case 'bamp': return <Amp w={65} h={44} />
    case 'pc': return <g><rect x="-24" y="-18" width="48" height="36" rx="3" {...S} /><rect x="-20" y="4" width="40" height="11" rx="1" {...D} /><rect x="-20" y="-15" width="40" height="15" rx="1" fill="var(--g)" opacity="0.85" /></g>
    case 'mic': return <g><Stand /><Mic y={-2} r={180} /></g>
    case 'di': return <g><rect x="-14" y="-10" width="28" height="20" rx="2" {...S} /><circle cx="-6" r="3" {...D} /><circle cx="6" r="4" {...A} /></g>
    case 'podium': return <g><path d="M-38 -20 H38 L32 22 H-32Z" {...S} /><rect x="-20" y="-13" width="40" height="16" rx="1" {...D} /><Mic y={-13} r={0} /></g>
    case 'wedge': return <g transform="rotate(180)"><path d="M-30 -20 H30 L24 20 H-24Z" {...S} /><path d="M-23 13 H23" {...N} /><path d="M-9 -4 L0 7 L9 -4" {...N} /></g>
    case 'iem': return <g><rect x="-10" y="-4" width="20" height="18" rx="3" {...S} /><circle cx="0" cy="5" r="3" {...A} /><path d="M-4 -4 C-14 -16 -10 -18 -8 -14 M4 -4 C14 -16 10 -18 8 -14" {...N} /></g>
    case 'p16': case 'aviom': case 'pmix': return <g><rect x="-16" y="-12" width="32" height="24" rx="3" {...S} />{range(8).map((i) => <rect key={i} x={-13 + (i % 4) * 5} y={-8 + Math.floor(i / 4) * 5} width="3.4" height="3" rx="0.8" {...D} />)}<circle cx="11" cy="-4" r="3" {...A} /><path d="M-12 7 H12" {...N} /></g>
    case 'p16d': return <g><rect x="-24" y="-10" width="48" height="20" rx="2" {...S} />{range(8).map((i) => <rect key={i} x={-21 + i * 5.3} y="-4" width="4" height="6" {...D} />)}<path d="M-20 6 H20" {...N} /></g>
    case 'pa': case 'side': case 'delay': return <Speaker w={68} h={58} />
    case 'fill': return <Speaker w={44} h={34} />
    case 'sub': return <Speaker w={78} h={68} sub />
    case 'stagebox': return <g><rect x="-25" y="-17" width="50" height="34" rx="3" {...S} />{range(12).map((i) => <circle key={i} cx={-17.5 + (i % 6) * 7} cy={-7 + Math.floor(i / 6) * 9} r="2.4" {...D} />)}<rect x="-20" y="10" width="40" height="3" {...A} /></g>
    case 'foh': return <g><rect x="-44" y="-28" width="88" height="56" rx="4" {...S} /><rect x="-38" y="-23" width="30" height="15" rx="1" {...D} />{range(12).map((i) => <g key={i}><path d={`M${-36 + i * 6.6} -2 V22`} {...N} /><rect x={-38 + i * 6.6} y={6 + ((i * 5) % 9)} width="4" height="5" {...A} /></g>)}</g>
    case 'riser': return <g><rect x="-120" y="-100" width="240" height="200" {...S} fillOpacity="0.35" /><path d="M-120 92 H120" {...N} /></g>
    case 'power': return <g><rect x="-14" y="-14" width="28" height="28" rx="4" {...S} /><path d="M3 -9 L-6 2 H1 L-3 10 L7 -2 H0Z" {...A} /></g>
    default: return <rect x="-50" y="-20" width="100" height="40" rx="4" {...S} strokeDasharray="4 3" />
  }
}
export function Symbol({ item }: { item: Pick<StageItem, 'type' | 'w' | 'h'> }) {
  const t = itemType(item.type)
  return <g data-g={t.group} transform={`scale(${item.w / t.w} ${item.h / t.h})`}><Shape type={item.type} /></g>
}
export const ItemIcon = ({ type, size = 44 }: { type: string; size?: number }) => {
  const t = itemType(type)
  const r = Math.max(t.w, t.h) * 54
  return <svg width={size} height={size} viewBox={`${-r} ${-r} ${2 * r} ${2 * r}`} aria-hidden><Symbol item={{ type, w: t.w, h: t.h }} /></svg>
}

export function floorPath(p: Project['stage']): string {
  const w = p.width * 100, h = p.height * 100
  if (p.shape === 'curve') return `M0 0H${w}V${h * 0.88}Q${w / 2} ${h * 1.12} 0 ${h * 0.88}Z`
  if (p.shape === 'thrust') return `M0 0H${w}V${h * 0.72}H${w * 0.66}V${h}H${w * 0.34}V${h * 0.72}H0Z`
  return `M0 0H${w}V${h}H0Z`
}

export interface ArtOpts { px: number; labels: boolean; cables: boolean; grid: boolean; selected?: Set<string>; live?: Map<string, StageItem> }
/** 무대 전체 그림. px는 화면 1픽셀에 해당하는 cm라서 글자 크기가 확대와 상관없이 일정하다. */
export function StageArt({ p, o }: { p: Project; o: ArtOpts }) {
  const { px } = o
  const w = p.stage.width * 100, h = p.stage.height * 100, g = p.stage.grid * 100
  const items = p.items.map((i) => o.live?.get(i.id) ?? i)
  const pos = new Map(items.map((i) => [i.id, i]))
  const fs = 13 * px
  const far = px > 2.2 // 멀리서 볼 때(휴대폰 전체 보기)
  const hidden = far && o.labels ? crowded(items, px, o.selected) : null
  return (
    <g>
      <path d={floorPath(p.stage)} fill="var(--floor)" stroke="var(--floor-line)" strokeWidth={1.5 * px} />
      {o.grid && g / px > 7 && <path d={range(Math.floor(w / g + 0.001) + 1).map((i) => `M${i * g} 0V${h}`).join('') + range(Math.floor(h / g + 0.001) + 1).map((i) => `M0 ${i * g}H${w}`).join('')} stroke="var(--grid)" strokeWidth={0.8 * px} fill="none" />}
      <text x={w / 2} y={h * (p.stage.shape === 'curve' ? 1.0 : 1) + 24 * px} textAnchor="middle" fontSize={fs} fill="var(--sym-text)" opacity="0.75">객석</text>
      {o.cables && p.boxes.map((b) => {
        const to = b.itemId ? pos.get(b.itemId) : null
        if (!to) return null
        const from = [...new Set([...p.channels.filter((c) => c.src.box === b.id && c.src.port != null), ...p.outputs.filter((x) => x.dest.box === b.id && x.dest.port != null)].map((x) => x.itemId))]
        return from.map((id) => {
          const it = id ? pos.get(id) : null
          if (!it || it.id === to.id) return null
          const out = p.outputs.some((x) => x.itemId === id)
          const [x1, y1, x2, y2] = [it.x * 100, it.y * 100, to.x * 100, to.y * 100]
          return <path key={`${b.id}${id}`} d={`M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2 + Math.abs(x1 - x2) * 0.12} ${x2} ${y2}`} fill="none" stroke={out ? 'var(--cable-out)' : 'var(--cable-in)'} strokeWidth={1.6 * px} strokeDasharray={out ? `${5 * px} ${4 * px}` : undefined} opacity="0.75" />
        })
      })}
      {items.map((i) => (
        <g key={i.id} data-item={i.id} data-g={itemType(i.type).group} transform={`translate(${i.x * 100} ${i.y * 100})`} style={{ cursor: o.selected ? (i.locked ? 'default' : 'grab') : undefined }}>
          <g transform={`rotate(${i.rot})`}>
            {o.selected && <rect x={-i.w * 50 - 4 * px} y={-i.h * 50 - 4 * px} width={i.w * 100 + 8 * px} height={i.h * 100 + 8 * px} fill={itemType(i.type).under ? 'none' : 'transparent'} pointerEvents={itemType(i.type).under ? 'stroke' : 'all'} stroke={o.selected.has(i.id) ? 'var(--sel)' : 'none'} strokeWidth={1.8 * px} rx={4 * px} />}
            <Symbol item={i} />
          </g>
          {o.labels && !hidden?.has(i.id) && <Label p={p} i={i} px={px} far={far && !o.selected?.has(i.id)} />}
        </g>
      ))}
    </g>
  )
}
const labelY = (i: StageItem, px: number) => {
  const rad = (i.rot * Math.PI) / 180
  const half = (Math.abs(i.w * Math.sin(rad)) + Math.abs(i.h * Math.cos(rad))) * 50
  return itemType(i.type).under ? -half - 6 * px : half + 14 * px
}
/** 이름끼리 겹치면 뒤의 것을 숨긴다. 연주자와 악기를 먼저 남기고, 확대하면 모두 보인다. */
function crowded(items: StageItem[], px: number, sel?: Set<string>): Set<string> {
  const rank = (i: StageItem) => (sel?.has(i.id) ? 0 : ['연주자', '악기'].includes(itemType(i.type).cat) ? 1 : 2)
  const put: number[][] = [], out = new Set<string>()
  for (const i of [...items].sort((a, b) => rank(a) - rank(b))) {
    const w = [...i.label].reduce((a, c) => a + (c > '\u2fff' ? 11.5 : 7), 0) * px * 0.5
    const x = i.x * 100, y = i.y * 100 + labelY(i, px)
    if (put.some(([a, b, c]) => Math.abs(a - x) < c + w && Math.abs(b - y) < 13 * px)) out.add(i.id)
    else put.push([x, y, w])
  }
  return out
}
function Label({ p, i, px, far }: { p: Project; i: StageItem; px: number; far?: boolean }) {
  const nums = [...p.channels.flatMap((c, n) => (c.itemId === i.id ? [n + 1] : []))]
  const outs = (kind: 'mix' | 'matrix') => p.outputs.filter((o) => o.itemId === i.id && o.kind === kind && o.bus != null).map((o) => o.bus!)
  const run = (l: number[]) => (l.length > 1 && l.at(-1)! - l[0] === l.length - 1 ? `${l[0]}~${l.at(-1)}` : l.join('·'))
  const sub = [nums.length ? `CH ${run(nums)}` : '', outs('mix').length ? `Mix ${run(outs('mix'))}` : '', outs('matrix').length ? `Matrix ${run(outs('matrix'))}` : '', i.person].filter(Boolean).join('  ')
  const y = labelY(i, px)
  const halo = { stroke: 'var(--floor)', strokeWidth: 3 * px, paintOrder: 'stroke' as const, strokeLinejoin: 'round' as const }
  return (
    <g pointerEvents="none" textAnchor="middle">
      <text y={y} fontSize={(far ? 12 : 13) * px} fontWeight="650" fill="var(--sym-text)" {...halo}>{i.label}</text>
      {sub && !far && <text y={y + 14 * px} fontSize={11.5 * px} fill="var(--sym-text)" opacity="0.85" {...halo}>{sub}</text>}
    </g>
  )
}
/** 가만히 보여주기만 하는 배치도(목록·문서·공유용) */
export function StagePicture({ p, width = 900, labels = true, cables = false, grid = false, className }: { p: Project; width?: number; labels?: boolean; cables?: boolean; grid?: boolean; className?: string }) {
  const w = p.stage.width * 100, h = p.stage.height * 100
  const m = Math.max(w, h) * (labels ? 0.05 : 0.02)
  const px = (w + 2 * m) / width
  return <svg className={className} viewBox={`${-m} ${-m} ${w + 2 * m} ${h + 2 * m + (labels ? 14 * px : 0)}`} role="img" aria-label={`${p.name} 배치도`}><StageArt p={p} o={{ px, labels, cables, grid }} /></svg>
}
