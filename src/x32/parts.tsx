import { useCallback, useEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { toast } from '../store/store'
import { useNum, x32 } from './client'
import { A, dbFader, dbText, faderDb, meterPos, type Range, show, type Strip, type Val } from './params'

export const refuse = () => toast(x32.info.status !== 'on' ? '콘솔과 연결이 끊겨 있습니다.' : '조작이 잠겨 있습니다. 위의 자물쇠를 풀어 주세요.')
/** 콘솔 값을 바꾼다. 잠겨 있으면 알리고 아무것도 하지 않는다. */
export const put = (label: string, list: [string, Val][], key = '') => { if (!x32.set(label, list, key)) refuse() }

interface SlideProps {
  value: number; onValue: (v: number) => void; label: string; text: string; vertical?: boolean; steps?: number; reset?: number; children?: ReactNode; className?: string; color?: string; center?: boolean
  nudge?: (v: number, dir: 1 | -1, big: boolean) => number
}
/** 눌러도 값이 튀지 않고, 끈 만큼만 움직이는 슬라이더. 라이브 중 실수로 누르는 것을 막는다. */
export function Slide({ value, onValue, label, text, vertical, steps = 100, reset, nudge, children, className = '', color, center }: SlideProps) {
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ at: number; from: number; size: number; moved: boolean } | null>(null)
  const cur = useRef(value)
  cur.current = value
  const round = (v: number) => Math.min(1, Math.max(0, Math.round(v * steps) / steps))
  const pos = (e: PointerEvent) => (vertical ? -e.clientY : e.clientX)
  const step = (dir: 1 | -1, big = false) => onValue(nudge ? Math.min(1, Math.max(0, nudge(cur.current, dir, big))) : round(cur.current + (dir * (big ? 10 : 1)) / steps))
  const down = (e: PointerEvent) => {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const r = box.current!.getBoundingClientRect()
    drag.current = { at: pos(e), from: cur.current, size: (vertical ? r.height : r.width) - 26, moved: false }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const by = pos(e) - d.at
    if (!d.moved && Math.abs(by) < 4) return
    d.moved = true
    const v = round(d.from + (by / d.size) * (e.shiftKey ? 0.2 : 1))
    if (v !== cur.current) onValue(v)
  }
  const key = (e: KeyboardEvent) => {
    const k = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 1, PageDown: -1 }[e.key] as 1 | -1 | undefined
    if (k) { e.preventDefault(); e.stopPropagation(); step(k, e.key.startsWith('Page')) }
  }
  const wheel = useRef(step)
  wheel.current = step
  useEffect(() => {
    const el = box.current!
    const f = (e: WheelEvent) => { if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || (!e.altKey && !el.matches(':focus'))) return; e.preventDefault(); wheel.current(e.deltaY < 0 ? 1 : -1) }
    el.addEventListener('wheel', f, { passive: false })
    return () => el.removeEventListener('wheel', f)
  }, [])
  return (
    <div ref={box} className={`slide ${vertical ? 'v' : 'h'} ${center ? 'mid' : ''} ${className}`} role="slider" tabIndex={0} aria-label={label} aria-orientation={vertical ? 'vertical' : 'horizontal'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-valuetext={text}
      style={{ '--at': value, '--c': color } as React.CSSProperties} onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} onKeyDown={key} onDoubleClick={() => reset != null && onValue(reset)}>
      <i className="rail" /><i className="fill" />{children}<i className="cap" />
    </div>
  )
}
/** Fader는 dB 단위로 한 칸씩 움직인다 */
export const faderNudge = (v: number, dir: 1 | -1, big: boolean) => { const d = faderDb(v); return d === -Infinity ? (dir > 0 ? dbFader(-80) : 0) : dbFader(Math.round((d + dir * (big ? 3 : 0.5)) * 2) / 2) }

export function Param({ addr, r, label, who, text }: { addr: string; r: Range; label: string; who: string; text?: (v: number) => string }) {
  const v = useNum(addr)
  return (
    <div className="param"><span>{label}</span>
      <Slide value={v} label={`${who} ${label}`} text={(text ?? ((x) => show(r, x)))(v)} steps={r.steps} center={r.min === -r.max} reset={r.min === -r.max ? 0.5 : undefined} onValue={(x) => put(`${who} ${label}`, [[addr, x]], addr)} />
      <b>{(text ?? ((x) => show(r, x)))(v)}</b></div>
  )
}
export function Sw({ addr, children, label, inv, className = '' }: { addr: string; children: ReactNode; label: string; inv?: boolean; className?: string }) {
  const v = useNum(addr)
  const on = inv ? !v : !!v
  return <button type="button" className={`chip ${className}`} aria-pressed={on} onClick={() => put(label, [[addr, v ? 0 : 1]])}>{children}</button>
}

