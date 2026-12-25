import { Maximize2, Minimize2, Pause, Play } from 'lucide-react'
import { useEffect, useState, type ReactNode, type Ref } from 'react'
import { cx, IconBtn } from './common'
import { Spectrum, type PlotHandle } from './Spectrum'

/** RTA 그림. 휴대폰을 가로로 돌리면 다른 것은 모두 가리고 RTA만 화면에 가득 채운다(styles.css의 .rtabig). */
export function BigPlot({ plot, label, height, hold, onHold, extra, empty }: { plot: Ref<PlotHandle>; label: string; height: number | string; hold: boolean; onHold: (v: boolean) => void; extra?: ReactNode; empty?: ReactNode }) {
  const [full, setFull] = useState(false)
  useEffect(() => {
    if (!full) return
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [full])
  return (
    <div className={cx('rtabig', full && 'full')}>
      <Spectrum ref={plot} label={label} height={height} />
      <div className="bigctl">
        {extra}
        {!empty && <IconBtn label={hold ? '다시 보기' : '화면 멈춤'} aria-pressed={hold} onClick={() => onHold(!hold)}>{hold ? <Play /> : <Pause />}</IconBtn>}
        <IconBtn label={full ? '작게 보기' : 'RTA만 크게'} className="fs" onClick={() => setFull(!full)}>{full ? <Minimize2 /> : <Maximize2 />}</IconBtn>
      </div>
      {empty && <div className="bigempty">{empty}</div>}
    </div>
  )
}
