import { ArrowDown, ArrowUp, Copy, MonitorPlay, Plus, SlidersVertical, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { beatMs, fmt } from '../domain/calc'
import { mates, uid } from '../domain/ops'
import type { Project, Song } from '../domain/types'
import { setNow, useNow } from '../store/now'
import { edit, toast, undo } from '../store/store'
import { Btn, cx, Empty, Field, IconBtn, Num, Sheet, Text } from '../ui/common'
import { go, link } from '../ui/route'
import { useInfo } from '../x32/client'
import { refuse } from '../x32/parts'
import { applySong } from '../x32/project'
import { heads } from './Outputs'

const delays = (bpm: number) => ([['4분', 1], ['점8분', 0.75], ['8분', 0.5]] as [string, number][]).map(([n, k]) => `${n} ${fmt(beatMs(bpm) * k, 0)}ms`).join(' · ')
const put = (id: string, patch: Partial<Song>, key = '') => edit((x) => ({ ...x, songs: x.songs.map((s) => (s.id === id ? { ...s, ...patch } : s)) }), key)

export function Cues({ p }: { p: Project }) {
  const [open, setOpen] = useState<string | null>(null)
  const { applied: live, song } = useNow(p.id)
  const { status, bus } = useInfo()
  const con = status === 'on' && bus == null
  const add = () => { const s: Song = { id: uid(), title: '', key: '', bpm: null, lead: '', notes: '', off: [] }; edit((x) => ({ ...x, songs: [...x.songs, s] })); setOpen(s.id) }
  const move = (i: number, d: number) => edit((x) => { const l = [...x.songs]; const [s] = l.splice(i, 1); l.splice(i + d, 0, s); return { ...x, songs: l } })
  const apply = (s: Song | null) => {
    const r = applySong(p, s?.id ?? null)
    if (!r) return refuse()
    setNow(p.id, s ? { applied: s.id, song: s.id } : { applied: null })
    toast(s ? `'${s.title || '제목 없음'}' 적용: ${r.off}개 Mute, ${r.on}개 켬` : `껐던 채널 ${r.on}개를 다시 켰습니다.`)
  }
  const cur = p.songs.find((s) => s.id === open)
  return (
    <div className="view"><div className="narrow stack" style={{ maxWidth: 820 }}>
      <div className="head" style={{ margin: 0 }}><h1>Cue Sheet</h1>{con && live && <Btn onClick={() => apply(null)}>곡 Mute 풀기</Btn>}{p.songs.length > 0 && <Btn onClick={() => go(link(p.id, 'show'))}><MonitorPlay />공연 화면</Btn>}<Btn kind="pri" onClick={add}><Plus />곡</Btn></div>
      {!p.songs.length && <Empty title="아직 곡이 없습니다"><p>곡마다 키, BPM, 쓰지 않는 채널을 적어 두면 Delay 시간을 계산하고 X32에서 한 번에 Mute할 수 있습니다.</p></Empty>}
      {p.songs.map((s, i) => (
        <div key={s.id} className={cx('cue', (con ? live === s.id : song === s.id) && 'live')}>
          <button type="button" className="cuemain" onClick={() => setOpen(s.id)}>
            <span className="cuen">{i + 1}</span>
            <span className="grow"><b>{s.title || '제목 없음'}</b>
              <small>{[s.key && `${s.key}키`, s.bpm && `${s.bpm} BPM`, s.lead].filter(Boolean).join(' · ')}</small>
              {s.bpm && <small>Delay {delays(s.bpm)}</small>}
              {s.off.length > 0 && <small>안 쓰는 채널: {heads(p.channels).filter((c) => s.off.includes(c.id)).map((c) => c.name).join(', ')}</small>}
              {s.notes && <small>{s.notes}</small>}
            </span>
          </button>
          <span className="row nowrap" style={{ gap: 0 }}>
            {con && s.off.length > 0 && <Btn onClick={() => apply(s)}><SlidersVertical />콘솔에 적용</Btn>}
            <IconBtn label={`${s.title || '제목 없음'} 위로`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></IconBtn>
            <IconBtn label={`${s.title || '제목 없음'} 아래로`} disabled={i === p.songs.length - 1} onClick={() => move(i, 1)}><ArrowDown /></IconBtn>
          </span>
        </div>
      ))}
      {cur && <SongSheet p={p} cur={cur} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </div></div>
  )
}
function SongSheet({ p, cur, onClose, onOpen }: { p: Project; cur: Song; onClose: () => void; onOpen: (id: string) => void }) {
  const drop = () => { edit((x) => ({ ...x, songs: x.songs.filter((s) => s.id !== cur.id) })); onClose(); toast('곡을 지웠습니다.', undo) }
  const copy = () => { const n = { ...cur, id: uid() }; edit((x) => ({ ...x, songs: x.songs.flatMap((s) => (s.id === cur.id ? [s, n] : [s])) })); onOpen(n.id) }
  const flip = (id: string) => { const ids = mates(p.channels, id).map((x) => x.id); put(cur.id, { off: cur.off.includes(id) ? cur.off.filter((x) => !ids.includes(x)) : [...new Set([...cur.off, ...ids])] }) }
  return (
    <Sheet title={cur.title || '새 곡'} onClose={onClose} foot={<><Btn onClick={drop}><Trash2 />삭제</Btn><Btn onClick={copy}><Copy />복제</Btn><Btn kind="pri" onClick={onClose}>완료</Btn></>}>
      <Field label="제목">{(id) => <Text id={id} data-focus value={cur.title} onValue={(title) => put(cur.id, { title }, `st-${cur.id}`)} />}</Field>
      <div className="two">
        <Field label="키">{(id) => <Text id={id} placeholder="예: G" value={cur.key} onValue={(key) => put(cur.id, { key }, `sk-${cur.id}`)} />}</Field>
        <Field label="BPM">{(id) => <Num id={id} allowEmpty min={20} max={300} value={cur.bpm} onValue={(bpm) => put(cur.id, { bpm }, `sb-${cur.id}`)} />}</Field>
      </div>
      {cur.bpm && <p className="small">Delay {delays(cur.bpm)}</p>}
      <Field label="인도">{(id) => <Text id={id} value={cur.lead} onValue={(lead) => put(cur.id, { lead }, `sl-${cur.id}`)} />}</Field>
      <Field label="메모">{(id) => <textarea id={id} rows={2} value={cur.notes} onChange={(e) => put(cur.id, { notes: e.target.value }, `sn-${cur.id}`)} />}</Field>
      {p.channels.length > 0 && (
        <div className="field"><span className="lab">이 곡에서 안 쓰는 채널</span>
          <div className="row">{heads(p.channels).map((c) => <button type="button" className="chip" key={c.id} aria-pressed={cur.off.includes(c.id)} onClick={() => flip(c.id)}>{c.name || '이름 없음'}</button>)}</div>
        </div>
      )}
    </Sheet>
  )
}
