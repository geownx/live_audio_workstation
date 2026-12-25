import { Fragment, useRef, useState } from 'react'
import { beatMs, distanceToMs, fmt, hzLabel, M_PER_FT, msToDistance, noteName, NOTES, soundSpeed } from '../domain/calc'
import { Btn, Field, Num } from '../ui/common'

export function Calc() {
  return <div className="view"><div className="head"><h1>계산기</h1></div><div className="calc"><Distance /><Tempo /><Freq /></div></div>
}
function Distance() {
  const [m, setM] = useState(10)
  const [t, setT] = useState(20)
  const ms = distanceToMs(m, t)
  return (
    <section className="panel"><h2>거리와 Delay</h2>
      <div className="two">
        <Field label="거리 (m)">{(i) => <Num id={i} min={0} max={1000} value={Number(m.toFixed(2))} onValue={(v) => v != null && setM(v)} />}</Field>
        <Field label="Delay (ms)">{(i) => <Num id={i} min={0} max={3000} value={Number(ms.toFixed(2))} onValue={(v) => v != null && setM(msToDistance(v, t))} />}</Field>
        <Field label="기온 (℃)">{(i) => <Num id={i} min={-30} max={60} value={t} onValue={(v) => v != null && setT(v)} />}</Field>
      </div>
      <div className="big">{fmt(ms, 1)}ms</div>
      <small>소리 빠르기 {fmt(soundSpeed(t), 1)}m/s · {fmt(m / M_PER_FT, 1)}ft. 뒤쪽 스피커의 Delay는 이 값에서 시작해 귀로 맞추세요.</small>
    </section>
  )
}
function Tempo() {
  const [bpm, setBpm] = useState(72)
  const taps = useRef<number[]>([])
  const tap = () => {
    const now = performance.now(), l = taps.current
    if (l.length && now - l[l.length - 1] > 2000) l.length = 0
    l.push(now)
    if (l.length > 8) l.shift()
    if (l.length > 2) setBpm(Math.min(300, Math.max(20, Math.round(60000 / ((l[l.length - 1] - l[0]) / (l.length - 1))))))
  }
  return (
    <section className="panel"><h2>BPM과 Delay</h2>
      <div className="row nowrap" style={{ alignItems: 'end' }}>
        <Field label="BPM" className="grow">{(i) => <Num id={i} min={20} max={300} step={1} value={bpm} onValue={(v) => v != null && setBpm(v)} />}</Field>
        <Btn onPointerDown={tap} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); tap() } }}>Tap Tempo</Btn>
      </div>
      <div className="kv">{NOTES.map(([n, k]) => <Fragment key={n}><span>{n}</span><b>{fmt(beatMs(bpm) * k, 1)}ms</b></Fragment>)}</div>
    </section>
  )
}
function Freq() {
  const [hz, setHz] = useState(440)
  const len = soundSpeed(20) / hz
  return (
    <section className="panel"><h2>주파수</h2>
      <Field label="주파수 (Hz)">{(i) => <Num id={i} min={1} max={24000} value={hz} onValue={(v) => v != null && setHz(v)} />}</Field>
      <div className="kv">
        <span>가까운 음</span><b>{noteName(hz)}</b>
        <span>파장 (20℃)</span><b>{len >= 1 ? `${fmt(len, 2)}m` : `${fmt(len * 100, 1)}cm`}</b>
        <span>한 주기</span><b>{fmt(1000 / hz, 2)}ms</b>
        <span>배음 2, 3, 4</span><b>{[2, 3, 4].map((k) => hzLabel(hz * k)).join(' · ')}</b>
      </div>
    </section>
  )
}
