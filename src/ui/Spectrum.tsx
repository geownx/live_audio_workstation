import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { hzLabel, noteName } from '../domain/calc'

export interface Mark { hz: number; kind: 'reso' | 'howl'; text: string }
export interface PlotData { hz: ArrayLike<number>; db: ArrayLike<number>; line?: ArrayLike<number>; lineHz?: (k: number) => number; marks: Mark[] }
export interface PlotHandle { draw(d: PlotData): void }
export const NAMES = { reso: '공진', howl: 'Feedback' } as const
const LO = 20, HI = 20000, TOP = 0

/** RTA 막대 위에 공진(◆)과 Feedback(▲) 자리를 겹쳐 그린다. 매 프레임 그리므로 React 상태를 쓰지 않는다. */
export function Spectrum({ ref, floor = -90, label, height = 300 }: { ref: Ref<PlotHandle>; floor?: number; label: string; height?: number | string }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const last = useRef<PlotData | null>(null)
  const at = useRef<number | null>(null)
  const paint = () => {
    const c = cv.current
    if (!c) return
    const w = c.clientWidth, h = c.clientHeight, r = Math.min(3, devicePixelRatio || 1)
    if (!w || !h) return
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r) }
    const g = c.getContext('2d')!
    g.setTransform(r, 0, 0, r, 0, 0)
    g.clearRect(0, 0, w, h)
    const css = getComputedStyle(c), col = (n: string) => css.getPropertyValue(n).trim()
    // 화면 가득 볼 때는 멀리서도 읽히게 글자를 키운다(styles.css의 --plot-font, --mark-font)
    const fz = parseFloat(col('--plot-font')) || 12, mz = parseFloat(col('--mark-font')) || 12
    const L = fz * 2.9, B = fz + 10, T = mz * 2 + 16
    const x = (hz: number) => L + (Math.log(hz / LO) / Math.log(HI / LO)) * (w - L - 8)
    const y = (d: number) => T + ((TOP - Math.max(floor, Math.min(TOP, d))) / (TOP - floor)) * (h - T - B)
    g.font = `${fz}px ${css.fontFamily}`
    g.lineWidth = 1
    g.strokeStyle = col('--line'); g.fillStyle = col('--dim')
    g.textAlign = 'right'; g.textBaseline = 'middle'
    for (let d = TOP; d >= floor; d -= h < 220 ? 30 : 20) { g.beginPath(); g.moveTo(L, y(d)); g.lineTo(w - 8, y(d)); g.stroke(); g.fillText(String(d), L - 6, y(d)) }
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'
    for (const f of w < 420 ? [50, 200, 1000, 5000] : [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]) g.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x(f), h - 6)
    const d = last.current
    if (!d) return
    const n = Math.min(d.hz.length, d.db.length)
    g.fillStyle = col('--dim')
    for (let k = 0; k < n; k++) {
      const f = d.hz[k], prev = k ? d.hz[k - 1] : f * f / d.hz[k + 1], next = k < n - 1 ? d.hz[k + 1] : f * f / prev
      const a = Math.max(L, x(Math.sqrt(f * prev))), b = x(Math.sqrt(f * next)), top = y(d.db[k])
      const bw = Math.max(1, b - a - (b - a > 5 ? 2 : 0.7))
      if (h - B - top > 0.5) { g.beginPath(); g.roundRect(a, top, bw, h - B - top, [Math.min(4, bw / 2), Math.min(4, bw / 2), 0, 0]); g.fill() }
    }
    if (d.line && d.lineHz) {
      g.strokeStyle = col('--ink'); g.lineWidth = 1.5; g.beginPath()
      let px = -1, best = -999
      for (let k = 1; k < d.line.length; k++) { const f = d.lineHz(k); if (f < LO || f > HI) continue; const X = Math.round(x(f)); if (X !== px) { if (px >= 0) g.lineTo(px, y(best)); px = X; best = d.line[k] } else best = Math.max(best, d.line[k]) }
      g.stroke()
    }
    // 표시는 왼쪽부터, 글자가 겹치면 아래 줄로 내린다
    const ends = [-99, -99]
    g.font = `${mz > 12 ? '700 ' : ''}${mz}px ${css.fontFamily}`
    for (const m of [...d.marks].sort((p, q) => p.hz - q.hz)) {
      const X = x(m.hz), c2 = col(m.kind === 'howl' ? '--err' : '--warn')
      g.strokeStyle = c2; g.lineWidth = 2; g.setLineDash(m.kind === 'reso' ? [4, 3] : [])
      g.beginPath(); g.moveTo(X, T); g.lineTo(X, h - B); g.stroke(); g.setLineDash([])
      const t = `${m.kind === 'howl' ? '▲' : '◆'} ${m.text}`, half = g.measureText(t).width / 2
      const row = X - half > ends[0] + 6 ? 0 : X - half > ends[1] + 6 ? 1 : -1
      if (row < 0) continue
      const tx = Math.min(w - half - 4 - (parseFloat(col('--plot-right')) || 0), Math.max(half + 2, X)) // 오른쪽 위 버튼을 피한다
      ends[row] = tx + half
      g.fillStyle = col('--ink'); g.fillText(t, tx, mz + 2 + row * (mz + 5))
      g.fillStyle = c2; g.fillText(m.kind === 'howl' ? '▲' : '◆', tx - half + g.measureText('◆').width / 2, mz + 2 + row * (mz + 5))
    }
    g.font = `${fz}px ${css.fontFamily}`
    if (at.current != null && at.current > L) {
      const f = LO * (HI / LO) ** ((at.current - L) / (w - L - 8))
      let k = 0
      for (let j = 1; j < n; j++) if (Math.abs(Math.log(d.hz[j] / f)) < Math.abs(Math.log(d.hz[k] / f))) k = j
      const t = `${hzLabel(d.hz[k])} ${noteName(d.hz[k])}  ${d.db[k].toFixed(1)}dB`, tw = g.measureText(t).width + 16
      g.strokeStyle = col('--ink'); g.lineWidth = 1; g.beginPath(); g.moveTo(x(d.hz[k]), T); g.lineTo(x(d.hz[k]), h - B); g.stroke()
      const bx = Math.min(w - tw - 4, Math.max(L, x(d.hz[k]) + 8))
      g.fillStyle = col('--ink'); g.beginPath(); g.roundRect(bx, T + 6, tw, fz + 12, 6); g.fill()
      g.fillStyle = col('--bg'); g.textAlign = 'left'; g.fillText(t, bx + 8, T + fz + 10)
    }
  }
  useImperativeHandle(ref, () => ({ draw(d) { last.current = d; paint() } }))
  useEffect(() => { const o = new ResizeObserver(paint); o.observe(cv.current!); paint(); return () => o.disconnect() }) // eslint-disable-line
  return (
    <div className="plot">
      <canvas ref={cv} style={{ height }} role="img" aria-label={label} onPointerMove={(e) => { at.current = e.clientX - e.currentTarget.getBoundingClientRect().left; paint() }} onPointerLeave={() => { at.current = null; paint() }} />
    </div>
  )
}
