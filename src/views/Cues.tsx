import { ArrowDown, ArrowUp, Copy, MonitorPlay, Plus, SlidersVertical, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { beatMs, fmt } from '../domain/calc'
import { mates, uid } from '../domain/ops'
import { CUE_KINDS, cueName, lenText, parseLen, starts, total } from '../domain/run'
import type { CueKind, Project, Song } from '../domain/types'
import { setNow, useNow } from '../store/now'
import { edit, toast, undo } from '../store/store'
import { Btn, cx, Empty, Field, IconBtn, Num, Seg, Sheet, Text } from '../ui/common'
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
  const add = () => { const s: Song = { id: uid(), kind: 'song', sec: null, title: '', key: '', bpm: null, lead: '', notes: '', off: [] }; edit((x) => ({ ...x, songs: [...x.songs, s] })); setOpen(s.id) }
  const move = (i: number, d: number) => edit((x) => { const l = [...x.songs]; const [s] = l.splice(i, 1); l.splice(i + d, 0, s); return { ...x, songs: l } })
  const apply = (s: Song | null) => {
    const r = applySong(p, s?.id ?? null)
    if (!r) return refuse()
    setNow(p.id, s ? { applied: s.id, song: s.id } : { applied: null })
    toast(s ? `'${cueName(s)}' 적용: ${r.off}개 Mute, ${r.on}개 켬` : `껐던 채널 ${r.on}개를 다시 켰습니다.`)
  }
  const cur = p.songs.find((s) => s.id === open)
  const at = starts(p.songs, p.startAt), sum = total(p.songs)
  return (
    <div className="view"><div className="narrow stack" style={{ maxWidth: 820 }}>
      <div className="head" style={{ margin: 0 }}><h1>Cue Sheet</h1>{con && live && <Btn onClick={() => apply(null)}>순서 Mute 풀기</Btn>}{p.songs.length > 0 && <Btn onClick={() => go(link(p.id, 'show'))}><MonitorPlay />공연 화면</Btn>}<Btn kind="pri" onClick={add}><Plus />추가</Btn></div>
      {!p.songs.length && <Empty title="아직 순서가 없습니다"><p>곡, 멘트, 휴식, 무대 전환을 순서대로 넣으세요. 길이를 적으면 끝나는 시각을, BPM을 적으면 Delay 시간을 계산합니다. 안 쓰는 채널은 X32에서 한 번에 Mute할 수 있습니다.</p></Empty>}
      {p.songs.length > 0 && <div className="runbar">
        <Field label="시작 시각">{(id) => <input id={id} type="time" value={p.startAt} onChange={(e) => edit((x) => ({ ...x, startAt: e.target.value }), 'startAt')} />}</Field>
        <Field label="끝나야 하는 시각">{(id) => <input id={id} type="time" value={p.endAt} onChange={(e) => edit((x) => ({ ...x, endAt: e.target.value }), 'endAt')} />}</Field>
        <p><b>{sum.sec ? lenText(sum.sec) : '-'}</b><small>전체 길이{sum.unknown ? ` (길이 없는 순서 ${sum.unknown}개 제외)` : ''}</small></p>
      </div>}
      {p.songs.map((s, i) => (
        <div key={s.id} className={cx('cue', (con ? live === s.id : song === s.id) && 'live')}>
          <button type="button" className="cuemain" onClick={() => setOpen(s.id)}>
            <span className="cuen">{i + 1}</span>
            <span className="grow"><b>{cueName(s)}</b>
              <small>{[at[i], s.kind !== 'song' && s.title && CUE_KINDS[s.kind], s.sec != null && lenText(s.sec), s.key && `${s.key}키`, s.bpm && `${s.bpm} BPM`, s.lead].filter(Boolean).join(' · ')}</small>
              {s.bpm && <small>Delay {delays(s.bpm)}</small>}
              {s.off.length > 0 && <small>안 쓰는 채널: {heads(p.channels).filter((c) => s.off.includes(c.id)).map((c) => c.name).join(', ')}</small>}
              {s.notes && <small>{s.notes}</small>}
            </span>
          </button>
          <span className="row nowrap" style={{ gap: 0 }}>
            {con && s.off.length > 0 && <Btn onClick={() => apply(s)}><SlidersVertical />콘솔에 적용</Btn>}
            <IconBtn label={`${cueName(s)} 위로`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></IconBtn>
            <IconBtn label={`${cueName(s)} 아래로`} disabled={i === p.songs.length - 1} onClick={() => move(i, 1)}><ArrowDown /></IconBtn>
          </span>
        </div>
      ))}
      {cur && <SongSheet p={p} cur={cur} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </div></div>
  )
}
function SongSheet({ p, cur, onClose, onOpen }: { p: Project; cur: Song; onClose: () => void; onOpen: (id: string) => void }) {
  const drop = () => { edit((x) => ({ ...x, songs: x.songs.filter((s) => s.id !== cur.id) })); onClose(); toast('순서를 지웠습니다.', undo) }
  const copy = () => { const n = { ...cur, id: uid() }; edit((x) => ({ ...x, songs: x.songs.flatMap((s) => (s.id === cur.id ? [s, n] : [s])) })); onOpen(n.id) }
  const flip = (id: string) => { const ids = mates(p.channels, id).map((x) => x.id); put(cur.id, { off: cur.off.includes(id) ? cur.off.filter((x) => !ids.includes(x)) : [...new Set([...cur.off, ...ids])] }) }
  return (
    <Sheet title={cur.title || (cur.kind === 'song' ? '새 곡' : CUE_KINDS[cur.kind])} onClose={onClose} foot={<><Btn onClick={drop}><Trash2 />삭제</Btn><Btn onClick={copy}><Copy />복제</Btn><Btn kind="pri" onClick={onClose}>완료</Btn></>}>
      <div className="field"><span className="lab">종류</span><Seg label="종류" value={cur.kind} options={Object.entries(CUE_KINDS) as [CueKind, string][]} onValue={(kind) => put(cur.id, kind === 'song' ? { kind } : { kind, key: '', bpm: null })} /></div>
      <Field label="제목">{(id) => <Text id={id} data-focus value={cur.title} onValue={(title) => put(cur.id, { title }, `st-${cur.id}`)} />}</Field>
      <div className="two">
        <Length key={cur.id} cur={cur} />
        <Field label="담당">{(id) => <Text id={id} placeholder={cur.kind === 'song' ? '예: 메인 보컬' : '예: 사회자'} value={cur.lead} onValue={(lead) => put(cur.id, { lead }, `sl-${cur.id}`)} />}</Field>
      </div>
      {cur.kind === 'song' && <div className="two">
        <Field label="키">{(id) => <Text id={id} placeholder="예: G" value={cur.key} onValue={(key) => put(cur.id, { key }, `sk-${cur.id}`)} />}</Field>
        <Field label="BPM">{(id) => <Num id={id} allowEmpty min={20} max={300} value={cur.bpm} onValue={(bpm) => put(cur.id, { bpm }, `sb-${cur.id}`)} />}</Field>
      </div>}
      {cur.bpm && <p className="small">Delay {delays(cur.bpm)}</p>}
      <Field label="메모">{(id) => <textarea id={id} rows={2} value={cur.notes} onChange={(e) => put(cur.id, { notes: e.target.value }, `sn-${cur.id}`)} />}</Field>
      {p.channels.length > 0 && (
        <div className="field"><span className="lab">이때 안 쓰는 채널</span>
          <div className="row">{heads(p.channels).map((c) => <button type="button" className="chip" key={c.id} aria-pressed={cur.off.includes(c.id)} onClick={() => flip(c.id)}>{c.name || '이름 없음'}</button>)}</div>
        </div>
      )}
    </Sheet>
  )
}
function Length({ cur }: { cur: Song }) {
  const [t, setT] = useState(cur.sec == null ? '' : lenText(cur.sec))
  const bad = parseLen(t) === undefined
  return <Field label="길이 (분:초)">{(id) => <><Text id={id} inputMode="text" placeholder="예: 4:30" aria-invalid={bad} value={t} onValue={(v) => { setT(v); const sec = parseLen(v); if (sec !== undefined) put(cur.id, { sec }, `sx-${cur.id}`) }} onBlur={() => { const sec = parseLen(t); if (sec != null) setT(lenText(sec)) }} />{bad && <small className="errtext">4:30처럼 적어 주세요.</small>}</>}</Field>
}
