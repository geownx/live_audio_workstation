import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { Btn, cx, Seg, useAsk } from '../ui/common'
import { useInfo, useNum, useVal, x32 } from './client'
import { GainReduction, Param, put, Slide, Sw, faderNudge } from './parts'
import { A, bandDb, BUSES, DCAS, dbText, dec, details, enc, eqBands, EQ_TYPES, GATE_MODES, hasDyn, isInput, R, RATIOS, RTA_HZ, type Band, type Strip } from './params'
import { headamp, sourceName } from './project'

type Tab = 'in' | 'eq' | 'dyn' | 'send' | 'grp'
export function Detail({ s, name }: { s: Strip; name: string }) {
  const tabs = ([['in', '입력'], ['eq', 'EQ'], ['dyn', 'Gate·Comp'], ['send', 'Send'], ['grp', '그룹']] as [Tab, string][]).filter(([k]) => (k === 'in' ? s.kind === 'ch' || s.kind === 'auxin' : k === 'eq' ? eqBands(s) > 0 : k === 'dyn' ? hasDyn(s) : k === 'send' ? isInput(s) : isInput(s) || s.kind === 'bus'))
  const [tab, setTab] = useState<Tab>('eq')
  const cur = tabs.some(([k]) => k === tab) ? tab : tabs[0]?.[0]
  const { status } = useInfo()
  const [ready, setReady] = useState(false)
  useEffect(() => { let on = true; setReady(false); void x32.need(details(s)).then(() => on && setReady(true)); return () => { on = false } }, [s, status])
  if (!cur) return <p className="small">DCA는 Fader와 Mute만 있습니다.</p>
  return (
    <div className="stack">
      <Seg label="채널 설정" value={cur} onValue={setTab} options={tabs} />
      {!ready ? <p className="small">콘솔에서 읽는 중…</p> : cur === 'in' ? <Input s={s} name={name} /> : cur === 'eq' ? <Eq s={s} name={name} /> : cur === 'dyn' ? <Dyn s={s} name={name} /> : cur === 'send' ? <Sends s={s} name={name} /> : <Groups s={s} name={name} />}
    </div>
  )
}

function Input({ s, name }: { s: Strip; name: string }) {
  const src = useNum(`${s.key}/config/source`)
  useNum(A.haIndex(Math.min(32, s.n)), -1)
  const ha = s.kind === 'ch' ? headamp(s.n) : null
  const ph = useNum(ha == null ? '-' : A.phantom(ha))
  const slope = useNum(`${s.key}/preamp/hpslope`)
  const ask = useAsk()
  const p48 = async () => {
    if (!x32.canWrite) return put('', [])
    if (ha == null) return
    const on = !ph
    if (await ask({ title: on ? '48V 켜기' : '48V 끄기', yes: on ? 'Mute하고 켜기' : 'Mute하고 끄기', text: `${name}의 48V를 ${on ? '켭니다' : '끕니다'}. 큰 소리가 날 수 있어 채널을 먼저 Mute합니다. Mute는 직접 풀어 주세요.${on ? ' Ribbon 마이크나 48V가 필요 없는 장비가 꽂혀 있지 않은지 확인하세요.' : ''}` }) !== 'yes') return
    put(`${name} 48V`, [[A.on(s), 0]], 'pv')
    setTimeout(() => put(`${name} 48V`, [[A.phantom(ha), on ? 1 : 0]], 'pv'), 150)
  }
  return (
    <>
      {s.kind === 'ch' && <div className="kv"><span className="lab">입력 단자</span><b>{sourceName(src)}</b></div>}
      {ha != null ? <>
        <Param addr={A.gain(ha)} r={R.gain} label="Gain" who={name} />
        <div className="row"><button type="button" className={cx('chip', !!ph && 'err')} aria-pressed={!!ph} onClick={() => void p48()}>48V {ph ? 'On' : '꺼짐'}</button><Sw addr={`${s.key}/preamp/invert`} label={`${name} 극성`}>극성 반전</Sw></div>
      </> : <><p className="small">이 채널에는 마이크 Preamp가 연결돼 있지 않아 트림만 조절합니다.</p><Sw addr={`${s.key}/preamp/invert`} label={`${name} 극성`}>극성 반전</Sw></>}
      <Param addr={`${s.key}/preamp/trim`} r={R.trim} label="Trim" who={name} />
      {s.kind === 'ch' && <>
        <div className="row"><Sw addr={`${s.key}/preamp/hpon`} label={`${name} Low Cut`}>Low Cut</Sw><Seg label="Low Cut 기울기" value={slope} onValue={(v) => put(`${name} Low Cut`, [[`${s.key}/preamp/hpslope`, v]])} options={[[0, '12'], [1, '18'], [2, '24']]} /><small>dB/oct</small></div>
        <Param addr={`${s.key}/preamp/hpf`} r={R.hpf} label="Freq" who={name} />
        <div className="row"><Sw addr={`${s.key}/mix/st`} label={`${name} Main 보내기`}>Main LR로 보내기</Sw></div>
      </>}
    </>
  )
}

