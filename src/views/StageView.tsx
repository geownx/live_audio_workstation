import { josa } from '../domain/josa'
import { AlignHorizontalJustifyCenter, AlignVerticalJustifyCenter, Cable, Copy, Grid3x3, Lock, LockOpen, Magnet, Maximize, MousePointerSquareDashed, Plus, RotateCw, Ruler, Settings2, SlidersHorizontal, Trash2, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as PE } from 'react'
import { fmt, fromUnit, toUnit } from '../domain/calc'
import { GROUPS, ITEM_CATS, ITEM_TYPES, itemType, OUT_KINDS } from '../domain/catalog'
import { addItem, applyDrafts, chName, draftsFrom, linkedCount, removeItems, uid, type Draft } from '../domain/ops'
import type { Project, Stage, StageItem } from '../domain/types'
import { edit, getState, toast, undo, useStore } from '../store/store'
import { Btn, Field, IconBtn, Num, Pick, Sheet, Text, Toggle, useAsk, useMedia, usePhone } from '../ui/common'
import { MicList } from '../ui/forms'
import { go, link } from '../ui/route'
import { ItemIcon, StageArt } from '../ui/symbols'

interface Cam { x: number; y: number; px: number }
type Drag =
  | { mode: 'pan'; at: [number, number]; cam: Cam; moved: boolean }
  | { mode: 'move'; at: [number, number]; from: StageItem[]; moved: boolean; tap: string }
  | { mode: 'rotate' | 'size'; from: StageItem }
  | { mode: 'box'; at: [number, number] }
  | { mode: 'pinch'; d: number; mid: [number, number]; cam: Cam }

