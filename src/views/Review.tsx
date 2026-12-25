import { CircleAlert, Info, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { LEVELS, type Issue, type Level } from '../domain/checks'
import { diffChannels, diffItems, diffOutputs, type DiffRow } from '../domain/diff'
import { baselineOf } from '../domain/ops'
import type { Baseline, Project } from '../domain/types'
import { edit, toast, undo, useStore } from '../store/store'
import { Btn, Empty, Seg } from '../ui/common'
import { link } from '../ui/route'

const ICON: Record<Level, React.ReactNode> = { error: <CircleAlert className="err" />, warn: <TriangleAlert className="warn" />, info: <Info /> }
const TO: Record<Issue['area'], [string, string]> = { in: ['inputs', '입력'], out: ['outputs', '출력'], box: ['patch', 'Patch'], console: ['consoles', '콘솔'], stage: ['stage', '배치도'], gear: ['gear', '장비'] }

export function Review({ p, issues }: { p: Project; issues: Issue[] }) {
  const [tab, setTab] = useState<'check' | 'diff'>('check')
  return (
    <div className="view"><div className="narrow stack" style={{ maxWidth: 820 }}>
      <div className="head" style={{ margin: 0 }}><h1>점검</h1><Seg label="점검 종류" value={tab} onValue={setTab} options={[['check', '오류 검사'], ['diff', '지난번과 비교']]} /></div>
      {tab === 'check' ? <Checks p={p} issues={issues} /> : <Compare p={p} />}
    </div></div>
  )
}
function Checks({ p, issues }: { p: Project; issues: Issue[] }) {
  if (!issues.length) return <Empty title="걸리는 것이 없습니다"><p>포트 중복, 48V, 콘솔 채널 수, 장비 수량을 확인했습니다. 실제 배선은 Line Check에서 확인하세요.</p></Empty>
  return <>{(['error', 'warn', 'info'] as Level[]).map((l) => {
    const list = issues.filter((i) => i.level === l)
    return list.length > 0 && (
      <section key={l}><h2>{LEVELS[l]} {list.length}</h2>
        {list.map((i) => (
          <div key={i.id} className="issue">{ICON[l]}<div className="grow"><b>{i.text}</b>{i.fix && <><br /><small>{i.fix}</small></>}</div><a className="btn plain" href={link(p.id, TO[i.area][0])}>{TO[i.area][1]}</a></div>
        ))}
      </section>
    )
  })}</>
}
function Compare({ p }: { p: Project }) {
  const projects = useStore((s) => s.projects)
  const others = Object.values(projects).filter((x) => x.id !== p.id).sort((a, b) => b.updatedAt - a.updatedAt)
  const [id, setId] = useState('base')
  const other = id === 'base' ? null : projects[id]
  const r = useMemo(() => {
    const a: Baseline | null = id === 'base' ? p.base : other ? baselineOf(other) : null
    const b = baselineOf(p)
    return a && { ch: diffChannels(a, b), out: diffOutputs(a, b), it: diffItems(a, b) }
  }, [id, other, p])
  const n = r ? r.ch.length + r.out.length + r.it.added.length + r.it.removed.length + r.it.moved.length : 0
  const save = () => { edit((x) => ({ ...x, base: baselineOf(x) })); setId('base'); toast('지금 상태를 비교 기준으로 저장했습니다.', undo) }
  return (
    <>
      <div className="row">
        <select aria-label="비교할 것" style={{ width: 'auto', maxWidth: '100%' }} value={id} onChange={(e) => setId(e.target.value)}>
          <option value="base">{p.base ? `기준: ${p.base.name} ${p.base.date}` : '기준 없음'}</option>
          {others.map((o) => <option key={o.id} value={o.id}>{o.name} {o.date}</option>)}
        </select>
        <Btn onClick={save}>지금을 기준으로 저장</Btn>
      </div>
      {!r && <p>비교할 기준이 없습니다. 지금 상태를 기준으로 저장하거나 다른 프로젝트를 고르세요. 프로젝트를 복제하면 원본이 자동으로 기준이 됩니다.</p>}
      {r && !n && <p>바뀐 것이 없습니다.</p>}
      {r && n > 0 && <>
        <Rows title="입력" list={r.ch} /><Rows title="출력" list={r.out} />
        {r.it.added.length + r.it.removed.length + r.it.moved.length > 0 && (
          <section><h2>배치도</h2>
            {r.it.added.length > 0 && <p><b className="ok">추가</b> {r.it.added.join(', ')}</p>}
            {r.it.removed.length > 0 && <p><b className="err">뺌</b> {r.it.removed.join(', ')}</p>}
            {r.it.moved.length > 0 && <p><b className="warn">옮김</b> {r.it.moved.join(', ')}</p>}
          </section>
        )}
      </>}
    </>
  )
}
const KIND = { add: ['ok', '추가'], del: ['err', '뺌'], mod: ['warn', '변경'] } as const
function Rows({ title, list }: { title: string; list: DiffRow[] }) {
  if (!list.length) return null
  return (
    <section><h2>{title} {list.length}</h2>
      {list.map((d) => (
        <div key={d.id + d.kind} className="issue"><b className={KIND[d.kind][0]} style={{ width: 34 }}>{KIND[d.kind][1]}</b>
          <div className="grow"><b>{d.name}</b>{d.changes.map((c) => <div key={c.field} className="small">{c.field}: {c.from} → <span style={{ color: 'var(--ink)' }}>{c.to}</span></div>)}</div></div>
      ))}
    </section>
  )
}
