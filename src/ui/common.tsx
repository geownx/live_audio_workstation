import { X } from 'lucide-react'
import { createContext, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GROUPS } from '../domain/catalog'
import type { Group } from '../domain/types'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

export function Btn({ kind = 'plain', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'plain' | 'pri' | 'ghost' | 'danger' }) {
  return <button type="button" {...p} className={cx('btn', kind, className)} />
}
export function IconBtn({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx('icon', className)} />
}
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId()
  return (
    <div className={cx('field', className)}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <small>{hint}</small>}
    </div>
  )
}
export function Text({ value, onValue, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { value: string; onValue: (v: string) => void }) {
  return <input type="text" autoComplete="off" spellCheck={false} {...p} value={value} onChange={(e) => onValue(e.target.value)} />
}
/** 입력하는 동안에는 자유롭게 두고, 올바른 숫자일 때만 반영한다. */
export function Num({ value, onValue, min, max, step, allowEmpty, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  value: number | null; onValue: (v: number | null) => void; min?: number; max?: number; step?: number; allowEmpty?: boolean
}) {
  const [raw, setRaw] = useState<string | null>(null)
  const show = raw ?? (value == null ? '' : String(value))
  return (
    <input type="text" inputMode="decimal" autoComplete="off" {...p} value={show}
      onFocus={(e) => { setRaw(show); e.target.select() }}
      onChange={(e) => {
        setRaw(e.target.value)
        const t = e.target.value.trim()
        if (!t) { if (allowEmpty) onValue(null); return }
        const n = Number(t)
        if (Number.isFinite(n) && (min == null || n >= min) && (max == null || n <= max)) onValue(n)
      }}
      onKeyDown={(e) => {
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && step && value != null) {
          e.preventDefault()
          const n = Math.round((value + (e.key === 'ArrowUp' ? step : -step)) / step) * step
          const v = Number(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)).toFixed(4))
          setRaw(String(v)); onValue(v)
        } else if (e.key === 'Enter') e.currentTarget.blur()
      }}
      onBlur={() => setRaw(null)} />
  )
}
export function Pick<T extends string>({ value, options, onValue, ...p }: { value: T; options: Record<T, string> | readonly T[]; onValue: (v: T) => void; id?: string; 'aria-label'?: string; className?: string; disabled?: boolean }) {
  const list = (Array.isArray(options) ? options.map((x) => [x, x]) : Object.entries(options)) as [T, string][]
  return <select {...p} value={value} onChange={(e) => onValue(e.target.value as T)}>{list.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
}
export function Seg<T extends string | number>({ value, options, onValue, label }: { value: T; options: [T, ReactNode][]; onValue: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([k, v]) => <button type="button" key={k} aria-pressed={k === value} onClick={() => onValue(k)}>{v}</button>)}
    </div>
  )
}
export function Toggle({ on, onValue, children, ...p }: { on: boolean; onValue: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} className="toggle" {...p} onClick={() => onValue(!on)}><i /><span>{children}</span></button>
}
export const GroupTag = ({ g, children }: { g: Group; children?: ReactNode }) => <span className="gtag" data-g={g} title={GROUPS[g]}>{children ?? GROUPS[g]}</span>

export function Sheet({ title, onClose, children, foot, wide }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const el = ref.current!
    ;(el.querySelector<HTMLElement>('[autofocus],[data-focus]') ?? el).focus()
    const key = (e: KeyboardEvent) => {
      if (!el.contains(document.activeElement) && document.activeElement !== document.body) return // 위에 다른 창이 있다
      if (e.key === 'Escape') { e.stopPropagation(); close.current() }
      if (e.key !== 'Tab') return
      const f = [...el.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex="0"]')].filter((x) => !x.hasAttribute('disabled') && x.offsetParent)
      const [a, z] = [f[0], f.at(-1)]
      if (e.shiftKey && (document.activeElement === a || document.activeElement === el)) { e.preventDefault(); z?.focus() }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus() }
    }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); before?.focus?.() }
  }, [])
  return createPortal(
    <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={cx('sheet', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header><h2>{title}</h2><IconBtn label="닫기" onClick={onClose}><X /></IconBtn></header>
        <div className="body">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </div>, document.body)
}

interface Ask { title: string; text: ReactNode; yes: string; danger?: boolean; alt?: string }
type Answer = 'yes' | 'alt' | null
const AskCtx = createContext<(a: Ask) => Promise<Answer>>(async () => null)
export const useAsk = () => useContext(AskCtx)
export function AskHost({ children }: { children: ReactNode }) {
  const [cur, setCur] = useState<(Ask & { done: (a: Answer) => void }) | null>(null)
  const [ask] = useState(() => (a: Ask) => new Promise<Answer>((ok) => setCur({ ...a, done: (r) => { setCur(null); ok(r) } })))
  return (
    <AskCtx.Provider value={ask}>
      {children}
      {cur && (
        <Sheet title={cur.title} onClose={() => cur.done(null)} foot={<>
          <Btn onClick={() => cur.done(null)}>취소</Btn>
          {cur.alt && <Btn onClick={() => cur.done('alt')}>{cur.alt}</Btn>}
          <Btn kind={cur.danger ? 'danger' : 'pri'} data-focus onClick={() => cur.done('yes')}>{cur.yes}</Btn>
        </>}><p>{cur.text}</p></Sheet>
      )}
    </AskCtx.Provider>
  )
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children}</div>
}
export function useMedia(q: string): boolean {
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => { const x = matchMedia(q); const f = () => setM(x.matches); f(); x.addEventListener('change', f); return () => x.removeEventListener('change', f) }, [q])
  return m
}
export const usePhone = () => useMedia('(max-width: 719px)')
export function download(name: string, data: Blob | string, type = 'application/octet-stream') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data)
  const a = document.createElement('a')
  a.href = url
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