// 미터 배열에서의 자리
export function meterAt(s: Strip): [string, number[]] | null {
  if (s.kind === 'ch') return ['/meters/1', [s.n - 1]]
  if (s.kind === 'bus') return ['/meters/2', [s.n - 1]]
  if (s.kind === 'mtx') return ['/meters/2', [15 + s.n]]
  if (s.kind === 'main') return ['/meters/2', [22, 23]]
  if (s.kind === 'mono') return ['/meters/2', [24]]
  if (s.kind === 'auxin') return ['/meters/3', [5 + s.n]]
  if (s.kind === 'fxrtn') return ['/meters/3', [13 + s.n]]
  return null
}
const grAt = (s: Strip): [string, number[]] | null => (s.kind === 'ch' ? ['/meters/1', [31 + s.n, 63 + s.n]] : s.kind === 'bus' ? ['/meters/2', [24 + s.n]] : null)
export function useMeter(at: [string, number[]] | null, fn: (v: number[]) => void) {
  const cb = useRef(fn)
  cb.current = fn
  const id = at?.[0], idx = at?.[1].join()
  useEffect(() => {
    if (!id || !idx) return
    const l = idx.split(',').map(Number)
    return x32.onMeter([id], () => cb.current(l.map((k) => x32.meters[id]?.[k] ?? 0)))
  }, [id, idx])
}
/** Level 막대. React를 거치지 않고 바로 그려서 채널이 많아도 끊기지 않는다. */
export function Meter({ s, flat }: { s: Strip; flat?: boolean }) {
  const at = useMemo(() => meterAt(s), [s])
  const refs = useRef<(HTMLElement | null)[]>([])
  const hold = useRef<number[]>([])
  const clip = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  useMeter(at, (v) => {
    v.forEach((x, k) => {
      const p = meterPos(x)
      const h = (hold.current[k] = Math.max(p, (hold.current[k] ?? 0) - 0.035))
      refs.current[k]?.style.setProperty('--v', h.toFixed(3))
      if (x >= 0.99) clip.current = Date.now()
    })
    box.current?.classList.toggle('clip', Date.now() - clip.current < 2000)
  })
  if (!at) return <div className="vu none" />
  return <div ref={box} className={`vu ${flat ? 'flat' : ''}`} aria-hidden>{at[1].map((k, n) => <i key={k} ref={(el) => { refs.current[n] = el }} />)}<em>CLIP</em></div>
}
export function GainReduction({ s, which, label }: { s: Strip; which: 0 | 1; label: string }) {
  const at = useMemo(() => { const g = grAt(s); return g && g[1][s.kind === 'bus' ? 0 : which] != null ? ([g[0], [g[1][s.kind === 'bus' ? 0 : which]]] as [string, number[]]) : null }, [s, which])
  const bar = useRef<HTMLElement>(null), num = useRef<HTMLElement>(null)
  useMeter(at, ([x]) => { const d = Math.max(-30, 20 * Math.log10(Math.max(x, 1e-3))); bar.current?.style.setProperty('--v', String(Math.min(1, -d / 30))); if (num.current) num.current.textContent = `${d > -0.05 ? '0' : d.toFixed(0)}dB` })
  if (!at) return null
  return <div className="param gr"><span>{label}</span><div className="grbar"><i ref={bar} /></div><b ref={num}>0dB</b></div>
}
export function Fader({ s, addr, label, color, all, reset }: { s: Strip; addr: string; label: string; color?: string; all?: (v: number) => [string, number][]; reset?: number }) {
  const v = useNum(addr)
  const set = useCallback((x: number) => put(`${label} Fader`, all ? all(x) : [[addr, x]], addr), [addr, label, all])
  return (
    <div className="fader">
      <Meter s={s} />
      <Slide vertical value={v} text={`${dbText(v)}dB`} label={`${label} Fader`} steps={1023} nudge={faderNudge} reset={reset} onValue={set} color={color}>
        <span className="marks" aria-hidden>{[10, 5, 0, -5, -10, -20, -30, -50].map((d) => <u key={d} style={{ '--at': dbFader(d) } as React.CSSProperties}>{d}</u>)}</span>
      </Slide>
      <b className="db">{dbText(v)}</b>
    </div>
  )
}
export const soloToggle = (s: Strip) => { if (!x32.canWrite) return refuse(); x32.solo(A.solo(s), !x32.num(A.solo(s))) }
