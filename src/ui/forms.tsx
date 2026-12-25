import { Copy, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CONNECTORS, GROUPS, MIC_KINDS, OUT_KINDS, OUT_USES, PHANTOMS, phantomFor } from '../domain/catalog'
import { findConsole, limit } from '../domain/consoles'
import { chName, duplicateChannel, mates, numberBuses, pad, patchChannel, patchOutput, portLabel, removeChannels, removeOutputs, toggleOutStereo, toggleStereo } from '../domain/ops'
import type { Channel, Output, PortRef, Project } from '../domain/types'
import { edit, toast, undo, useStore } from '../store/store'
import { Btn, Field, Num, Pick, Seg, Sheet, Text, Toggle } from './common'

/** 콘솔을 안 골랐거나 사양이 미확인이면 넉넉하게 보여준다 */
export function useLocalPorts(p: Project): { ins: number; outs: number; known: boolean; name: string | null } {
  const lib = useStore((s) => s.lib)
  const c = findConsole(lib, p.consoleId)
  const ins = limit(c?.specs.localIn), outs = limit(c?.specs.localOut)
  return { ins: ins ?? 32, outs: outs ?? 16, known: ins != null && outs != null, name: c?.model ?? null }
}
export const MicList = () => {
  const gear = useStore((s) => s.lib.gear)
  return <datalist id="mics">{gear.filter((g) => MIC_KINDS.includes(g.kind)).map((g) => <option key={g.id} value={g.name} />)}</datalist>
}
/** 마이크를 바꾸면 48V도 종류에 맞춰 바꾼다. 목록에 없는 이름이면 그대로 둔다. */
export function setMic(id: string, mic: string, gear: { name: string; kind: Parameters<typeof phantomFor>[0] }[]) {
  const g = gear.find((x) => x.name === mic)
  edit((p) => patchChannel(p, id, g ? { mic, phantom: phantomFor(g.kind) } : { mic }), `mic-${id}`)
}