export function StageView({ p }: { p: Project }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [cam, setCam] = useState<Cam | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [live, setLive] = useState<Map<string, StageItem> | null>(null)
  const [band, setBand] = useState<[number, number, number, number] | null>(null)
  const [snap, setSnap] = useState(true)
  const [grid, setGrid] = useState(true)
  const [cables, setCables] = useState(false)
  const [multi, setMulti] = useState(false)
  const [sheet, setSheet] = useState<'add' | 'stage' | 'item' | null>(null)
  const [drafts, setDrafts] = useState<Draft[] | null>(null)
  const drag = useRef<Drag | null>(null)
  const pts = useRef(new Map<number, [number, number]>())
  const wide = useMedia('(min-width: 1100px)')
  const phone = usePhone()
  const ask = useAsk()
  const W = p.stage.width * 100, H = p.stage.height * 100

  const fit = () => {
    const r = wrap.current?.getBoundingClientRect()
    if (!r || !r.width || !r.height) return
    const m = phone ? 22 : 54
    const top = phone ? 64 : 62
    const px = Math.max(W / (r.width - 2 * m), H / Math.max(60, r.height - top - (phone ? 84 : 58)))
    setCam({ px, x: W / 2 - (r.width / 2) * px, y: H / 2 - ((r.height + top - (phone ? 70 : 34)) / 2) * px })
  }
  useLayoutEffect(fit, [p.id, W, H, phone]) // eslint-disable-line
  useEffect(() => {
    let w = wrap.current!.clientWidth
    const ro = new ResizeObserver(() => { const n = wrap.current?.clientWidth ?? 0; if (n && n !== w) { w = n; fit() } })
    ro.observe(wrap.current!)
    return () => ro.disconnect()
  }, [W, H, phone]) // eslint-disable-line
  useEffect(() => { setSel((s) => { const n = new Set([...s].filter((i) => p.items.some((x) => x.id === i))); return n.size === s.size ? s : n }) }, [p.items])

  const c = cam ?? { x: 0, y: 0, px: 1 }
  const local = (e: { clientX: number; clientY: number }): [number, number] => { const r = wrap.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const world = ([x, y]: [number, number], k = c): [number, number] => [k.x + x * k.px, k.y + y * k.px]
  const zoom = (f: number, at?: [number, number]) => setCam((k) => {
    if (!k) return k
    const r = wrap.current!.getBoundingClientRect()
    const [ax, ay] = at ?? [r.width / 2, r.height / 2]
    const px = Math.min(6, Math.max(0.12, k.px / f))
    return { px, x: k.x + ax * (k.px - px), y: k.y + ay * (k.px - px) }
  })
  useEffect(() => {
    const el = wrap.current!
    const f = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 50) zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), local(e))
      else setCam((k) => k && { ...k, x: k.x + e.deltaX * k.px, y: k.y + e.deltaY * k.px })
    }
    el.addEventListener('wheel', f, { passive: false })
    return () => el.removeEventListener('wheel', f)
  }, [])
  const S = (v: number) => (snap ? Math.round(v / p.stage.grid / 0.5) * p.stage.grid * 0.5 : Math.round(v * 100) / 100)

  const down = (e: PE) => {
    if (e.button === 2) return
    const at = local(e)
    wrap.current!.setPointerCapture(e.pointerId)
    pts.current.set(e.pointerId, at)
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()]
      setLive(null); setBand(null)
      drag.current = { mode: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], cam: c }
      return
    }
    if (pts.current.size > 2) return
    const t = e.target as Element
    const h = t.closest('[data-handle]')?.getAttribute('data-handle')
    const one = sel.size === 1 ? p.items.find((i) => sel.has(i.id)) : null
    if (h && one) { drag.current = { mode: h as 'rotate' | 'size', from: one }; return }
    const id = t.closest('[data-item]')?.getAttribute('data-item')
    if (id) {
      const add = e.shiftKey || multi
      const next = sel.has(id) ? sel : add ? new Set([...sel, id]) : new Set([id])
      if (next !== sel) setSel(next)
      drag.current = { mode: 'move', at: world(at), from: p.items.filter((i) => next.has(i.id) && !i.locked), moved: false, tap: sel.has(id) ? id : '' }
    } else if (multi || e.shiftKey) drag.current = { mode: 'box', at: world(at) }
    else drag.current = { mode: 'pan', at, cam: c, moved: false }
  }
  const move = (e: PE) => {
    if (!pts.current.has(e.pointerId)) return
    const at = local(e)
    pts.current.set(e.pointerId, at)
    const d = drag.current
    if (!d) return
    if (d.mode === 'pinch') {
      const [a, b] = [...pts.current.values()]
      if (!b) return
      const px = Math.min(6, Math.max(0.12, (d.cam.px * d.d) / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1]))))
      const [wx, wy] = world(d.mid, d.cam)
      return setCam({ px, x: wx - ((a[0] + b[0]) / 2) * px, y: wy - ((a[1] + b[1]) / 2) * px })
    }
    if (d.mode === 'pan') {
      if (!d.moved && Math.hypot(at[0] - d.at[0], at[1] - d.at[1]) < 5) return
      d.moved = true
      return setCam({ ...d.cam, x: d.cam.x - (at[0] - d.at[0]) * d.cam.px, y: d.cam.y - (at[1] - d.at[1]) * d.cam.px })
    }
    const [wx, wy] = world(at)
    if (d.mode === 'box') return setBand([Math.min(wx, d.at[0]), Math.min(wy, d.at[1]), Math.abs(wx - d.at[0]), Math.abs(wy - d.at[1])])
    if (d.mode === 'move') {
      const dx = (wx - d.at[0]) / 100, dy = (wy - d.at[1]) / 100
      if (!d.moved && Math.hypot(dx, dy) * 100 < 5 * c.px) return
      d.moved = true
      const f = d.from[0]
      if (!f) return
      const sx = S(f.x + dx) - f.x, sy = S(f.y + dy) - f.y
      return setLive(new Map(d.from.map((i) => [i.id, { ...i, x: i.x + sx, y: i.y + sy }])))
    }
    const i = d.from
    const vx = wx / 100 - i.x, vy = wy / 100 - i.y
    if (d.mode === 'rotate') {
      const a = (Math.atan2(vx, -vy) * 180) / Math.PI
      const step = snap ? 15 : 1
      return setLive(new Map([[i.id, { ...i, rot: ((Math.round(a / step) * step) + 360) % 360 }]]))
    }
    const r = (-i.rot * Math.PI) / 180
    const w = Math.max(0.15, Math.abs(vx * Math.cos(r) - vy * Math.sin(r)) * 2), hh = Math.max(0.15, Math.abs(vx * Math.sin(r) + vy * Math.cos(r)) * 2)
    // 바닥에 까는 단상만 가로세로를 따로 바꾸고, 나머지는 비율을 지킨다
    const free = itemType(i.type).under || i.type === 'note'
    const k = Math.max(w / i.w, hh / i.h)
    setLive(new Map([[i.id, { ...i, w: Math.round((free ? w : i.w * k) * 20) / 20, h: Math.round((free ? hh : i.h * k) * 20) / 20 }]]))
  }
  const up = (e: PE) => {
    pts.current.delete(e.pointerId)
    const d = drag.current
    if (d?.mode === 'pinch') { if (!pts.current.size) drag.current = null; return }
    drag.current = null
    if (e.type === 'pointercancel') { setLive(null); setBand(null); return }
    if (d?.mode === 'pan' && !d.moved) setSel(new Set())
    if (d?.mode === 'move' && !d.moved && d.tap) {
      if (e.shiftKey || multi) setSel(new Set([...sel].filter((x) => x !== d.tap)))
      else if (sel.size > 1) setSel(new Set([d.tap]))
      else if (!wide) setSheet('item')
    }
    if (band) {
      const [x, y, w, h] = band
      setSel(new Set([...sel, ...p.items.filter((i) => i.x * 100 > x && i.x * 100 < x + w && i.y * 100 > y && i.y * 100 < y + h).map((i) => i.id)]))
      setBand(null)
    }
    if (live) { const m = live; edit((q) => ({ ...q, items: q.items.map((i) => m.get(i.id) ?? i) })); setLive(null) }
  }

  const items = p.items.filter((i) => sel.has(i.id))
  const patch = (fn: (i: StageItem) => Partial<StageItem>, key?: string) => edit((q) => ({ ...q, items: q.items.map((i) => (sel.has(i.id) ? { ...i, ...fn(i) } : i)) }), key)
  const remove = async () => {
    const ids = items.filter((i) => !i.locked).map((i) => i.id)
    if (!ids.length) return items.length ? toast('잠긴 장비입니다. 잠금을 풀고 지워 주세요.') : undefined
    const n = linkedCount(p, ids)
    let both = false
    if (n.channels + n.outputs + n.boxes) {
      const what = [n.channels && `입력 채널 ${n.channels}개`, n.outputs && `출력 ${n.outputs}개`, n.boxes && `Stagebox ${n.boxes}개`].filter(Boolean).join(', ')
      const a = await ask({ title: '장비 삭제', text: `${josa(what, '이/가')} 연결돼 있습니다. 같이 지울까요?`, yes: '같이 삭제', alt: '장비만 삭제', danger: true })
      if (!a) return
      both = a === 'yes'
    }
    edit((q) => removeItems(q, ids, both))
    setSheet(null)
    toast(`장비 ${ids.length}개를 지웠습니다.`, undo)
  }
  const copy = () => {
    const fresh = items.map((i) => ({ ...i, id: uid(), x: i.x + 0.5, y: i.y + 0.5, locked: false }))
    if (!fresh.length) return
    edit((q) => ({ ...q, items: [...q.items, ...fresh] }))
    setSel(new Set(fresh.map((i) => i.id)))
  }
  const align = (k: 'x' | 'y') => { const m = items.reduce((s, i) => s + i[k], 0) / items.length; patch(() => ({ [k]: S(m) })) }
  const place = (key: string, at?: [number, number]) => {
    const r = wrap.current!.getBoundingClientRect()
    let [x, y] = at ?? world([r.width / 2, r.height / 2]).map((v) => v / 100) as [number, number]
    x = S(Math.min(p.stage.width - 0.2, Math.max(0.2, x))); y = S(Math.min(p.stage.height - 0.2, Math.max(0.2, y)))
    if (!at) while (p.items.some((i) => Math.hypot(i.x - x, i.y - y) < 0.3)) { x += 0.5; y += 0.25 }
    let id = ''
    edit((q) => { const n = addItem(q, key, x, y); id = n.item.id; return n.project })
    setSel(new Set([id]))
    setSheet(null)
  }
  const makeCh = (ids?: string[]) => { const d = draftsFrom(p, ids); if (d.length) { setSheet(null); setDrafts(d) } else toast('새로 만들 채널이 없습니다. 모든 장비가 이미 연결돼 있습니다.') }

  const acts = useRef({ remove, copy, patch, items })
  acts.current = { remove, copy, patch, items }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input,textarea,select,[role=dialog]')) return
      const a = acts.current
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (mod && key === 'a') { e.preventDefault(); setSel(new Set((getState().projects[p.id]?.items ?? []).map((i) => i.id))) }
      else if (!a.items.length) return
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); void a.remove() }
      else if (mod && key === 'd') { e.preventDefault(); a.copy() }
      else if (e.key === 'Escape') setSel(new Set())
      else if (key === 'r' && !mod) a.patch((i) => (i.locked ? {} : { rot: (i.rot + (e.shiftKey ? 345 : 15)) % 360 }))
      else if (arrow) { e.preventDefault(); const n = e.shiftKey ? 0.5 : 0.1; a.patch((i) => (i.locked ? {} : { x: Math.round((i.x + arrow[0] * n) * 100) / 100, y: Math.round((i.y + arrow[1] * n) * 100) / 100 }), 'nudge') }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [p.id])

  const one = items.length === 1 ? (live?.get(items[0].id) ?? items[0]) : null
  const r = wrap.current?.getBoundingClientRect()
  const pending = useMemo(() => draftsFrom(p).length, [p])
  const Handles = one && !one.locked && (() => {
    const w = one.w * 50 + 4 * c.px, h = one.h * 50 + 4 * c.px, k = c.px
    return (
      <g transform={`translate(${one.x * 100} ${one.y * 100}) rotate(${one.rot})`}>
        <path d={`M0 ${-h}V${-h - 24 * k}`} stroke="var(--sel)" strokeWidth={1.5 * k} />
        <g data-handle="rotate" style={{ cursor: 'grab' }}><circle cy={-h - 24 * k} r={20 * k} fill="transparent" /><circle cy={-h - 24 * k} r={7 * k} fill="var(--sel)" /></g>
        <g data-handle="size" style={{ cursor: 'nwse-resize' }}><circle cx={w} cy={h} r={18 * k} fill="transparent" /><rect x={w - 5 * k} y={h - 5 * k} width={10 * k} height={10 * k} fill="var(--sel)" /></g>
      </g>
    )
  })()
  const inspector = items.length ? <ItemPanel p={p} items={items} patch={patch} remove={remove} copy={copy} align={align} makeCh={makeCh} /> : <StagePanel p={p} pending={pending} makeCh={() => makeCh()} />

  return (
    <div className="stage">
      <div className="palette"><Palette onAdd={place} /></div>
      <div className="canvas" ref={wrap} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onDragOver={(e) => e.dataTransfer.types.includes('law/item') && e.preventDefault()}
        onDrop={(e) => { const k = e.dataTransfer.getData('law/item'); if (k) { e.preventDefault(); const [x, y] = world(local(e)); place(k, [x / 100, y / 100]) } }}>
        {cam && r && (
          <svg viewBox={`${c.x} ${c.y} ${r.width * c.px} ${r.height * c.px}`} preserveAspectRatio="none" aria-label="무대 배치도">
            <StageArt p={p} o={{ px: c.px, labels: true, cables, grid, selected: sel, live: live ?? undefined }} />
            {Handles}
            {band && <rect x={band[0]} y={band[1]} width={band[2]} height={band[3]} fill="var(--sel)" fillOpacity="0.08" stroke="var(--sel)" strokeWidth={c.px} />}
          </svg>
        )}
        <div className="tools" onPointerDown={(e) => e.stopPropagation()}>
          <div>
            <IconBtn label="축소" onClick={() => zoom(1 / 1.3)}><ZoomOut /></IconBtn><IconBtn label="전체 보기" onClick={fit}><Maximize /></IconBtn><IconBtn label="확대" onClick={() => zoom(1.3)}><ZoomIn /></IconBtn>
          </div>
          <div>
            <IconBtn label="격자에 맞추기" aria-pressed={snap} onClick={() => setSnap(!snap)}><Magnet /></IconBtn>
            {!phone && <IconBtn label="격자 보기" aria-pressed={grid} onClick={() => setGrid(!grid)}><Grid3x3 /></IconBtn>}
            <IconBtn label="케이블 보기" aria-pressed={cables} onClick={() => setCables(!cables)}><Cable /></IconBtn>
            <IconBtn label="여러 개 고르기" aria-pressed={multi} onClick={() => { setMulti(!multi); if (!multi) toast('장비를 하나씩 누르거나 빈 곳을 끌어서 묶어 고르세요.') }}><MousePointerSquareDashed /></IconBtn>
          </div>
          {!wide && <div>{items.length ? <><IconBtn label="속성" onClick={() => setSheet('item')}><SlidersHorizontal /></IconBtn>{!phone && <><IconBtn label="15도 돌리기" onClick={() => patch((i) => (i.locked ? {} : { rot: (i.rot + 15) % 360 }))}><RotateCw /></IconBtn><IconBtn label="복제" onClick={copy}><Copy /></IconBtn></>}<IconBtn label="삭제" onClick={() => void remove()}><Trash2 /></IconBtn></> : <IconBtn label="무대 설정" onClick={() => setSheet('stage')}><Settings2 /></IconBtn>}</div>}
        </div>
        {!wide && <div className="fab row" onPointerDown={(e) => e.stopPropagation()}>{pending > 0 && <Btn onClick={() => makeCh()}>채널 만들기 {pending}</Btn>}<Btn kind="pri" onClick={() => setSheet('add')}><Plus />장비</Btn></div>}
      </div>
      {wide && <aside className="side">{inspector}</aside>}
      {sheet === 'add' && <Sheet title="장비 추가" onClose={() => setSheet(null)} wide><div className="palette" style={{ border: 0, padding: 0 }}><Palette onAdd={place} big /></div></Sheet>}
      {(sheet === 'stage' || (sheet === 'item' && items.length > 0)) && !wide && <Sheet title={sheet === 'stage' ? '무대 설정' : items.length > 1 ? `장비 ${items.length}개` : items[0].label} onClose={() => setSheet(null)}>{inspector}</Sheet>}
      {drafts && <DraftSheet p={p} drafts={drafts} setDrafts={setDrafts} />}
      <MicList />
    </div>
  )
}