const X = (hz: number) => (Math.log10(hz / 20) / 3) * 300
const HZ = Array.from({ length: 121 }, (_, k) => 20 * 1000 ** (k / 120))
const TONE = ['#ff8270', '#f3cf52', '#74d8a6', '#74b9ff', '#bda3ff', '#ff9acb']
function Eq({ s, name }: { s: Strip; name: string }) {
  const n = eqBands(s)
  const ids = Array.from({ length: n }, (_, k) => k + 1)
  const at = (b: number, x: string) => `${s.key}/eq/${b}/${x}`
  const [sel, setSel] = useState(2)
  const [, bump] = useState(0)
  useEffect(() => { const off = [`${s.key}/eq/on`, ...ids.flatMap((b) => ['type', 'f', 'g', 'q'].map((x) => at(b, x)))].map((a) => x32.sub(a, () => bump((v) => v + 1))); return () => off.forEach((f) => f()) }, [s]) // eslint-disable-line
  const bands: Band[] = ids.map((b) => ({ type: x32.num(at(b, 'type')), f: dec(R.freq, x32.num(at(b, 'f'))), g: dec(R.eqg, x32.num(at(b, 'g'), 0.5)), q: dec(R.eqq, x32.num(at(b, 'q'))) }))
  const on = !!x32.num(`${s.key}/eq/on`)
  const cur = bands[sel - 1] ?? bands[0]
  const Y = (g: number) => 90 - (Math.max(-18, Math.min(18, g)) / 18) * 90
  const path = HZ.map((hz, k) => `${k ? 'L' : 'M'}${X(hz).toFixed(1)} ${Y(bands.reduce((x, b) => x + (b.type > 5 ? 0 : bandDb(b, hz)), 0)).toFixed(1)}`).join('')
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ b: number; x: number; y: number; f: number; g: number } | null>(null)
  const move = (e: PE) => {
    const d = drag.current
    if (!d) return
    const r = svg.current!.getBoundingClientRect()
    const f = enc(R.freq, dec(R.freq, Math.min(1, Math.max(0, d.f + (e.clientX - d.x) / r.width))))
    const cutType = [0, 5].includes(bands[d.b - 1].type)
    put(`${name} EQ`, [[at(d.b, 'f'), f], ...(cutType ? [] : [[at(d.b, 'g'), Math.min(1, Math.max(0, Math.round((d.g - ((e.clientY - d.y) / r.height) * (36 / 30)) * 120) / 120))] as [string, number]])], `eq${s.key}${d.b}`)
  }
  const rta = useRef<SVGPathElement>(null)
  const [showRta, setShowRta] = useState(false)
  useEffect(() => { if (!showRta) return; return x32.onMeter(['/meters/15'], () => { const l = x32.meters['/meters/15']; if (l && rta.current) rta.current.setAttribute('d', `M0 180${[...l].map((d, k) => `L${X(RTA_HZ[k]).toFixed(1)} ${(180 * Math.min(1, -Math.max(-90, d) / 90)).toFixed(1)}`).join('')}L300 180Z`) }) }, [showRta])
  return (
    <>
      <div className="row"><Sw addr={`${s.key}/eq/on`} label={`${name} EQ`}>EQ {on ? 'On' : '꺼짐'}</Sw><button type="button" className="chip" aria-pressed={showRta} onClick={() => setShowRta(!showRta)}>콘솔 RTA 겹치기</button>
        <Btn kind="ghost" onClick={() => put(`${name} EQ 평평하게`, ids.map((b) => [at(b, 'g'), 0.5]))}>평평하게</Btn></div>
      <svg ref={svg} className={cx('eq', !on && 'off')} viewBox="0 0 300 180" onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
        {[50, 100, 200, 500, 1000, 2000, 5000, 10000].map((f) => <g key={f}><path d={`M${X(f)} 0V180`} className="grid" /><text x={X(f) + 2} y="176">{f >= 1000 ? `${f / 1000}k` : f}</text></g>)}
        {[-12, -6, 0, 6, 12].map((g) => <g key={g}><path d={`M0 ${Y(g)}H300`} className={g ? 'grid' : 'zero'} /><text x="2" y={Y(g) - 2}>{g > 0 ? `+${g}` : g}</text></g>)}
        {showRta && <path ref={rta} className="rta" />}
        <path d={path} className="curve" />
        {bands.map((b, k) => (
          <g key={k} transform={`translate(${X(b.f)} ${Y([0, 5].includes(b.type) ? 0 : b.g)})`} style={{ color: TONE[k], cursor: 'grab' }} onPointerDown={(e) => { svg.current!.setPointerCapture(e.pointerId); setSel(k + 1); drag.current = { b: k + 1, x: e.clientX, y: e.clientY, f: x32.num(at(k + 1, 'f')), g: x32.num(at(k + 1, 'g'), 0.5) } }}>
            <circle r="16" fill="transparent" /><circle r={sel === k + 1 ? 9 : 7} fill="currentColor" stroke={sel === k + 1 ? 'var(--ink)' : 'none'} strokeWidth="1.5" /><text textAnchor="middle" y="3.5" className="num">{k + 1}</text>
          </g>
        ))}
      </svg>
      <div className="row"><Seg label="Band" value={sel} onValue={setSel} options={ids.map((b) => [b, String(b)])} />
        <select aria-label="Band 종류" style={{ width: 'auto' }} value={cur.type} onChange={(e) => put(`${name} EQ`, [[at(sel, 'type'), Number(e.target.value)]])}>{EQ_TYPES.map((t, k) => <option key={t} value={k}>{t}</option>)}{cur.type > 5 && <option value={cur.type}>기타 ({cur.type})</option>}</select></div>
      <Param addr={at(sel, 'f')} r={R.freq} label="Freq" who={`${name} EQ ${sel}`} />
      <Param addr={at(sel, 'g')} r={R.eqg} label="Gain" who={`${name} EQ ${sel}`} />
      <Param addr={at(sel, 'q')} r={R.eqq} label="Q" who={`${name} EQ ${sel}`} />
      <small>점을 끌어 조절합니다. Q가 클수록 좁게 깎습니다. 곡선은 계산으로 그린 근삿값입니다.</small>
    </>
  )
}

