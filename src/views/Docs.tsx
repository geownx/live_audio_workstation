import { FileSpreadsheet, Image, Printer } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { findConsole } from '../domain/consoles'
import { buildFlow } from '../domain/flow'
import { chName, pad } from '../domain/ops'
import type { Project } from '../domain/types'
import { pngFrom, svgText } from '../export/svg'
import { tables, toCsv, type Table } from '../export/tables'
import { toXlsx } from '../export/xlsx'
import { edit, toast, useStore } from '../store/store'
import { Btn, download, Empty, Seg } from '../ui/common'
import { StagePicture } from '../ui/symbols'
import { FlowArt } from './Flow'

export function Paper({ p, show, list }: { p: Project; show: Set<string>; list: Table[] }) {
  const flow = useMemo(() => buildFlow(p), [p])
  return (
    <div className="paper" tabIndex={0} role="region" aria-label="문서 미리보기">
      <header>
        <h1>{p.name}</h1>
        <div>{[p.date, p.venue].filter(Boolean).join(' · ')}</div>
        {p.memo && <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{p.memo}</p>}
      </header>
      {show.has('stage') && <section data-k="stage"><h2>무대 배치도</h2><StagePicture p={p} /></section>}
      {list.filter((t) => show.has(t.key)).map((t) => (
        <section key={t.key}>
          <h2>{t.title}</h2>
          <table>
            <thead><tr>{t.cols.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
            <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
        </section>
      ))}
      {show.has('flow') && flow.nodes.length > 0 && <section data-k="flow"><h2>신호 흐름도</h2><FlowArt f={flow} /></section>}
      {show.has('labels') && p.channels.length > 0 && (
        <section><h2>채널 라벨</h2><div className="labels">{p.channels.map((c, i) => <div key={c.id} data-g={c.group}><span>{pad(i + 1)}</span><span>{chName(c)}</span></div>)}</div></section>
      )}
    </div>
  )
}

export function Docs({ p }: { p: Project }) {
  const lib = useStore((s) => s.lib)
  const list = useMemo(() => tables(p, findConsole(lib, p.consoleId)), [p, lib])
  const [tab, setTab] = useState<'doc' | 'pack'>('doc')
  const [off, setOff] = useState<Set<string>>(new Set(['labels']))
  const box = useRef<HTMLDivElement>(null)
  const parts: [string, string][] = list.map((t) => [t.key, t.title])
  if (p.items.length) parts.unshift(['stage', '배치도'])
  if (p.channels.length || p.outputs.length) parts.push(['flow', '신호 흐름도'])
  if (p.channels.length) parts.push(['labels', '채널 라벨'])
  const show = new Set(parts.map(([k]) => k).filter((k) => !off.has(k)))
  const out = list.filter((t) => show.has(t.key))
  const name = `${p.name} ${p.date}`.trim()
  const flip = (k: string) => { const n = new Set(off); if (n.has(k)) n.delete(k); else n.add(k); setOff(n) }
  const pic = async (kind: 'svg' | 'png', what: 'stage' | 'flow' = 'stage') => {
    const el = box.current?.querySelector<SVGSVGElement>(`.paper section[data-k=${what}] svg`)
    if (!el) return
    const s = svgText(el)
    try { download(`${name} ${what === 'flow' ? '흐름도' : '배치도'}.${kind}`, kind === 'svg' ? new Blob([s], { type: 'image/svg+xml' }) : await pngFrom(s, 2400)) } catch { toast('그림을 만들지 못했습니다. 다시 시도해 주세요.') }
  }
  if (!parts.length) return <div className="view"><Empty title="아직 문서로 만들 내용이 없습니다"><p>배치도나 입력 리스트를 채우면 여기서 인쇄하고 파일로 받을 수 있습니다.</p></Empty></div>
  return (
    <div className="view">
      <div className="head"><h1>문서</h1><Seg label="문서 종류" value={tab} onValue={setTab} options={[['doc', '인쇄·파일'], ['pack', '짐 싸기']]} /></div>
      {tab === 'pack' ? <Pack p={p} rows={list.find((t) => t.key === 'pack')?.rows ?? []} /> : (
        <div className="stack">
          <div className="row">{parts.map(([k, v]) => <button type="button" className="chip" key={k} aria-pressed={!off.has(k)} onClick={() => flip(k)}>{v}</button>)}</div>
          <div className="row">
            <Btn kind="pri" disabled={!show.size} onClick={() => print()}><Printer />인쇄·PDF</Btn>
            <Btn disabled={!out.length} onClick={() => download(`${name}.xlsx`, new Blob([toXlsx(out)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))}><FileSpreadsheet />엑셀</Btn>
            <select aria-label="CSV로 받기" style={{ width: 'auto' }} value="" onChange={(e) => { const t = list.find((x) => x.key === e.target.value); if (t) download(`${name} ${t.title}.csv`, toCsv(t), 'text/csv;charset=utf-8') }}>
              <option value="" disabled>CSV 받기</option>{list.map((t) => <option key={t.key} value={t.key}>{t.title}</option>)}
            </select>
            {show.has('stage') && <><Btn onClick={() => void pic('png')}><Image />배치도 PNG</Btn><Btn onClick={() => void pic('svg')}>배치도 SVG</Btn></>}
            {show.has('flow') && <><Btn onClick={() => void pic('png', 'flow')}><Image />흐름도 PNG</Btn><Btn onClick={() => void pic('svg', 'flow')}>흐름도 SVG</Btn></>}
          </div>
          <small>PDF는 인쇄 창에서 'PDF로 저장'을 고르면 됩니다.</small>
          <div ref={box} style={{ maxWidth: 1000 }}><Paper p={p} show={show} list={list} /></div>
          {createPortal(<div id="print"><Paper p={p} show={show} list={list} /></div>, document.body)}
        </div>
      )}
    </div>
  )
}
function Pack({ p, rows }: { p: Project; rows: (string | number)[][] }) {
  if (!rows.length) return <p className="small">입력 리스트를 채우면 필요한 마이크와 케이블이 여기에 나옵니다.</p>
  return (
    <div className="narrow stack">
      <p className="small">{rows.filter((r) => r[3]).length} / {rows.length} 챙겼습니다.</p>
      <div className="menu">{rows.map((r) => {
        const k = `${r[0]}/${r[1]}`
        return (
          <label key={k} className="row nowrap" style={{ minHeight: 48 }}>
            <input type="checkbox" checked={!!p.packed[k]} onChange={(e) => { const on = e.target.checked; edit((x) => ({ ...x, packed: { ...x.packed, [k]: on } })) }} />
            <span className="grow" style={{ textDecoration: p.packed[k] ? 'line-through' : undefined }}>{r[1]} <small>{r[0]}</small></span><b>{r[2]}개</b>
          </label>
        )
      })}</div>
    </div>
  )
}
