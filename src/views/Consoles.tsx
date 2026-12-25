import { josa } from '../domain/josa'
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { allConsoles, SPEC_FIELDS, SPEC_STATUS, type ConsoleModel, type SpecKey } from '../domain/consoles'
import { uid } from '../domain/ops'
import type { Project } from '../domain/types'
import { edit, editLibrary, toast, useStore } from '../store/store'
import { Btn, cx, Field, Sheet, Text } from '../ui/common'

const nameOf = (m: ConsoleModel) => `${m.maker} ${m.model}`.trim()
export function Consoles({ p }: { p: Project | null }) {
  const lib = useStore((s) => s.lib)
  const all = useMemo(() => allConsoles(lib), [lib])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string[]>(() => (p?.consoleId ? [p.consoleId] : []))
  const [fix, setFix] = useState<{ m: ConsoleModel; k: SpecKey } | null>(null)
  const [adding, setAdding] = useState(false)
  const t = q.trim().toLowerCase()
  const list = all.filter((m) => !t || nameOf(m).toLowerCase().includes(t))
  const show = sel.map((id) => all.find((m) => m.id === id)).filter((m): m is ConsoleModel => !!m)
  const flip = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length === 3 ? [...s.slice(1), id] : [...s, id]))
  const drop = (m: ConsoleModel) => {
    editLibrary((l) => ({ ...l, consoles: l.consoles.filter((c) => c.id !== m.id) }))
    if (p?.consoleId === m.id) edit((x) => ({ ...x, consoleId: null }))
    toast(`${josa(`'${nameOf(m)}'`, '을/를')} 지웠습니다.`)
  }
  return (
    <div className="view">
      <div className="head"><h1>콘솔</h1><input type="search" style={{ width: 200 }} aria-label="콘솔 찾기" placeholder="콘솔 찾기" value={q} onChange={(e) => setQ(e.target.value)} /><Btn onClick={() => setAdding(true)}><Plus />직접 추가</Btn></div>
      <p className="small" style={{ margin: '-8px 0 12px' }}>세 대까지 골라 나란히 비교할 수 있습니다. 사양은 검색으로 찾은 제조사 자료에서 옮겼으니, 중요한 결정 전에는 원문을 확인해 주세요.</p>
      <div className="row" style={{ marginBottom: 18 }}>{list.map((m) => <button type="button" key={m.id} className="chip" aria-pressed={sel.includes(m.id)} onClick={() => flip(m.id)}>{nameOf(m)}</button>)}{!list.length && <small>맞는 콘솔이 없습니다. '직접 추가'로 넣을 수 있습니다.</small>}</div>
      {!show.length ? <p>위에서 콘솔을 고르면 사양이 나옵니다.</p> : (
        <div className="tablewrap"><table className="specs" style={{ maxWidth: 260 + show.length * 300 }}>
          <thead><tr><th style={{ width: 150 }}>항목</th>{show.map((m) => <th key={m.id}><b>{nameOf(m)}</b></th>)}</tr></thead>
          <tbody>
            {p && <tr><td className="small">이 프로젝트</td>{show.map((m) => <td key={m.id}>{p.consoleId === m.id ? <span className="row"><b className="ok">사용 중</b><Btn kind="ghost" onClick={() => edit((x) => ({ ...x, consoleId: null }))}>빼기</Btn></span> : <Btn onClick={() => edit((x) => ({ ...x, consoleId: m.id }))}>이 콘솔 쓰기</Btn>}</td>)}</tr>}
            <tr><td className="small">판매 상태</td>{show.map((m) => <td key={m.id}>{m.status}</td>)}</tr>
            {SPEC_FIELDS.map(([k, label]) => (
              <tr key={k}><td className="small">{label}</td>{show.map((m) => {
                const s = m.specs[k]
                return (
                  <td key={m.id}><button type="button" className="spec" aria-label={`${nameOf(m)} ${label} 고치기`} onClick={() => setFix({ m, k })}>
                    <b className={cx(s.v == null && 'warn')}>{s.v ?? '미확인'}</b> {s.v != null && <small>{SPEC_STATUS[s.s]}</small>}<Pencil size={14} />{s.note && <small className="nt">{s.note}</small>}
                  </button></td>
                )
              })}</tr>
            ))}
            <tr><td className="small">출처</td>{show.map((m) => <td key={m.id}>{m.sources.map((s) => <a key={s.url} className="src" href={s.url} target="_blank" rel="noreferrer">{s.title}<ExternalLink size={14} /></a>)}{m.checked && <small>확인한 날 {m.checked}</small>}{m.custom && <Btn kind="ghost" onClick={() => drop(m)}><Trash2 />콘솔 삭제</Btn>}</td>)}</tr>
          </tbody>
        </table></div>
      )}
      {fix && <Fix {...fix} onClose={() => setFix(null)} />}
      {adding && <Add onClose={() => setAdding(false)} onAdd={(id) => { setAdding(false); flip(id) }} />}
    </div>
  )
}
function Fix({ m, k, onClose }: { m: ConsoleModel; k: SpecKey; onClose: () => void }) {
  const ed = useStore((s) => s.lib.consoleEdits[m.id]?.[k])
  const [v, setV] = useState(m.specs[k].v ?? '')
  const label = SPEC_FIELDS.find((f) => f[0] === k)![1]
  const save = (to: string | null) => {
    editLibrary((l) => {
      const mine = { ...l.consoleEdits[m.id] }
      const old = mine[k]
      if (to === null) delete mine[k]
      else mine[k] = { v: to.trim(), at: Date.now(), history: [...(old?.history ?? []), { v: old?.v ?? m.specs[k].v ?? '', at: old?.at ?? 0 }].slice(-20) }
      return { ...l, consoleEdits: { ...l.consoleEdits, [m.id]: mine } }
    })
    onClose()
  }
  return (
    <Sheet title={`${nameOf(m)}: ${label}`} onClose={onClose} foot={<>{ed && <Btn onClick={() => save(null)}>처음 값으로</Btn>}<Btn kind="pri" onClick={() => save(v)}>저장</Btn></>}>
      <Field label="값" hint="숫자로 시작하면 오류 검사에서 한도로 씁니다. 모르면 비워 두세요.">{(i) => <Text id={i} data-focus value={v} onValue={setV} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) save(v) }} />}</Field>
      {ed && ed.history.length > 0 && <div><span className="lab">고친 기록</span>{[...ed.history].reverse().map((h, i) => <div key={i} className="small">{h.at ? new Date(h.at).toLocaleString('ko-KR') : '처음 값'}: {h.v || '미확인'}</div>)}</div>}
    </Sheet>
  )
}
function Add({ onClose, onAdd }: { onClose: () => void; onAdd: (id: string) => void }) {
  const [maker, setMaker] = useState('')
  const [model, setModel] = useState('')
  const save = () => { if (!model.trim()) return; const id = uid(); editLibrary((l) => ({ ...l, consoles: [...l.consoles, { id, maker: maker.trim(), model: model.trim() }] })); onAdd(id) }
  return (
    <Sheet title="콘솔 직접 추가" onClose={onClose} foot={<Btn kind="pri" disabled={!model.trim()} onClick={save}>추가</Btn>}>
      <Field label="제조사">{(i) => <Text id={i} data-focus value={maker} onValue={setMaker} />}</Field>
      <Field label="모델">{(i) => <Text id={i} value={model} onValue={setModel} />}</Field>
      <small>추가한 뒤 항목을 눌러 사양을 채우세요.</small>
    </Sheet>
  )
}