export function PortSheet({ p, dir, value, me, onPick, onClose }: { p: Project; dir: 'in' | 'out'; value: PortRef; me: string; onPick: (r: PortRef) => void; onClose: () => void }) {
  const local = useLocalPorts(p)
  const [box, setBox] = useState(value.port != null || !p.boxes.length ? value.box : p.boxes[0].id)
  const b = p.boxes.find((x) => x.id === box)
  const n = b ? (dir === 'in' ? b.ins : b.outs) : dir === 'in' ? local.ins : local.outs
  const users = (port: number) => dir === 'in'
    ? p.channels.filter((c) => c.src.box === box && c.src.port === port).map((c) => ({ id: c.id, name: chName(c), g: c.group }))
    : p.outputs.filter((o) => o.dest.box === box && o.dest.port === port).map((o) => ({ id: o.id, name: chName(o), g: 'etc' as const }))
  return (
    <Sheet title={dir === 'in' ? '입력 포트 고르기' : '출력 포트 고르기'} onClose={onClose} wide foot={value.port != null && <Btn onClick={() => { onPick({ ...value, port: null }); onClose() }}>배정 해제</Btn>}>
      <Seg label="장치" value={box} onValue={setBox} options={[...p.boxes.map((x): [string, string] => [x.id, x.name]), ['local', `Local${local.name ? ` (${local.name})` : ''}`]]} />
      {box === 'local' && !local.known && <small>콘솔 사양을 몰라서 {n}개로 보여드립니다.</small>}
      <div className="ports">
        {Array.from({ length: n }, (_, i) => i + 1).map((port) => {
          const u = users(port)
          const mine = u.some((x) => x.id === me)
          return (
            <button type="button" key={port} className={`port ${u.length ? 'used' : ''}`} data-g={u[0]?.g} aria-pressed={mine} style={mine ? { boxShadow: 'inset 0 0 0 2px var(--sel)' } : undefined} onClick={() => { onPick({ box, port }); onClose() }}>
              <span>{pad(port)}</span><b>{u.length ? u.map((x) => x.name).join(', ') : '비어 있음'}</b>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}
export function PortButton({ p, dir, item }: { p: Project; dir: 'in' | 'out'; item: Channel | Output }) {
  const [open, setOpen] = useState(false)
  const r = 'src' in item ? item.src : item.dest
  return (
    <>
      <button type="button" className={`chip ${r.port == null ? 'empty-port' : ''}`} onClick={() => setOpen(true)}>{portLabel(p, r)}</button>
      {open && <PortSheet p={p} dir={dir} value={r} me={item.id} onClose={() => setOpen(false)} onPick={(v) => edit((q) => (dir === 'in' ? patchChannel(q, item.id, { src: v }) : patchOutput(q, item.id, { dest: v })))} />}
    </>
  )
}

export function ChannelForm({ p, id, onGone }: { p: Project; id: string; onGone: () => void }) {
  const lib = useStore((s) => s.lib)
  const c = p.channels.find((x) => x.id === id)
  if (!c) return null
  const pair = mates(p.channels, id)
  const set = (patch: Partial<Channel>, key?: string) => edit((q) => patchChannel(q, id, patch), key && `${key}-${id}`)
  const dcaN = limit(findConsole(lib, p.consoleId)?.specs.dca) ?? 8
  return (
    <>
      <Field label="이름">{(i) => <Text id={i} value={c.name} onValue={(name) => set({ name }, 'name')} />}</Field>
      <Field label="마이크·DI">{(i) => <Text id={i} list="mics" value={c.mic} placeholder="모델 이름" onValue={(v) => setMic(id, v, lib.gear)} />}</Field>
      <div className="field"><span className="lab">48V Phantom Power</span><Seg label="48V Phantom Power" value={c.phantom} onValue={(phantom) => set({ phantom })} options={Object.entries(PHANTOMS) as [Channel['phantom'], string][]} /></div>
      <div className="field"><span className="lab">입력 포트</span><div className="row">{pair.map((x) => <span key={x.id} className="row nowrap">{x.side && <b>{x.side}</b>}<PortButton p={p} dir="in" item={x} /></span>)}</div></div>
      <Toggle on={!!c.pair} onValue={() => edit((q) => toggleStereo(q, id))}>Stereo (L/R 두 채널)</Toggle>
      <div className="two">
        <Field label="종류">{(i) => <Pick id={i} value={c.group} options={GROUPS} onValue={(group) => set({ group })} />}</Field>
        <Field label="커넥터">{(i) => <Pick id={i} value={c.connector} options={CONNECTORS} onValue={(connector) => set({ connector })} />}</Field>
      </div>
      <Field label="스탠드">{(i) => <Text id={i} value={c.stand} placeholder="예: T자 스탠드" onValue={(stand) => set({ stand }, 'stand')} />}</Field>
      <Toggle on={c.main} onValue={(main) => set({ main })}>Main으로 보내기</Toggle>
      <div className="field"><span className="lab">DCA 그룹</span><div className="row">{Array.from({ length: dcaN }, (_, i) => i + 1).map((n) => <button key={n} type="button" className="chip" aria-pressed={c.dcas.includes(n)} onClick={() => set({ dcas: c.dcas.includes(n) ? c.dcas.filter((x) => x !== n) : [...c.dcas, n].sort((a, b) => a - b) })}>{n}</button>)}</div></div>
      <Field label="메모">{(i) => <textarea id={i} value={c.notes} placeholder="위치, Gain, EQ" onChange={(e) => set({ notes: e.target.value }, 'notes')} />}</Field>
      <div className="row">
        <Btn onClick={() => edit((q) => duplicateChannel(q, id))}><Copy />복제</Btn>
        <Btn onClick={() => { edit((q) => removeChannels(q, pair.map((x) => x.id))); toast(`'${c.name || '이름 없음'}' 채널을 지웠습니다.`, undo); onGone() }}><Trash2 />삭제</Btn>
      </div>
    </>
  )
}

export function OutputForm({ p, id, onGone }: { p: Project; id: string; onGone: () => void }) {
  const o = p.outputs.find((x) => x.id === id)
  if (!o) return null
  const pair = mates(p.outputs, id)
  const set = (patch: Partial<Output>, key?: string) => edit((q) => patchOutput(q, id, patch), key && `${key}-${id}`)
  return (
    <>
      <Field label="이름">{(i) => <Text id={i} value={o.name} onValue={(name) => set({ name }, 'oname')} />}</Field>
      <div className="two">
        <Field label="Bus 종류">{(i) => <Pick id={i} value={o.kind} options={OUT_KINDS} onValue={(kind) => edit((q) => numberBuses({ ...q, outputs: q.outputs.map((x) => (pair.some((y) => y.id === x.id) ? { ...x, kind, bus: null } : x)) }))} />}</Field>
        <Field label="쓰임">{(i) => <Pick id={i} value={o.use} options={OUT_USES} onValue={(use) => set({ use })} />}</Field>
      </div>
      {(o.kind === 'mix' || o.kind === 'matrix') && (
        <div className="two">{pair.map((x) => <Field key={x.id} label={`${OUT_KINDS[o.kind]} 번호${x.side ? ` ${x.side}` : ''}`}>{(i) => <Num id={i} value={x.bus} min={1} max={99} step={1} onValue={(v) => v != null && edit((q) => patchOutput(q, x.id, { bus: Math.round(v) }), `bus-${x.id}`)} />}</Field>)}</div>
      )}
      <div className="field"><span className="lab">출력 포트</span><div className="row">{pair.map((x) => <span key={x.id} className="row nowrap">{x.side && <b>{x.side}</b>}<PortButton p={p} dir="out" item={x} /></span>)}</div></div>
      <Toggle on={!!o.pair} onValue={() => edit((q) => toggleOutStereo(q, id))}>Stereo (L/R 두 출력)</Toggle>
      <Field label="메모">{(i) => <textarea id={i} value={o.notes} onChange={(e) => set({ notes: e.target.value }, 'onotes')} />}</Field>
      <Btn onClick={() => { edit((q) => removeOutputs(q, pair.map((x) => x.id))); toast(`'${o.name || '이름 없음'}' 출력을 지웠습니다.`, undo); onGone() }}><Trash2 />삭제</Btn>
    </>
  )
}