function Palette({ onAdd, big }: { onAdd: (k: string) => void; big?: boolean }) {
  const [q, setQ] = useState('')
  const list = ITEM_TYPES.filter((t) => !q || `${t.name} ${t.find ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <>
      <input type="search" aria-label="장비 찾기" placeholder="장비 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      {ITEM_CATS.map((cat) => {
        const l = list.filter((t) => t.cat === cat)
        return l.length > 0 && (
          <div key={cat}><div className="cap">{cat}</div><div className="items" style={big ? { gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))' } : undefined}>
            {l.map((t) => <button type="button" key={t.key} draggable={!big} onDragStart={(e) => { e.dataTransfer.setData('law/item', t.key); e.dataTransfer.effectAllowed = 'copy' }} onClick={() => onAdd(t.key)}><ItemIcon type={t.key} />{t.name}</button>)}
          </div></div>
        )
      })}
      {!list.length && <p className="small" style={{ padding: 8 }}>찾는 장비가 없으면 '메모'를 놓고 이름을 바꿔 쓰세요.</p>}
    </>
  )
}
function StagePanel({ p, pending, makeCh }: { p: Project; pending: number; makeCh: () => void }) {
  const u = p.stage.unit
  const set = (s: Partial<Stage>, key?: string) => edit((q) => ({ ...q, stage: { ...q.stage, ...s } }), key)
  const len = (k: 'width' | 'height') => (i: string) => <Num id={i} value={Number(fmt(toUnit(p.stage[k], u), 2))} min={1} max={u === 'ft' ? 650 : 200} step={0.5} onValue={(v) => v && set({ [k]: fromUnit(v, u) }, `stage-${k}`)} />
  return (
    <>
      <h2>무대</h2>
      <div className="two"><Field label={`가로 (${u})`}>{len('width')}</Field><Field label={`세로 (${u})`}>{len('height')}</Field></div>
      <div className="two">
        <Field label="단위">{(i) => <Pick id={i} value={u} options={{ m: '미터', ft: '피트' }} onValue={(unit) => set({ unit })} />}</Field>
        <Field label="앞쪽 모양">{(i) => <Pick id={i} value={p.stage.shape} options={{ rect: '직사각형', curve: '둥근 앞무대', thrust: '돌출 무대' }} onValue={(shape) => set({ shape })} />}</Field>
      </div>
      <Field label="격자 간격">{(i) => <Pick id={i} value={String(p.stage.grid)} options={{ '0.25': '25cm', '0.5': '50cm', '1': '1m' }} onValue={(v) => set({ grid: Number(v) })} />}</Field>
      <Btn kind={pending ? 'pri' : 'plain'} onClick={makeCh}><Plus />배치도로 채널 만들기{pending ? ` (${pending})` : ''}</Btn>
      <small><Ruler style={{ width: 15, height: 15, verticalAlign: -2 }} /> 장비를 고르면 위쪽 점으로 돌리고, 모서리 점으로 크기를 바꿀 수 있습니다.</small>
    </>
  )
}
function ItemPanel({ p, items, patch, remove, copy, align, makeCh }: { p: Project; items: StageItem[]; patch: (f: (i: StageItem) => Partial<StageItem>, key?: string) => void; remove: () => void; copy: () => void; align: (k: 'x' | 'y') => void; makeCh: (ids: string[]) => void }) {
  const one = items.length === 1 ? items[0] : null
  const locked = items.every((i) => i.locked)
  const ids = items.map((i) => i.id)
  const ch = p.channels.filter((c) => c.itemId && ids.includes(c.itemId)), out = p.outputs.filter((o) => o.itemId && ids.includes(o.itemId))
  const can = draftsFrom(p, ids).length
  const u = p.stage.unit
  const num = (k: 'x' | 'y') => (i: string) => <Num id={i} value={Number(fmt(toUnit(one![k], u), 2))} step={0.1} min={-50} max={650} onValue={(v) => v != null && patch(() => ({ [k]: fromUnit(v, u) }), `${k}-${one!.id}`)} />
  return (
    <>
      {one ? (
        <>
          <Field label="이름">{(i) => <Text id={i} value={one.label} onValue={(label) => patch(() => ({ label }), `label-${one.id}`)} />}</Field>
          <Field label="담당자">{(i) => <Text id={i} value={one.person} onValue={(person) => patch(() => ({ person }), `person-${one.id}`)} />}</Field>
          <div className="two"><Field label={`왼쪽에서 (${u})`}>{num('x')}</Field><Field label={`뒤에서 (${u})`}>{num('y')}</Field></div>
          <Field label="방향 (도)">{(i) => <Num id={i} value={Math.round(one.rot)} min={0} max={360} step={15} onValue={(v) => v != null && patch(() => ({ rot: v % 360 }), `rot-${one.id}`)} />}</Field>
        </>
      ) : <><h2>장비 {items.length}개</h2><div className="row"><Btn onClick={() => align('y')}><AlignVerticalJustifyCenter />가로줄 맞춤</Btn><Btn onClick={() => align('x')}><AlignHorizontalJustifyCenter />세로줄 맞춤</Btn></div></>}
      {can > 0 && <Btn kind="pri" onClick={() => makeCh(ids)}><Plus />채널·출력 만들기 ({can})</Btn>}
      {(ch.length > 0 || out.length > 0) && (
        <div className="field"><span className="lab">연결된 채널</span><div className="row">
          {ch.map((c) => <button type="button" key={c.id} className="chip" onClick={() => go(link(p.id, 'inputs'))}>{p.channels.indexOf(c) + 1} {chName(c)}</button>)}
          {out.map((o) => <button type="button" key={o.id} className="chip" onClick={() => go(link(p.id, 'outputs'))}>{OUT_KINDS[o.kind]}{o.bus ? ` ${o.bus}` : ''} {chName(o)}</button>)}
        </div></div>
      )}
      <Toggle on={locked} onValue={(v) => patch(() => ({ locked: v }))}>{locked ? <Lock style={{ width: 16, height: 16, verticalAlign: -3 }} /> : <LockOpen style={{ width: 16, height: 16, verticalAlign: -3 }} />} 위치 잠금</Toggle>
      <div className="row"><Btn onClick={copy}><Copy />복제</Btn><Btn onClick={() => void remove()}><Trash2 />삭제</Btn></div>
    </>
  )
}

/** 채널을 만들기 전에 이름·마이크를 확인하는 창 */
function DraftSheet({ p, drafts, setDrafts }: { p: Project; drafts: Draft[]; setDrafts: (d: Draft[] | null) => void }) {
  const gear = useStore((s) => s.lib.gear)
  const set = (k: string, v: Partial<Draft>) => setDrafts(drafts.map((d) => (d.key === k ? { ...d, ...v } : d)))
  const n = drafts.filter((d) => d.use).reduce((s, d) => s + (d.stereo ? 2 : 1), 0)
  const Row = (d: Draft) => (
    <div key={d.key} className="row nowrap" style={{ opacity: d.use ? 1 : 0.45, alignItems: 'start' }}>
      <input type="checkbox" aria-label={`${d.name} 만들기`} checked={d.use} style={{ marginTop: 11 }} onChange={(e) => set(d.key, { use: e.target.checked })} />
      <div className="grow" style={{ display: 'grid', gridTemplateColumns: d.target === 'in' ? 'repeat(auto-fit, minmax(150px, 1fr))' : '1fr', gap: 8 }}>
        <Text aria-label="이름" value={d.name} onValue={(name) => set(d.key, { name })} />
        {d.target === 'in' && <Text aria-label="마이크·DI" list="mics" value={d.mic} onValue={(mic) => set(d.key, { mic })} />}
      </div>
      <button type="button" className="chip" aria-pressed={d.stereo} title="Stereo" onClick={() => set(d.key, { stereo: !d.stereo })}>L/R</button>
    </div>
  )
  const ins = drafts.filter((d) => d.target === 'in'), outs = drafts.filter((d) => d.target === 'out')
  return (
    <Sheet title="채널 만들기" wide onClose={() => setDrafts(null)} foot={<Btn kind="pri" disabled={!n} onClick={() => { edit((q) => applyDrafts(q, drafts, gear)); setDrafts(null); toast(`채널·출력 ${n}개를 만들었습니다. Patch에서 포트를 배정하세요.`, undo) }}>{n}개 만들기</Btn>}>
      <p className="small">배치도에 있지만 아직 채널이 없는 장비입니다. 확인하고 필요한 것만 만드세요. 지금 입력은 {p.channels.length}개입니다.</p>
      {ins.length > 0 && <><h3>입력</h3>{ins.map(Row)}</>}
      {outs.length > 0 && <><h3>출력</h3>{outs.map(Row)}</>}
      <small>채널 색은 종류에 따라 정해집니다: {[...new Set(ins.map((d) => GROUPS[d.group]))].join(', ') || '없음'}</small>
    </Sheet>
  )
}
