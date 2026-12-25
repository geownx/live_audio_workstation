import { useEffect, useRef, type RefObject } from 'react'
import { ResonanceFinder, type Reso } from '../audio/resonance'
import { hzLabel } from '../domain/calc'
import type { PlotHandle } from '../ui/Spectrum'
import { x32 } from './client'
import { RTA_HZ, RtaHowl } from './params'

export interface Finding { kind: 'reso' | 'howl'; hz: number; over: number; q: number; share?: number; secs?: number; cut: number }
/** 콘솔 RTA를 받아 그리고 공진과 Feedback을 찾는다. 목록은 0.4초마다 알린다. */
export function useConsoleRta(on: boolean, plot: RefObject<PlotHandle | null>, hold: boolean, tell: (list: Finding[], wait: number) => void) {
  const reso = useRef(new ResonanceFinder(RTA_HZ))
  const cb = useRef(tell), stop = useRef(hold)
  cb.current = tell
  stop.current = hold
  useEffect(() => {
    if (!on) return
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
      cb.current([...hs.map((h): Finding => ({ kind: 'howl', hz: h.hz, over: h.over, q: 7, secs: h.secs, cut: -3 })), ...found.map((r): Finding => ({ kind: 'reso', hz: r.hz, over: r.over, q: r.q, share: r.share, cut: r.cut }))], Math.min(1, reso.current.heard / reso.current.needs))
    })
  }, [on, plot])
  return { reset: () => { reso.current.reset(); cb.current([], 0) } }
}
