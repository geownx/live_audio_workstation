import { josa } from '../domain/josa'
import { Download, Mic, Pause, Play, RotateCcw, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { bands, WINDOWS, type WindowName } from '../audio/dsp'
import { Engine, explain, type Info, type Source } from '../audio/engine'
import type { Frame, Settings } from '../audio/worker'
import { hzLabel } from '../domain/calc'
import { toCsv, type Cell } from '../export/tables'
import { Btn, download, Field, Seg, useMedia } from '../ui/common'
import { BigPlot } from '../ui/BigPlot'
import type { PlotHandle } from '../ui/Spectrum'
import { Findings, TargetPick } from '../x32/Analyze'
import type { Finding } from '../x32/useRta'
import { useInfo } from '../x32/client'
import { MAIN } from '../x32/params'

const db = (v: number | undefined, floor = -100) => (v == null || !(v > floor) ? '-∞' : v.toFixed(1))
interface Side { lufs: Frame['lufs']; tp: number; clips: number; corr: number | null; finds: Finding[]; wait: number }

export const findsOf = (f: Frame): Finding[] => {
  const howl = f.howl.map((h): Finding => ({ kind: 'howl', hz: h.hz, over: h.over, q: 7, secs: h.secs, cut: -3 }))
  return [...howl, ...f.reso.filter((r) => !howl.some((h) => Math.abs(Math.log2(h.hz / r.hz)) < 0.12)).map((r): Finding => ({ kind: 'reso', hz: r.hz, over: r.over, q: r.q, share: r.share, cut: r.cut }))]
}
export function Analyzer() {
  const [set, setSet] = useState<Settings>({ fftSize: 8192, win: 'hann', oct: 6, avg: 0.5 })
  const [info, setInfo] = useState<Info | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [hold, setHold] = useState(false)
  const [paused, setPaused] = useState(false)
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  const [mic, setMic] = useState('')
  const [side, setSide] = useState<Side | null>(null)
  const [target, setTarget] = useState<string>(MAIN.key)
  const con = useInfo()
  const linked = con.status === 'on' && con.bus == null
  const plot = useRef<PlotHandle>(null), water = useRef<HTMLCanvasElement>(null), file = useRef<HTMLInputElement>(null)
  const bars = useRef<HTMLDivElement>(null)
  const phone = useMedia('(max-width: 719px)')
  const live = useRef({ set, fs: 48000, hold, hz: [] as number[], shown: 0, last: null as Frame | null })
  live.current.set = set
  live.current.hold = hold
  const [eng] = useState(() => new Engine({
    ended: (why) => { setInfo(null); if (why) setMsg(why) },
    frame: (f) => {
      const l = live.current
      if (l.hold) return
      l.last = f
      const finds = findsOf(f)
      plot.current?.draw({ hz: l.hz, db: f.rta, line: f.spec, lineHz: (k) => (k * l.fs) / l.set.fftSize, marks: finds.map((x) => ({ hz: x.hz, kind: x.kind, text: hzLabel(x.hz) })) })
      if (water.current) paintRow(water.current, f.spec, l.fs, l.set.fftSize)
      bars.current?.querySelectorAll<HTMLElement>('.lm').forEach((el, i) => {
        const at = (v: number | undefined) => String(Math.max(0, Math.min(1, ((v ?? -100) + 60) / 60)))
        el.style.setProperty('--v', at(f.rms[i])); el.style.setProperty('--p', at(f.peak[i]))
        el.lastElementChild!.textContent = db(f.peak[i])
      })
      if (f.time - l.shown < 0.3 && f.time >= l.shown) return
      l.shown = f.time
      setSide({ lufs: f.lufs, tp: f.tp, clips: f.clips, corr: f.corr, finds, wait: f.resoAt })
    },
  }))
  useEffect(() => () => void eng.stop(), [eng])
  const axis = (s: Settings, fs: number) => { live.current.hz = bands(s.oct, fs).map((b) => b.fc); live.current.fs = fs }
  const change = (p: Partial<Settings>) => { const s = { ...set, ...p }; setSet(s); live.current.set = s; axis(s, live.current.fs); eng.settings(s) }
  const start = async (src: Source) => {
    setMsg(''); setBusy(true); setHold(false); setPaused(false); setSide(null); setInfo(null); live.current.shown = 0; live.current.last = null
    try {
      axis(set, live.current.fs)
      const i = await eng.start(src, set)
      axis(set, i.fs)
      setInfo(i)
      if (src.kind === 'mic') setMics((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId))
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setMsg(explain(e)) }
    setBusy(false)
  }
  /** 지금 화면의 측정값을 조건과 함께 CSV로 저장한다. 소리는 담지 않는다. */
  const save = () => {
    const { last: f, hz } = live.current
    if (!f || !info) return
    const at = new Date(), n = (v: number | undefined, floor = -100): Cell => (v == null || !(v > floor) ? '무음' : Number(v.toFixed(1)))
    const rows: Cell[][] = [
      ['측정 시각', at.toLocaleString('ko-KR'), ''], ['입력', info.label, ''], ['Sample Rate', info.fs, 'Hz'], ['FFT', set.fftSize, WINDOWS[set.win]], ['RTA 간격', `1/${set.oct}`, 'octave'], ['평균 시간', set.avg, '초'],
      ...(info.processing.length ? [['기기가 켜 둔 처리', info.processing.join(', '), '측정값이 달라질 수 있음']] : []),
      ...f.peak.map((v, i): Cell[] => [`Peak ${info.channels === 1 ? 'M' : 'LR'[i]}`, n(v), 'dBFS']), ...f.rms.map((v, i): Cell[] => [`RMS ${info.channels === 1 ? 'M' : 'LR'[i]}`, n(v), 'dBFS']),
      ['LUFS 지금', n(f.lufs.m, -70), 'LUFS'], ['LUFS 3초', n(f.lufs.s, -70), 'LUFS'], ['LUFS 전체', n(f.lufs.i, -70), 'LUFS'], ['True Peak', n(f.tp), 'dBTP'], ['Clip', f.clips, '번'], ['Correlation', f.corr == null ? '-' : Number(f.corr.toFixed(2)), ''],
      ...findsOf(f).map((x): Cell[] => [x.kind === 'howl' ? 'Feedback 의심' : '공진 의심', hzLabel(x.hz), `주변보다 ${x.over.toFixed(1)}dB 큼`]),
      ...hz.map((h, k): Cell[] => [`RTA ${hzLabel(h)}`, n(f.rta[k]), 'dBFS']),
    ]
    download(`측정 ${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')} ${String(at.getHours()).padStart(2, '0')}${String(at.getMinutes()).padStart(2, '0')}.csv`, toCsv({ cols: ['항목', '값', '단위·참고'], rows }), 'text/csv;charset=utf-8')
  }
  const can = !!navigator.mediaDevices?.getUserMedia
  const micSrc = (id = mic): Source => ({ kind: 'mic', deviceId: id || undefined })
  return (
    <div className="view">
      <div className="head"><h1>Analyzer</h1>
        {info ? <>
          {eng.audio && <Btn onClick={() => { if (paused) void eng.audio?.play(); else eng.audio?.pause(); setPaused(!paused) }}>{paused ? <Play /> : <Pause />}{paused ? '이어서 재생' : '일시 정지'}</Btn>}
          <Btn onClick={() => { eng.reset(); setSide(null); live.current.shown = 0 }}><RotateCcw />측정 초기화</Btn>
          <Btn disabled={!side} onClick={save}><Download />결과 저장</Btn>
          <Btn kind="pri" onClick={() => { void eng.stop(); setInfo(null) }}><Square />끄기</Btn>
        </> : <>
          <input ref={file} type="file" accept="audio/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void start({ kind: 'file', file: f }); e.target.value = '' }} />
          <select aria-label="Test 신호" style={{ width: 'auto' }} value="" disabled={busy} onChange={(e) => void start({ kind: 'test', wave: e.target.value as 'sine' })}><option value="" disabled>Test 신호</option><option value="pink">Pink Noise</option><option value="sine">1kHz Sine</option></select>
          <Btn disabled={busy} onClick={() => file.current!.click()}>파일 분석</Btn>
        </>}
      </div>
      {!can && <p className="warn small">이 주소에서는 브라우저가 마이크를 막습니다. https 주소나 PC 앱에서 열어 주세요. 파일 분석은 쓸 수 있습니다.</p>}
      {msg && <p className="err" role="alert">{msg}</p>}
      {info?.processing.length ? <p className="warn small">기기가 {josa(info.processing.join(', '), '을/를')} 켜 둬서 측정값이 달라질 수 있습니다.</p> : null}
      <div className="an">
        <div className="stack">
          <BigPlot plot={plot} label="RTA와 Spectrum. 공진과 Feedback 자리를 표시합니다." height={phone ? 240 : 340} hold={hold} onHold={setHold} empty={!info && (!can ? <span className="small">이 주소에서는 마이크를 쓸 수 없습니다.</span> : <Btn kind="pri" disabled={busy} onClick={() => void start(micSrc())}><Mic />{busy ? '켜는 중…' : '마이크 시작'}</Btn>)} />
          <div className="plot"><canvas ref={water} className="water" role="img" aria-label="Spectrogram. 위쪽이 최근 소리입니다." /></div>
          <div className="row">
            <Seg label="RTA 간격" value={set.oct} onValue={(oct) => change({ oct })} options={[[1, '1/1'], [3, '1/3'], [6, '1/6'], [12, '1/12']]} />
            <Seg label="평균 시간" value={set.avg} onValue={(avg) => change({ avg })} options={[[0, '바로'], [0.5, '0.5초'], [3, '3초']]} />
            <select aria-label="FFT 크기" style={{ width: 'auto' }} value={set.fftSize} onChange={(e) => change({ fftSize: Number(e.target.value) })}>{[4096, 8192, 16384, 32768].map((n) => <option key={n} value={n}>FFT {n}</option>)}</select>
            <select aria-label="Window" style={{ width: 'auto' }} value={set.win} onChange={(e) => change({ win: e.target.value as WindowName })}>{Object.entries(WINDOWS).filter(([k]) => k !== 'rect').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
          <small>막대는 RTA, 선은 Spectrum입니다. {info ? `${info.label} · ${info.fs / 1000}kHz` : '마이크를 켜거나 파일을 고르면 시작합니다.'} 휴대폰을 가로로 돌리면 RTA만 크게 보입니다.</small>
        </div>
        <div className="stack">
          <div className="meters">
            <div ref={bars} className="stack" style={{ gap: 8 }}>{(info?.channels === 1 ? ['M'] : ['L', 'R']).map((c) => <div className="lm" key={c}><b>{c}</b><div className="track"><i /><u /></div><span>-∞</span></div>)}</div>
            <div className="nums">
              <div><small>LUFS 지금</small><b>{db(side?.lufs.m, -70)}</b></div><div><small>LUFS 3초</small><b>{db(side?.lufs.s, -70)}</b></div>
              <div><small>LUFS 전체</small><b>{db(side?.lufs.i, -70)}</b></div><div><small>True Peak</small><b className={side && side.tp > -1 ? 'err' : ''}>{db(side?.tp)}</b></div>
              <div><small>Clip</small><b className={side?.clips ? 'err' : ''}>{side?.clips ?? 0}</b></div><div><small>Correlation</small><b>{side?.corr == null ? '-' : side.corr.toFixed(2)}</b></div>
            </div>
          </div>
          {linked && info && <TargetPick value={target} onValue={setTarget} />}
          {info && <Findings list={side?.finds ?? []} target={linked ? target : null} wait={side?.wait ?? 0} />}
          {mics.length > 1 && <Field label="마이크">{(id) => <select id={id} value={mic} onChange={(e) => { setMic(e.target.value); if (info) void start(micSrc(e.target.value)) }}><option value="">기본 마이크</option>{mics.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || '이름 없는 마이크'}</option>)}</select>}</Field>}
          <small>숫자는 Digital 신호 크기(dBFS)이며 음압계의 dB SPL이 아닙니다. 휴대폰이나 노트북 마이크는 낮은 소리와 높은 소리를 고르게 담지 못하니 참고용으로 쓰세요. 소리는 저장하거나 보내지 않습니다.</small>
        </div>
      </div>
    </div>
  )
}

/** Spectrogram 한 줄: 아래로 한 칸 밀고 맨 위에 지금 소리를 그린다. 한 색의 밝기로만 크기를 나타낸다. */
let row: ImageData | null = null
function paintRow(c: HTMLCanvasElement, spec: Float32Array, fs: number, n: number) {
  const W = 600, H = 160
  if (c.width !== W) { c.width = W; c.height = H }
  const g = c.getContext('2d')!
  g.drawImage(c, 0, 1)
  row ??= g.createImageData(W, 1)
  for (let x = 0; x < W; x++) {
    const a = Math.max(1, Math.floor((20 * 1000 ** (x / W) * n) / fs)), b = Math.min(spec.length - 1, Math.max(a, Math.floor((20 * 1000 ** ((x + 1) / W) * n) / fs)))
    let v = -200
    for (let k = a; k <= b; k++) if (spec[k] > v) v = spec[k]
    const t = Math.max(0, Math.min(1, (v + 100) / 85))
    row.data.set([20 + 170 * t * t, 21 + 205 * t ** 1.35, 23 + 232 * t ** 0.85, 255], x * 4)
  }
  g.putImageData(row, 0, 0)
}
