import { ChevronLeft, ChevronRight, Lock, LockOpen, Maximize, Mic, Settings2, SlidersVertical, VolumeX, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { bands } from '../audio/dsp'
import { Engine, explain } from '../audio/engine'
import type { Settings } from '../audio/worker'
import { beatMs, fmt, hzLabel } from '../domain/calc'
import { cueName, lenText, left, spare, total } from '../domain/run'
import type { Project, Song } from '../domain/types'
import { getNow, setNow, useNow } from '../store/now'
import { toast } from '../store/store'
import { BigPlot } from '../ui/BigPlot'
import { Btn, cx, IconBtn, Seg, Sheet, Toggle, usePhone } from '../ui/common'
import { go, link } from '../ui/route'
import type { PlotHandle } from '../ui/Spectrum'
import { useInfo, useNum, useVal, x32 } from '../x32/client'
import { inviteCode } from '../x32/Console'
import { openBridge } from '../x32/link'
import { HFader, nameOf, useNames, type Names } from '../x32/Mixer'
import { togglePanic, usePanic } from '../x32/panic'
import { A, AUXS, CHS, colorGroup, colorHex, DCAS, eqBands, FXS, MAIN, stripOf, type Strip } from '../x32/params'
import { Fader, meterAt, put, refuse } from '../x32/parts'
import { applySong, cut } from '../x32/project'
import { useConsoleRta, type Finding } from '../x32/useRta'
import { findsOf } from './Analyzer'

const RTA: Settings = { fftSize: 8192, win: 'hann', oct: 6, avg: 0.5 }
const INPUTS = [...CHS, ...AUXS, ...FXS]
/** 공연 중에 필요한 것만 크게 보여주는 화면. 휴대폰을 가로로 돌리면 RTA만 남는다. */
export function Show({ p }: { p: Project | null }) {
  const pid = p?.id ?? 'none'
  const i = useInfo()
  const now = useNow(pid)
  const names = useNames(p)
  const con = i.status === 'on' && i.bus == null
  const phone = usePhone()
  const [setup, setSetup] = useState(false)
  const [finds, setFinds] = useState<Finding[]>([])
  const [, tick] = useState(0)
  useAwake()
  useEffect(() => { if (i.bridge === 'wait') void openBridge(inviteCode(location.hash) ?? undefined) }, [i.bridge])
  useEffect(() => { const off = [...INPUTS, ...DCAS].map((s) => x32.sub(A.name(s), () => tick((v) => v + 1))); return () => off.forEach((f) => f()) }, [])
  const pins = (now.pins ?? defaults()).map(stripOf).filter((s): s is Strip => !!s)
  const howl = finds.find((f) => f.kind === 'howl')
  return (
    <div className="show">
      <header className="showtop">
        <Clock pid={pid} start={now.start} />
        <span className="grow" />
        {i.status !== 'off' && <span className={`state ${i.status === 'on' ? 'ok' : 'err'}`}><i />{i.status !== 'on' ? '연결 끊김' : i.bridge === 'demo' ? '연습 모드' : 'X32'}</span>}
        {con && <button type="button" className={cx('chip lock', i.locked && 'warn')} aria-label={i.locked ? '잠김: 눌러서 조작' : '조작 중: 눌러서 잠금'} aria-pressed={!i.locked} onClick={() => x32.patch({ locked: !i.locked })}>{i.locked ? <Lock /> : <LockOpen />}<span className="lbl">{i.locked ? '잠김' : '조작 중'}</span></button>}
        {document.fullscreenEnabled && <IconBtn label="전체 화면" className="fsb" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}><Maximize /></IconBtn>}
        <IconBtn label="공연 화면 설정" onClick={() => setSetup(true)}><Settings2 /></IconBtn>
        <IconBtn label="공연 화면 나가기" onClick={() => go(p ? link(p.id, 'cues') : '#/')}><X /></IconBtn>
      </header>
      <Alerts con={con} howl={howl} names={names} lost={i.status === 'lost'} />
      <Songs p={p} con={con} />
      <Rta con={i.status === 'on'} phone={phone} tell={setFinds} />
      {con ? <section className="showmix" aria-label="Fader">
        {phone ? <>{[MAIN, ...pins].map((s) => <HFader big key={s.key} s={s} name={s === MAIN ? 'Main LR' : nameOf(names, s)} addr={A.fader(s)} onAddr={A.on(s)} />)}</>
          : <div className="showstrips">{pins.map((s) => <Big key={s.key} s={s} name={nameOf(names, s)} />)}<Big s={MAIN} name="Main LR" /></div>}
        <MuteAll />
      </section> : i.bus == null && <section className="showmix off"><p className="small">X32에 연결하면 Main, 고른 채널, Mute All, Clip·Feedback 경고가 여기에 나옵니다.</p><Btn onClick={() => go(p ? link(p.id, 'x32') : '#/x32')}><SlidersVertical />X32 연결</Btn></section>}
      {setup && <Setup pid={pid} pins={pins} names={names} con={con} onClose={() => setSetup(false)} />}
    </div>
  )
}
/** 처음에는 노래·말 채널과 이름 붙은 DCA를 보여준다 */
const defaults = () => [...CHS.filter((s) => x32.str(A.name(s)) && ['vocal', 'speech'].includes(colorGroup(x32.num(A.color(s))))).slice(0, 4), ...DCAS.filter((s) => x32.str(A.name(s))).slice(0, 4)].map((s) => s.key)

