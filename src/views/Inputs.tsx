import { ArrowDown, ArrowUp, ChevronRight, Plus, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { GROUPS, PHANTOMS } from '../domain/catalog'
import { chName, makeChannel, moveChannel, pad, patchChannel, portLabel, removeChannels, toggleStereo } from '../domain/ops'
import type { Channel, Group, Phantom, Project } from '../domain/types'
import { edit, toast, undo, useStore } from '../store/store'
import { Btn, cx, Empty, GroupTag, IconBtn, Sheet, Text, useMedia, usePhone } from '../ui/common'
import { ChannelForm, MicList, PortButton, setMic } from '../ui/forms'
import { go, link } from '../ui/route'
import type { Issue } from '../domain/checks'

const next: Record<Phantom, Phantom> = { on: 'off', off: 'on', check: 'on' }
export function Inputs({ p, issues }: { p: Project; issues: Issue[] }) {
  const gear = useStore((s) => s.lib.gear)
  const [open, setOpen] = useState<string | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const phone = usePhone()
  const wide = useMedia('(min-width: 1360px)')
  useEffect(() => { setSel((s) => new Set([...s].filter((i) => p.channels.some((c) => c.id === i)))) }, [p.channels])
  const bad = new Set(issues.filter((i) => i.level === 'error' && i.area === 'in').flatMap((i) => i.refs))
  const rows = p.channels.map((c, i) => ({ c, n: i + 1 })).filter(({ c }) => !q || `${chName(c)} ${c.mic} ${GROUPS[c.group]} ${portLabel(p, c.src)} ${c.notes}`.toLowerCase().includes(q.trim().toLowerCase()))
  const add = () => { const c = makeChannel({ name: '' }); edit((x) => ({ ...x, channels: [...x.channels, c] })); setOpen(c.id) }
  const bulk = (patch: Partial<Channel>) => edit((x) => [...sel].reduce((y, id) => patchChannel(y, id, patch), x))
  const cur = p.channels.find((c) => c.id === open)
  const move = cur && <span className="row nowrap" style={{ marginRight: 'auto' }}><IconBtn label="위로" onClick={() => edit((x) => moveChannel(x, cur.id, -1))}><ArrowUp /></IconBtn><IconBtn label="아래로" onClick={() => edit((x) => moveChannel(x, cur.id, 1))}><ArrowDown /></IconBtn><small>{pad(p.channels.indexOf(cur) + 1)}번</small></span>
  const list = (
    <div className="view">
      <div className="head"><h1>입력 리스트</h1>
        {p.channels.length > 0 && <input type="search" style={{ width: phone ? '100%' : 200, order: phone ? 3 : 0 }} aria-label="채널 찾기" placeholder="채널 찾기" value={q} onChange={(e) => setQ(e.target.value)} />}
        <Btn kind="pri" onClick={add}><Plus />채널</Btn>
      </div>
      {!p.channels.length && <Empty title="아직 채널이 없습니다"><p>배치도에 놓은 장비에서 한 번에 만들거나 하나씩 추가하세요.</p><Btn onClick={() => go(link(p.id, 'stage'))}>배치도로 가기</Btn></Empty>}
      {phone ? (
        <div className="cards">{rows.map(({ c, n }) => (
          <button type="button" key={c.id} className="crow" onClick={() => setOpen(c.id)}>
            <GroupTag g={c.group}>{pad(n)}</GroupTag>
            <span><b>{chName(c)}</b><small>{[c.mic || '마이크 미정', c.phantom === 'on' ? '48V' : c.phantom === 'check' ? '48V 확인' : ''].filter(Boolean).join(' · ')}</small></span>
            <span className={cx('chip', c.src.port == null && 'empty-port', bad.has(c.id) && 'err')}>{portLabel(p, c.src)}</span>
          </button>
        ))}</div>
      ) : rows.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr>
            <th style={{ width: 34 }}><input type="checkbox" aria-label="모두 고르기" checked={sel.size > 0 && sel.size === p.channels.length} onChange={(e) => setSel(new Set(e.target.checked ? p.channels.map((c) => c.id) : []))} /></th>
            <th>번호</th><th>이름</th><th>마이크·DI</th><th>48V</th><th>포트</th><th>DCA</th><th>스탠드</th><th>메모</th><th /></tr></thead>
          <tbody>{rows.map(({ c, n }) => (
            <tr key={c.id} className={cx((sel.has(c.id) || open === c.id) && 'sel', bad.has(c.id) && 'bad')}>
              <td><input type="checkbox" aria-label={`${chName(c)} 고르기`} checked={sel.has(c.id)} onChange={(e) => { const s = new Set(sel); if (e.target.checked) s.add(c.id); else s.delete(c.id); setSel(s) }} /></td>
              <td><GroupTag g={c.group}>{pad(n)}</GroupTag></td>
              <td style={{ minWidth: 130 }}><span className="row nowrap" style={{ gap: 2 }}><Text aria-label={`${pad(n)}번 이름`} value={c.name} placeholder="이름" onValue={(name) => edit((x) => patchChannel(x, c.id, { name }), `name-${c.id}`)} />{c.side && <b className="small">{c.side}</b>}</span></td>
              <td style={{ minWidth: 170 }}><Text aria-label={`${pad(n)}번 마이크`} list="mics" value={c.mic} placeholder="마이크·DI" onValue={(v) => setMic(c.id, v, gear)} /></td>
              <td><button type="button" className={cx('chip pv', c.phantom === 'on' && 'on', c.phantom === 'off' && 'dimmed', c.phantom === 'check' && 'warn')} onClick={() => edit((x) => patchChannel(x, c.id, { phantom: next[c.phantom] }))}>{c.phantom === 'check' ? '확인' : PHANTOMS[c.phantom]}</button></td>
              <td><PortButton p={p} dir="in" item={c} /></td>
              <td className="small">{c.dcas.join(', ')}</td>
              <td style={{ minWidth: 110 }}><Text aria-label={`${pad(n)}번 스탠드`} value={c.stand} onValue={(stand) => edit((x) => patchChannel(x, c.id, { stand }), `stand-${c.id}`)} /></td>
              <td style={{ minWidth: 120 }}><Text aria-label={`${pad(n)}번 메모`} value={c.notes} onValue={(notes) => edit((x) => patchChannel(x, c.id, { notes }), `notes-${c.id}`)} /></td>
              <td><IconBtn label={`${chName(c)} 자세히`} aria-pressed={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>{wide ? <ChevronRight /> : <SlidersHorizontal />}</IconBtn></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {q && !rows.length && <p className="small">'{q}'에 맞는 채널이 없습니다.</p>}
      {sel.size > 0 && !phone && (
        <div className="bulk"><b>{sel.size}개</b>
          <select aria-label="종류 바꾸기" value="" onChange={(e) => bulk({ group: e.target.value as Group })}><option value="" disabled>종류</option>{Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select aria-label="48V 바꾸기" value="" onChange={(e) => bulk({ phantom: e.target.value as Phantom })}><option value="" disabled>48V</option>{Object.entries(PHANTOMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select aria-label="DCA 넣기" value="" onChange={(e) => { const n = Number(e.target.value); edit((x) => [...sel].reduce((y, id) => { const c = y.channels.find((z) => z.id === id); return c ? patchChannel(y, id, { dcas: n ? [...new Set([...c.dcas, n])].sort((a, b) => a - b) : [] }) : y }, x)) }}><option value="" disabled>DCA</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>DCA {n} 넣기</option>)}<option value="0">DCA 비우기</option></select>
          <Btn onClick={() => bulk({ main: true })}>Main 켬</Btn><Btn onClick={() => bulk({ main: false })}>Main 끔</Btn>
          {sel.size === 1 && <Btn onClick={() => edit((x) => toggleStereo(x, [...sel][0]))}>Stereo 전환</Btn>}
          <Btn onClick={() => { const n = sel.size; edit((x) => removeChannels(x, [...sel])); toast(`채널 ${n}개를 지웠습니다.`, undo) }}>삭제</Btn>
          <Btn kind="ghost" onClick={() => setSel(new Set())}>선택 해제</Btn>
        </div>
      )}
      <MicList />
    </div>
  )
  if (wide && cur) return <div className="split">{list}<aside className="side"><div className="row nowrap"><h2 className="grow">{chName(cur)}</h2>{move}</div><ChannelForm key={cur.id} p={p} id={cur.id} onGone={() => setOpen(null)} /></aside></div>
  return <>{list}{cur && !wide && <Sheet title={chName(cur)} onClose={() => setOpen(null)} foot={<>{move}<Btn kind="pri" onClick={() => setOpen(null)}>완료</Btn></>}><ChannelForm key={cur.id} p={p} id={cur.id} onGone={() => setOpen(null)} /></Sheet>}</>
}
