import { useMemo, useState } from 'react'
import { buildFlow, COLS, trace, type Flow, type FlowNode } from '../domain/flow'
import { pad } from '../domain/ops'
import type { Project } from '../domain/types'
import { Btn, Empty } from '../ui/common'
import { go, link } from '../ui/route'

const W = 136, H = 44, GX = 46, GY = 8, TOP = 30
/** 한글은 두 칸으로 세어 상자 폭에 맞춰 자른다 */
const fit = (s: string, n: number) => {
  let w = 0, o = ''
  for (const c of s) { w += c > '\u2fff' ? 2 : 1.1; if (w > n) return `${o.trimEnd()}…`; o += c }
  return o
}
const FW = 6 * W + 5 * GX + 2
/** 흐름도 그림. onPick이 없으면 문서용 그림이다. */
export function FlowArt({ f, hit = null, dca = false, sel = null, onPick }: { f: Flow; hit?: Set<string> | null; dca?: boolean; sel?: string | null; onPick?: (n: FlowNode) => void }) {
  const pos = useMemo(() => { const n = [0, 0, 0, 0, 0, 0]; return new Map(f.nodes.map((x) => [x.id, { x: x.col * (W + GX), y: TOP + n[x.col]++ * (H + GY) }])) }, [f])
  const h = Math.max(...[...pos.values()].map((v) => v.y)) + H + 6
  return (
    <svg className="flowart" viewBox={`-2 0 ${FW + 4} ${h}`} width={FW + 4} height={h} role={onPick ? 'group' : 'img'} aria-label="신호 흐름도">
      {COLS.map((c, i) => <text key={c} x={i * (W + GX) + 2} y={16} fontSize="13" fontWeight="600" fill="var(--dim)">{c}</text>)}
      {f.edges.map((e, i) => {
        const a = pos.get(e.from), b = pos.get(e.to)
        if (!a || !b || (hit && !(!dca && hit.has(e.from) && hit.has(e.to)))) return null
        const x1 = a.x + W, y1 = a.y + H / 2, y2 = b.y + H / 2
        // Main에서 Sub·Matrix로 가는 선은 같은 줄 안에서 오른쪽으로 돌아 나온다
        const d = a.x === b.x ? `M${x1} ${y1}C${x1 + 26} ${y1} ${x1 + 26} ${y2} ${x1} ${y2}` : `M${x1} ${y1}C${x1 + GX * 0.6} ${y1} ${b.x - GX * 0.6} ${y2} ${b.x} ${y2}`
        return <path key={i} d={d} fill="none" stroke={hit ? 'var(--ink)' : 'var(--dim)'} strokeOpacity={hit ? 0.9 : e.kind === 'internal' ? 0.28 : 0.6} strokeWidth={e.kind === 'digital' ? 2.6 : 1.3} strokeDasharray={e.kind === 'internal' ? '4 4' : undefined} />
      })}
      {f.nodes.map((n) => {
        const v = pos.get(n.id)!
        return (
          <g key={n.id} className={hit && !hit.has(n.id) ? 'node faded' : 'node'} transform={`translate(${v.x} ${v.y})`} data-g={n.group} {...(onPick && { role: 'button', tabIndex: 0, 'aria-pressed': sel === n.id, onClick: () => onPick(n), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(n) } } })}
            aria-label={`${COLS[n.col]} ${n.title} ${n.sub}${n.bad ? ', 확인 필요' : ''}`}>
            <rect width={W} height={H} rx={8} stroke={n.bad ? 'var(--err)' : sel === n.id ? 'var(--sel)' : onPick ? 'none' : 'var(--line)'} strokeWidth={2} />
            {n.group && <path d={`M2 7v${H - 14}`} strokeWidth={4} strokeLinecap="round" style={{ stroke: 'var(--g)' }} />}
            <text x={12} y={18} fontSize="13" fontWeight="650" fill={n.bad ? 'var(--err)' : 'var(--ink)'}>{n.bad ? '! ' : ''}{fit(n.title, 17)}</text>
            <text x={12} y={34} fontSize="12" fill="var(--dim)">{fit(n.sub, 19)}</text>
          </g>
        )
      })}
    </svg>
  )
}
export function FlowView({ p }: { p: Project }) {
  const f = useMemo(() => buildFlow(p), [p])
  const [sel, setSel] = useState<string | null>(null)
  const [dca, setDca] = useState<number | null>(null)
  const hit = useMemo(() => {
    if (dca != null) return new Set(f.dcas.find((d) => d.n === dca)?.channels.map((c) => `c-${c}`))
    return sel && f.nodes.some((n) => n.id === sel) ? trace(f, sel) : null
  }, [f, sel, dca])
  if (!f.nodes.length) return <div className="view"><Empty title="아직 그릴 신호가 없습니다"><p>입력 리스트와 출력을 채우면 소스에서 스피커까지 이어지는 길을 그려 드립니다.</p><Btn onClick={() => go(link(p.id, 'inputs'))}>입력 리스트로 가기</Btn></Empty></div>
  const node = f.nodes.find((n) => n.id === sel)
  const pick = (n: FlowNode) => { setDca(null); setSel(sel === n.id ? null : n.id) }
  return (
    <div className="view">
      <div className="head"><h1>신호 흐름도</h1>
        {node?.ref && <Btn onClick={() => go(link(p.id, node.ref!.type === 'ch' ? 'inputs' : 'outputs'))}>{node.ref.type === 'ch' ? '입력' : '출력'}에서 고치기</Btn>}
        {(sel || dca != null) && <Btn onClick={() => { setSel(null); setDca(null) }}>전체 보기</Btn>}
      </div>
      <p className="small" style={{ margin: '-8px 0 12px' }}>상자를 누르면 이어진 신호만 보입니다. 가는 선은 Analog, 굵은 선은 Digital, 점선은 콘솔 안에서 보내는 신호입니다.</p>
      {f.dcas.length > 0 && (
        <div className="row" style={{ marginBottom: 12 }}>
          {f.dcas.map((d) => <button type="button" className="chip" key={d.n} aria-pressed={dca === d.n} onClick={() => { setSel(null); setDca(dca === d.n ? null : d.n) }}>DCA {d.n} · {d.channels.length}채널</button>)}
          <small>{dca != null ? f.dcas.find((d) => d.n === dca)?.channels.map((c) => `CH ${pad(p.channels.findIndex((x) => x.id === c) + 1)}`).join(', ') : 'DCA는 소리가 지나가는 길이 아니라 함께 조절하는 손잡이라 따로 표시합니다.'}</small>
        </div>
      )}
      <div className="flow"><FlowArt f={f} hit={hit} dca={dca != null} sel={sel} onPick={pick} /></div>
    </div>
  )
}