function Dyn({ s, name }: { s: Strip; name: string }) {
  const g = `${s.key}/gate`, d = `${s.key}/dyn`
  const mode = useNum(`${g}/mode`), ratio = useNum(`${d}/ratio`)
  return (
    <>
      {s.kind === 'ch' && <div className="stack box">
        <div className="row"><h3 className="grow">Gate</h3><Sw addr={`${g}/on`} label={`${name} Gate`}>켜기</Sw></div>
        <GainReduction s={s} which={0} label="GR" />
        <Param addr={`${g}/thr`} r={R.gthr} label="Threshold" who={`${name} Gate`} />
        <details><summary>자세히</summary>
          <div className="field"><span className="lab">방식</span><select aria-label="Gate 방식" value={mode} onChange={(e) => put(`${name} Gate`, [[`${g}/mode`, Number(e.target.value)]])}>{GATE_MODES.map((x, k) => <option key={x} value={k}>{x}</option>)}</select></div>
          <Param addr={`${g}/range`} r={R.grange} label="Range" who={`${name} Gate`} /><Param addr={`${g}/attack`} r={R.attack} label="Attack" who={`${name} Gate`} /><Param addr={`${g}/hold`} r={R.hold} label="Hold" who={`${name} Gate`} /><Param addr={`${g}/release`} r={R.release} label="Release" who={`${name} Gate`} />
        </details>
      </div>}
      <div className="stack box">
        <div className="row"><h3 className="grow">Compressor</h3><Sw addr={`${d}/on`} label={`${name} Comp`}>켜기</Sw></div>
        <GainReduction s={s} which={1} label="GR" />
        <Param addr={`${d}/thr`} r={R.dthr} label="Threshold" who={`${name} Comp`} />
        <div className="param"><span>Ratio</span><Slide value={ratio / 11} label={`${name} Comp Ratio`} text={`${RATIOS[ratio]}:1`} steps={11} onValue={(v) => put(`${name} Comp`, [[`${d}/ratio`, Math.round(v * 11)]], `${d}/ratio`)} /><b>{RATIOS[ratio]}:1</b></div>
        <Param addr={`${d}/mgain`} r={R.mgain} label="Makeup" who={`${name} Comp`} />
        <details><summary>자세히</summary>
          <Param addr={`${d}/attack`} r={R.attack} label="Attack" who={`${name} Comp`} /><Param addr={`${d}/hold`} r={R.hold} label="Hold" who={`${name} Comp`} /><Param addr={`${d}/release`} r={R.release} label="Release" who={`${name} Comp`} /><Param addr={`${d}/knee`} r={R.knee} label="Knee" who={`${name} Comp`} /><Param addr={`${d}/mix`} r={R.wet} label="Mix" who={`${name} Comp`} />
          <div className="row"><Sw addr={`${d}/auto`} label={`${name} Comp`}>자동 시간</Sw></div>
        </details>
      </div>
      <small>Attack은 소리가 커질 때 반응하는 시간, Release는 원래대로 돌아오는 시간입니다.</small>
    </>
  )
}
const TYPES = ['입력', 'EQ 앞', 'EQ 뒤', 'Fader 앞', 'Fader 뒤', '그룹']
function Sends({ s, name }: { s: Strip; name: string }) {
  return <div className="sends">{BUSES.map((b) => <SendRow key={b.n} s={s} name={name} bus={b} />)}</div>
}
function SendRow({ s, name, bus }: { s: Strip; name: string; bus: Strip }) {
  const bn = String(useVal(A.name(bus)) ?? '')
  const lv = useNum(A.send(s, bus.n, 'level')), type = useNum(A.send(s, bus.n % 2 ? bus.n : bus.n - 1, 'type'))
  const lab = `${name} → ${bn || bus.label}`
  return (
    <div className="param send"><Sw addr={A.send(s, bus.n, 'on')} label={lab}>{bus.n}</Sw><span title={TYPES[type]}>{bn || bus.label}<small>{TYPES[type] ?? ''}</small></span>
      <Slide value={lv} label={lab} text={`${dbText(lv)}dB`} steps={160} nudge={faderNudge} onValue={(v) => put(lab, [[A.send(s, bus.n, 'level'), v]], lab)} /><b>{dbText(lv)}</b></div>
  )
}
function Groups({ s, name }: { s: Strip; name: string }) {
  const dca = useNum(`${s.key}/grp/dca`), mute = useNum(`${s.key}/grp/mute`)
  return (
    <>
      <div className="field"><span className="lab">DCA (Fader 하나로 여러 채널을 같이 조절)</span><div className="row">{DCAS.map((d) => <button key={d.n} type="button" className="chip" aria-pressed={!!(dca & (1 << (d.n - 1)))} onClick={() => put(`${name} DCA ${d.n}`, [[`${s.key}/grp/dca`, dca ^ (1 << (d.n - 1))]])}>{d.n}{x32.str(A.name(d)) && ` ${x32.str(A.name(d))}`}</button>)}</div></div>
      <div className="field"><span className="lab">Mute 그룹</span><div className="row">{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" className="chip" aria-pressed={!!(mute & (1 << (n - 1)))} onClick={() => put(`${name} Mute 그룹 ${n}`, [[`${s.key}/grp/mute`, mute ^ (1 << (n - 1))]])}>{n}</button>)}</div></div>
    </>
  )
}
