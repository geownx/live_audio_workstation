import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { useState } from 'react'
import { GROUPS, OUT_KINDS, OUT_USES } from '../domain/catalog'
import { mixKey } from '../domain/flow'
import { chName, makeOutput, moveOutput, numberBuses, portLabel } from '../domain/ops'
import type { Output, Project } from '../domain/types'
import { edit } from '../store/store'
import { Btn, cx, Empty, IconBtn, Seg, Sheet, usePhone } from '../ui/common'
import { OutputForm, PortButton } from '../ui/forms'
import { pmOnly } from '../domain/pmix'
import { PmView } from './PmView'

const LEVEL = ['', '작게', '보통', '크게']
export const heads = <T extends { side: string | null }>(l: T[]) => l.filter((x) => x.side !== 'R')
export const busName = (p: Project, o: Output) => {
  const n = o.pair ? p.outputs.filter((x) => x.pair === o.pair).map((x) => x.bus) : [o.bus]
  return n[0] == null ? OUT_KINDS[o.kind] : `${OUT_KINDS[o.kind]} ${n.join('/')}`
}
export function Outputs({ p }: { p: Project }) {
  const [tab, setTab] = useState<'list' | 'mix' | 'pm'>('list')
  const [open, setOpen] = useState<string | null>(null)
  const phone = usePhone()
  const cur = p.outputs.find((o) => o.id === open)
  const add = () => { const o = makeOutput({ name: '새 출력' }); edit((q) => numberBuses({ ...q, outputs: [...q.outputs, o] })); setOpen(o.id) }
  return (
    <div className="view">
      <div className="head"><h1>출력</h1>
        <Seg label="보기" value={tab} onValue={setTab} options={[['list', '출력 목록'], ['mix', 'Monitor Mix'], ['pm', 'P16·Aviom']]} />
        {tab === 'list' && <Btn kind="pri" onClick={add}><Plus />출력</Btn>}
      </div>
      {tab === 'mix' ? <MixSheet p={p} /> : tab === 'pm' ? <PmView p={p} /> : !p.outputs.length ? <Empty title="아직 출력이 없습니다"><p>Main 스피커, Wedge, In-Ear, 방송으로 나가는 소리를 여기에 적습니다.</p></Empty> : phone ? (
        <div className="cards">{heads(p.outputs).map((o) => (
          <button type="button" key={o.id} className="crow" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }} onClick={() => setOpen(o.id)}>
            <span><b>{o.name || '이름 없음'}{o.pair && ' L/R'}</b><small>{busName(p, o)} · {OUT_USES[o.use]}</small></span>
            <span className={cx('chip', o.dest.port == null && !pmOnly(p, o) && 'empty-port')}>{pmOnly(p, o) ? 'P16·Aviom' : portLabel(p, o.dest)}</span>
          </button>
        ))}</div>
      ) : (
        <div className="tablewrap"><table><thead><tr><th>이름</th><th>Bus</th><th>쓰임</th><th>출력 포트</th><th>메모</th><th /></tr></thead>
          <tbody>{p.outputs.map((o) => (
            <tr key={o.id}>
              <td><button type="button" style={{ fontWeight: 620, minHeight: 36 }} onClick={() => setOpen(o.id)}>{chName(o)}</button></td>
              <td>{OUT_KINDS[o.kind]}{o.bus ? ` ${o.bus}` : ''}</td><td>{OUT_USES[o.use]}</td><td><PortButton p={p} dir="out" item={o} /></td><td className="small">{o.notes}</td>
              <td><span className="row nowrap" style={{ gap: 0, justifyContent: 'end' }}><IconBtn label={`${chName(o)} 위로`} onClick={() => edit((q) => moveOutput(q, o.id, -1))}><ArrowUp /></IconBtn><IconBtn label={`${chName(o)} 아래로`} onClick={() => edit((q) => moveOutput(q, o.id, 1))}><ArrowDown /></IconBtn></span></td>
            </tr>))}</tbody></table></div>
      )}
      {cur && <Sheet title={cur.name || '출력'} onClose={() => setOpen(null)} foot={<Btn kind="pri" onClick={() => setOpen(null)}>완료</Btn>}><OutputForm key={cur.id} p={p} id={cur.id} onGone={() => setOpen(null)} /></Sheet>}
    </div>
  )
}

function MixSheet({ p }: { p: Project }) {
  const mons = heads(p.outputs).filter((o) => o.kind === 'mix')
  const chs = heads(p.channels)
  const phone = usePhone()
  const [one, setOne] = useState(mons[0]?.id ?? '')
  if (!mons.length || !chs.length) return <Empty title="Monitor Mix를 만들 수 없습니다"><p>입력 채널과 Wedge·In-Ear 출력이 하나 이상 있어야 합니다.</p></Empty>
  const cycle = (o: string, c: string) => edit((q) => { const k = mixKey(q, c); const m = { ...(q.mix[o] ?? {}) }; const v = ((m[k] ?? 0) + 1) % 4; if (v) m[k] = v; else delete m[k]; return { ...q, mix: { ...q.mix, [o]: m } } })
  const cur = mons.find((o) => o.id === one) ?? mons[0]
  const shown = phone ? [cur] : mons
  return (
    <div className="stack">
      <p className="small">연주자가 듣고 싶은 소리를 칸을 눌러 정합니다. 누를 때마다 작게, 보통, 크게, 없음 순서로 바뀝니다.</p>
      {phone && <Seg label="Monitor" value={cur.id} onValue={setOne} options={mons.map((o) => [o.id, o.name])} />}
      <div className="tablewrap"><table className="mixtable" style={{ width: 'auto', minWidth: phone ? '100%' : undefined }}>
        <thead><tr><th>채널</th>{shown.map((o) => <th key={o.id}>{o.name}<br />{busName(p, o)}</th>)}</tr></thead>
        <tbody>{chs.map((c) => (
          <tr key={c.id}><td><span className="row nowrap"><i style={{ width: 5, height: 24, borderRadius: 2, background: 'var(--g)' }} data-g={c.group} title={GROUPS[c.group]} />{c.name}</span></td>
            {shown.map((o) => { const v = p.mix[o.id]?.[c.id] ?? 0; return <td key={o.id}><button type="button" data-g={c.group} data-v={v} className="mixcell" aria-label={`${o.name}에 ${c.name}: ${LEVEL[v] || '없음'}`} onClick={() => cycle(o.id, c.id)}>{LEVEL[v] || '·'}</button></td> })}</tr>
        ))}</tbody></table></div>
    </div>
  )
}
