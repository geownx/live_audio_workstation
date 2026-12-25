import { useEffect, useRef, useState } from 'react'
import { ResonanceFinder, type Reso } from '../audio/resonance'
import { hzLabel, noteName } from '../domain/calc'
import { toast } from '../store/store'
import { Btn, Field, useMedia } from '../ui/common'
import { Spectrum, type PlotHandle } from '../ui/Spectrum'
import { useInfo, x32 } from './client'
import { A, BUSES, eqBands, MAIN, RTA_HZ, RtaHowl, STRIPS, type Strip } from './params'
import { cut } from './project'

export interface Finding { kind: 'reso' | 'howl'; hz: number; over: number; q: number; share?: number; secs?: number; cut: number }
export const stripName = (s: Strip) => x32.str(A.name(s)) || s.label

/** 줄일 곳(Main·Bus·채널)을 고르는 목록 */
export function TargetPick({ value, onValue }: { value: string; onValue: (k: string) => void }) {
  useInfo()
  return (
    <Field label="줄일 곳">{(id) => (
      <select id={id} value={value} onChange={(e) => onValue(e.target.value)}>
        <option value={MAIN.key}>Main LR</option>
        <optgroup label="Monitor Bus">{BUSES.map((b) => <option key={b.key} value={b.key}>Bus {b.n}{x32.str(A.name(b)) && ` ${x32.str(A.name(b))}`}</option>)}</optgroup>
        <optgroup label="채널">{STRIPS.filter((s) => s.kind === 'ch' && x32.str(A.name(s))).map((s) => <option key={s.key} value={s.key}>{s.short} {x32.str(A.name(s))}</option>)}</optgroup>
      </select>
    )}</Field>
  )
}
/** 찾은 공진·Feedback 목록. 콘솔에 연결돼 있으면 바로 EQ로 줄일 수 있다. */
export function Findings({ list, target, wait }: { list: Finding[]; target: string | null; wait: number }) {
  const { status } = useInfo()
  const s = STRIPS.find((x) => x.key === target)
  const [busy, setBusy] = useState(false)
  const go = async (f: Finding) => { if (!s) return; setBusy(true); toast(await cut(s.key, eqBands(s), stripName(s), f.hz, f.kind === 'reso' ? { db: f.cut, q: f.q } : undefined)); setBusy(false) }
  return (
    <div className="finds">
      {!list.length && <p className="small">{wait < 1 ? `공진을 찾는 중입니다. 소리가 나는 상태로 조금 더 들려주세요. (${Math.round(wait * 100)}%)` : '지금은 튀는 공진이나 Feedback이 없습니다.'}</p>}
      {list.map((f) => (
        <div className="howl" key={`${f.kind}${Math.round(f.hz)}`}>
          <span className={`tagk ${f.kind === 'howl' ? 'err' : 'warn'}`}>{f.kind === 'howl' ? '▲ Feedback' : '◆ 공진'}</span>
          <span className="grow"><b>{hzLabel(f.hz)}</b> <small>{noteName(f.hz)} · 주변보다 +{f.over.toFixed(0)}dB{f.share != null ? ` · 들은 시간의 ${Math.round(f.share * 100)}%` : f.secs != null ? ` · ${f.secs.toFixed(1)}초째` : ''}</small></span>
          {s && status === 'on' ? <Btn disabled={busy} onClick={() => void go(f)}>{f.kind === 'reso' ? `${f.cut}dB` : '3dB씩'} 줄이기</Btn> : <small>EQ {f.cut}dB, Q {f.q.toFixed(1)}</small>}
        </div>
      ))}
    </div>
  )
}

export function Analyze() {
  const plot = useRef<PlotHandle>(null)
  const [list, setList] = useState<Finding[]>([])
  const [wait, setWait] = useState(0)
  const [target, setTarget] = useState<string>(MAIN.key)
  const [hold, setHold] = useState(false)
  const stop = useRef(hold)
  stop.current = hold
  const reso = useRef(new ResonanceFinder(RTA_HZ))
  const phone = useMedia('(max-width: 719px)')
  useEffect(() => {
    const howl = new RtaHowl()
    let last = 0, shown = 0
    let found: Reso[] = [], hs: ReturnType<RtaHowl['push']> = []
    let seen: Float32Array | null = null
    return x32.onMeter(['/meters/15'], () => {
      const db = x32.meters['/meters/15']
      if (!db || db === seen || stop.current) return
      seen = db
      const t = performance.now() / 1000
      const dt = last ? Math.min(0.5, t - last) : 0.05
      last = t
      reso.current.push(db, dt)
      hs = howl.push(db, t)
      found = reso.current.result().filter((r) => !hs.some((h) => Math.abs(Math.log2(h.hz / r.hz)) < 0.12))
      plot.current?.draw({ hz: RTA_HZ, db, marks: [...hs.map((h) => ({ hz: h.hz, kind: 'howl' as const, text: hzLabel(h.hz) })), ...found.map((r) => ({ hz: r.hz, kind: 'reso' as const, text: hzLabel(r.hz) }))] })
      if (t - shown < 0.4) return
      shown = t
      setWait(Math.min(1, reso.current.heard / reso.current.needs))
      setList([...hs.map((h): Finding => ({ kind: 'howl', hz: h.hz, over: h.over, q: 7, secs: h.secs, cut: -3 })), ...found.map((r): Finding => ({ kind: 'reso', hz: r.hz, over: r.over, q: r.q, share: r.share, cut: r.cut }))])
    })
  }, [])
  return (
    <div className="view">
      <div className="head"><h1>RTA·공진</h1><Btn aria-pressed={hold} onClick={() => setHold(!hold)}>{hold ? '다시 보기' : '화면 멈춤'}</Btn><Btn onClick={() => { reso.current.reset(); setList([]); setWait(0) }}>처음부터 다시 듣기</Btn></div>
      <div className="an">
        <Spectrum ref={plot} label="콘솔 RTA. 공진과 Feedback 자리를 표시합니다." height={phone ? 230 : 380} />
        <div className="stack"><TargetPick value={target} onValue={setTarget} /><Findings list={list} target={target} wait={wait} />
          <small>콘솔 RTA에 지금 선택된 신호를 분석합니다. 어떤 채널을 볼지는 콘솔의 METERS &gt; RTA에서 고르세요. 공진은 후보이니 줄이기 전후를 귀로 비교하고, 과하면 되돌리기를 누르세요.</small></div>
      </div>
    </div>
  )
}