function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, on = true
    const get = async () => { try { if (document.visibilityState === 'visible') { const l = await navigator.wakeLock?.request('screen'); if (on) lock = l ?? null; else void l?.release() } } catch { /* 배터리 절약 중이면 거절된다 */ } }
    void get()
    document.addEventListener('visibilitychange', get)
    return () => { on = false; document.removeEventListener('visibilitychange', get); void lock?.release() }
  }, [])
}
function Clock({ pid, start }: { pid: string; start: number | null }) {
  const [t, setT] = useState(Date.now())
  useEffect(() => { const k = setInterval(() => setT(Date.now()), 500); return () => clearInterval(k) }, [])
  const s = start ? Math.max(0, Math.floor((t - start) / 1000)) : 0
  const two = (n: number) => String(n).padStart(2, '0')
  return <>
    <time className="clock">{new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
    <button type="button" className="chip" title={start ? '누르면 처음부터 다시 잽니다' : '누르면 공연 시간을 재기 시작합니다'} onClick={() => { const { start: old, cueAt } = getNow(pid); setNow(pid, { start: Date.now(), cueAt: Date.now() }); if (old) toast('시간을 처음부터 다시 잽니다.', () => setNow(pid, { start: old, cueAt })) }}>{start ? `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : '공연 시작'}</button>
  </>
}

/** 지금 손봐야 할 것만 띄운다. 아무 일 없으면 자리도 차지하지 않는다. */
function Alerts({ con, howl, names, lost }: { con: boolean; howl?: Finding; names: Names; lost: boolean }) {
  const clip = useClips(con)
  const main = useNum(A.on(MAIN), 1)
  const [busy, setBusy] = useState(false)
  const less = async (hz: number) => { if (!x32.canWrite) return refuse(); setBusy(true); toast(await cut(MAIN.key, eqBands(MAIN), 'Main LR', hz)); setBusy(false) }
  if (!lost && !howl && !clip.length && (main || !con)) return null
  return (
    <div className="showalerts" role="alert">
      {lost && <div className="bad"><b>콘솔과 연결이 끊겼습니다</b><span>다시 연결하는 중입니다. 소리는 콘솔에서 그대로 나갑니다.</span></div>}
      {con && !main && <div className="bad"><b>Main이 Mute 상태입니다</b></div>}
      {howl && <div className="bad"><b>▲ Feedback {hzLabel(howl.hz)}</b>{con && <Btn disabled={busy} onClick={() => void less(howl.hz)}>Main EQ -3dB</Btn>}</div>}
      {clip.length > 0 && <div className="care"><b>Clip</b><span>{clip.map((k) => stripOf(k)!).map((s) => (s === MAIN ? 'Main LR' : nameOf(names, s))).join(', ')}</span></div>}
    </div>
  )
}
function useClips(on: boolean): string[] {
  const [l, set] = useState('')
  useEffect(() => {
    if (!on) return set('')
    const at = new Map<string, number>()
    const off = x32.onMeter(['/meters/1', '/meters/2'], () => { for (const s of [...CHS, MAIN]) { const [id, idx] = meterAt(s)!; if (idx.some((k) => (x32.meters[id]?.[k] ?? 0) >= 0.99)) at.set(s.key, Date.now()) } })
    const t = setInterval(() => set([...at].filter(([, x]) => Date.now() - x < 4000).map(([k]) => k).slice(0, 6).join()), 300)
    return () => { off(); clearInterval(t) }
  }, [on])
  return useMemo(() => l.split(',').filter(Boolean), [l])
}

function Songs({ p, con }: { p: Project | null; con: boolean }) {
  const now = useNow(p?.id ?? 'none')
  const list = p?.songs ?? []
  if (!p || !list.length) return <section className="showsong none"><p className="small">{p ? 'Cue Sheet에 순서를 넣으면 지금 순서와 다음 순서가 크게 보입니다.' : '프로젝트를 열고 들어오면 Cue Sheet의 순서가 보입니다.'}</p><Btn onClick={() => go(p ? link(p.id, 'cues') : '#/')}>{p ? 'Cue Sheet 열기' : '프로젝트 열기'}</Btn></section>
  const at = Math.max(0, list.findIndex((s) => s.id === now.song))
  const s = list[at], next = list[at + 1] as Song | undefined
  const apply = (x: Song) => { const r = applySong(p, x.id); if (!r) return refuse(); setNow(p.id, { applied: x.id }); toast(`'${cueName(x)}': 안 쓰는 채널 ${r.off}개 Mute, ${r.on}개 켬`) }
  const move = (d: number) => { const x = list[at + d]; if (!x) return; setNow(p.id, { song: x.id, cueAt: Date.now() }); if (con && getNow(p.id).follow) apply(x) }
  return (
    <section className="showsong" aria-label="진행 순서">
      <div className="nowsong" aria-live="polite">
        <small>{at + 1} / {list.length}</small>
        <h1>{cueName(s)}</h1>
        <div className="songfacts">
          {s.key && <b>{s.key}</b>}
          {s.bpm && <b><i className="beat" key={s.id} style={{ animationDuration: `${beatMs(s.bpm)}ms` }} />{s.bpm} <small>BPM</small></b>}
          {s.bpm && <span>점8분 {fmt(beatMs(s.bpm) * 0.75, 0)}ms</span>}
          {s.lead && <span>{s.lead}</span>}
        </div>
        {s.notes && <p>{s.notes}</p>}
        {con && s.off.length > 0 && !now.follow && <Btn aria-pressed={now.applied === s.id} onClick={() => apply(s)}>{now.applied === s.id ? 'Mute 적용됨' : '이 순서에 맞춰 Mute'}</Btn>}
      </div>
      <RunTime p={p} at={at} start={now.start} cueAt={now.cueAt} />
      <div className="songnav">
        <button type="button" disabled={!at} aria-label="이전 순서" onClick={() => move(-1)}><ChevronLeft /></button>
        <button type="button" disabled={!next} aria-label={next ? `다음 순서 ${cueName(next)}` : '마지막 순서'} className="next" onClick={() => move(1)}><span><small>{next ? '다음' : '마지막 순서'}</small>{next && <b>{cueName(next)}{next.key && ` · ${next.key}`}</b>}</span><ChevronRight /></button>
      </div>
    </section>
  )
}

/** 지금 순서가 얼마나 지났는지, 이대로면 몇 시에 끝나는지. 길이를 하나도 안 적었으면 나오지 않는다. */
function RunTime({ p, at, start, cueAt }: { p: Project; at: number; start: number | null; cueAt: number | null }) {
  const [t, setT] = useState(Date.now())
  useEffect(() => { setT(Date.now()); const k = setInterval(() => setT(Date.now()), 1000); return () => clearInterval(k) }, [cueAt, start])
  const all = total(p.songs)
  if (!all.sec) return null
  if (!start) return <div className="runtime"><span>전체 {lenText(all.sec)}</span>{p.startAt && <span>시작 {p.startAt}</span>}{p.endAt && <span>끝나야 하는 시각 {p.endAt}</span>}</div>
  const cur = p.songs[at], spent = Math.max(0, (t - (cueAt ?? start)) / 1000), rest = left(p.songs, at, spent)
  const end = new Date(t + rest.sec * 1000), slack = spare(end, p.endAt)
  return (
    <div className="runtime">
      <span className={cx(cur.sec != null && spent > cur.sec && 'over')}><b>{lenText(Math.floor(spent))}</b>{cur.sec != null && ` / ${lenText(cur.sec)}`}</span>
      <span>예상 종료 <b>{end.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })}</b>{rest.unknown > 0 && ' 이후'}</span>
      {slack != null && <span className={cx(slack < 0 && 'over')}>{slack < 0 ? `${p.endAt}보다 ${-slack}분 넘음` : rest.unknown ? `${p.endAt}까지` : `${slack}분 여유`}</span>}
    </div>
  )
}

function Rta({ con, phone, tell }: { con: boolean; phone: boolean; tell: (l: Finding[]) => void }) {
  const plot = useRef<PlotHandle>(null)
  const [mic, setMic] = useState(false)
  const [busy, setBusy] = useState(false)
  const [hold, setHold] = useState(false)
  const [msg, setMsg] = useState('')
  const ref = useRef({ hz: [] as number[], fs: 48000, hold, shown: 0, tell })
  ref.current.hold = hold
  ref.current.tell = tell
  const [eng] = useState(() => new Engine({
    ended: (why) => { setMic(false); ref.current.tell([]); if (why) setMsg(why) },
    frame: (f) => {
      const l = ref.current
      if (l.hold) return
      const finds = findsOf(f)
      plot.current?.draw({ hz: l.hz, db: f.rta, marks: finds.map((x) => ({ hz: x.hz, kind: x.kind, text: hzLabel(x.hz) })) })
      if (f.time - l.shown < 0.4 && f.time >= l.shown) return
      l.shown = f.time
      l.tell(finds)
    },
  }))
  useEffect(() => () => void eng.stop(), [eng])
  useConsoleRta(con && !mic, plot, hold, tell)
  useEffect(() => { if (!con && !mic) { tell([]); setHold(false) } }, [con, mic]) // eslint-disable-line
  const can = !!navigator.mediaDevices?.getUserMedia
  const start = async () => {
    setMsg(''); setBusy(true); setHold(false); ref.current.shown = 0
    try { ref.current.hz = bands(RTA.oct, ref.current.fs).map((b) => b.fc); const r = await eng.start({ kind: 'mic' }, RTA); ref.current.fs = r.fs; ref.current.hz = bands(RTA.oct, r.fs).map((b) => b.fc); setMic(true) } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setMsg(explain(e)) }
    setBusy(false)
  }
  const pick = (v: string) => { if (v === 'mic') void start(); else { void eng.stop(); setMic(false) } }
  const btn = can ? <Btn kind="pri" disabled={busy} onClick={() => void start()}><Mic />{busy ? '켜는 중…' : '마이크로 RTA 보기'}</Btn> : <span className="small">이 주소에서는 마이크를 쓸 수 없습니다. X32에 연결하면 콘솔 RTA가 나옵니다.</span>
  return (
    <section className="showrta" aria-label="RTA">
      <BigPlot plot={plot} label="RTA. 공진과 Feedback 자리를 표시합니다." height="100%" hold={hold} onHold={setHold}
        extra={con && can ? <Seg label="RTA로 볼 소리" value={mic ? 'mic' : 'con'} onValue={pick} options={[['con', '콘솔'], ['mic', '마이크']]} /> : undefined}
        empty={!con && !mic && <>{btn}{msg && <span className="err small">{msg}</span>}</>} />
      {phone && <small className="turn">휴대폰을 가로로 돌리면 RTA만 크게 보입니다.</small>}
    </section>
  )
}

function Big({ s, name }: { s: Strip; name: string }) {
  const color = colorHex(useVal(A.color(s))), on = useNum(A.on(s), 1)
  return (
    <div className={cx('strip', !on && 'muted')} style={{ '--c': color } as React.CSSProperties}>
      <div className="sname"><small>{s.short}</small><b>{name}</b></div>
      <Fader s={s} addr={A.fader(s)} label={name} color={color} />
      <button type="button" className="mute" aria-pressed={!on} aria-label={`${name} Mute`} onClick={() => put(`${name} ${on ? 'Mute' : '켜기'}`, [[A.on(s), on ? 0 : 1]])}>{on ? 'On' : 'Mute'}</button>
    </div>
  )
}
/** 스치기만 해도 소리가 꺼지지 않게 0.5초 눌러야 Mute된다. 풀 때와 키보드로 누를 때는 바로 된다. */
function MuteAll() {
  const dead = usePanic()
  const { locked } = useInfo()
  const [down, setDown] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined), done = useRef(false)
  const stop = () => { clearTimeout(timer.current); setDown(false) }
  useEffect(() => stop, [])
  return (
    <button type="button" className={cx('muteall', dead && 'on', down && 'down')} aria-pressed={dead} aria-label={dead ? 'Mute 풀기' : 'Mute All'} disabled={locked}
      onPointerDown={(e) => { done.current = false; if (dead || e.button) return; setDown(true); timer.current = setTimeout(() => { done.current = true; setDown(false); void togglePanic() }, 500) }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => { if (done.current) { done.current = false; return } if (dead || !e.detail) void togglePanic(); else toast('Mute All은 0.5초 동안 길게 눌러야 꺼집니다.') }}>
      <VolumeX /><span>{dead ? 'Mute 풀기' : 'Mute All'}{!dead && <small>길게 누르기</small>}</span>
    </button>
  )
}

function Setup({ pid, pins, names, con, onClose }: { pid: string; pins: Strip[]; names: Names; con: boolean; onClose: () => void }) {
  const now = useNow(pid)
  const MAX = 8
  const flip = (k: string) => { const l = pins.map((s) => s.key); if (!l.includes(k) && l.length >= MAX) return toast(`${MAX}개까지 고를 수 있습니다.`); setNow(pid, { pins: l.includes(k) ? l.filter((x) => x !== k) : [...l, k] }) }
  const row = (l: Strip[]) => <div className="row">{l.filter((s) => x32.str(A.name(s))).map((s) => <button type="button" key={s.key} className="chip" aria-pressed={pins.includes(s)} onClick={() => flip(s.key)}>{nameOf(names, s)}</button>)}</div>
  return (
    <Sheet title="공연 화면 설정" onClose={onClose} foot={<Btn kind="pri" onClick={onClose}>완료</Btn>}>
      <Toggle on={now.follow} onValue={(follow) => setNow(pid, { follow })}>순서를 넘기면 안 쓰는 채널도 바로 Mute</Toggle>
      {con ? <>
        <div className="field"><span className="lab">보여줄 채널 ({pins.length}/{MAX})</span>{row(INPUTS)}</div>
        <div className="field"><span className="lab">보여줄 DCA</span>{row(DCAS)}</div>
        {now.pins && <div><Btn kind="ghost" onClick={() => setNow(pid, { pins: null })}>처음 상태로</Btn></div>}
      </> : <p className="small">X32에 연결하면 보여줄 채널과 DCA를 고를 수 있습니다.</p>}
      <small>이 설정은 이 기기에만 저장됩니다. 공연 화면이 열려 있는 동안에는 화면이 꺼지지 않게 합니다(기기가 배터리 절약 중이면 꺼질 수 있습니다).</small>
    </Sheet>
  )
}
