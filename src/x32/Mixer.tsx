import { Headphones, SlidersHorizontal, X } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { chName } from '../domain/ops'
import type { Project } from '../domain/types'
import { toast } from '../store/store'
import { Btn, cx, IconBtn, Seg, Sheet, useMedia, usePhone } from '../ui/common'
import { asciiName } from './ascii'
import { useInfo, useNum, useVal, x32 } from './client'
import { Detail } from './Detail'
import { Fader, Meter, put, refuse, Slide, soloToggle, faderNudge } from './parts'
import { A, AUXS, BUSES, CHS, colorHex, DCAS, dbFader, dbText, faderDb, FXS, hasPan, isInput, MAIN, MONO, MTXS, R, show, type Strip } from './params'
import { applySong } from './project'

type Layer = 'in' | 'aux' | 'bus' | 'dca'
const LAYERS: Record<Layer, Strip[]> = { in: CHS, aux: [...AUXS, ...FXS], bus: BUSES, dca: [...DCAS, ...MTXS, MONO] }
/** 콘솔에는 영어 이름만 들어가므로, 열려 있는 프로젝트와 이름이 맞으면 한글 이름을 보여준다. */
export function useNames(p: Project | null) {
  return useMemo(() => {
    const m = new Map<string, [string, string]>()
    p?.channels.slice(0, 32).forEach((c, k) => m.set(CHS[k].key, [asciiName(chName(c)), chName(c)]))
    p?.outputs.forEach((o) => { if (o.kind === 'mix' && o.bus && o.bus <= 16) m.set(BUSES[o.bus - 1].key, [asciiName(chName(o)), chName(o)]) })
    return m
  }, [p])
}
export type Names = ReturnType<typeof useNames>
export const nameOf = (names: Names, s: Strip) => { const raw = x32.str(A.name(s)); const n = names.get(s.key); return n && raw && n[0] === raw ? n[1] : raw || s.label }
/** 이름이 붙었거나 Fader가 올라간 채널만 쓰는 채널로 본다 */
export const used = (s: Strip) => !!x32.str(A.name(s)) || x32.num(A.fader(s)) > 0.05 || s.kind === 'dca'

export function Mixer({ p }: { p: Project | null }) {
  const names = useNames(p)
  const { status, load } = useInfo()
  const [layer, setLayer] = useState<Layer>('in')
  const [bus, setBus] = useState(0)
  const [all, setAll] = useState(false)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [multi, setMulti] = useState<Set<string>>(new Set())
  const [picking, setPicking] = useState(false)
  const [song, setSong] = useState('')
  const [, tick] = useState(0)
  const wide = useMedia('(min-width: 1100px)')
  const phone = usePhone()
  useEffect(() => { const off = Object.values(LAYERS).flat().map((s) => x32.sub(A.name(s), () => tick((v) => v + 1))); return () => off.forEach((f) => f()) }, [])
  useEffect(() => { if (bus) void x32.need([...CHS, ...AUXS, ...FXS].flatMap((s) => [A.send(s, bus, 'level'), A.send(s, bus, 'on')])) }, [bus, status, load])
  const on = q.trim().toLowerCase()
  const list = (on ? Object.values(LAYERS).flat() : LAYERS[layer]).filter((s) => (on ? `${nameOf(names, s)} ${s.label} ${s.short}`.toLowerCase().includes(on) : all || used(s) || !!multi.has(s.key)))
  const cur = open ? Object.values(LAYERS).flat().concat(MAIN).find((s) => s.key === open) : null
  const pick = useCallback((key: string, add: boolean) => {
    if (add) setMulti((m) => { const n = new Set(m); if (n.has(key)) n.delete(key); else n.add(key); return n })
    else setOpen((o) => (o === key ? null : key))
  }, [])
  const B = bus ? BUSES[bus - 1] : null
  const songs = p?.songs.filter((s) => s.off.length) ?? []
  const cueTo = (id: string) => { setSong(id); if (!p) return; const r = applySong(p, id || null); if (!r) return refuse(); toast(`안 쓰는 채널 ${r.off}개를 끄고, 앞 곡에서 껐던 ${r.on}개를 켰습니다.`) }
  const group = [...multi].map((k) => list.find((s) => s.key === k)).filter((s): s is Strip => !!s)
  const mute = (v: number) => put(v ? '여러 채널 켜기' : '여러 채널 Mute', group.map((s) => [bus && isInput(s) ? A.send(s, bus, 'on') : A.on(s), v]))
  return (
    <div className="mixwrap">
      <div className="mixbar">
        <Seg label="묶음" value={layer} onValue={(v) => { setLayer(v); setQ('') }} options={[['in', '입력'], ['aux', 'AUX·FX'], ['bus', 'Bus'], ['dca', 'DCA·기타']]} />
        <select aria-label="Fader로 조절할 곳" value={bus} onChange={(e) => setBus(Number(e.target.value))}><option value={0}>Fader: Main</option>{BUSES.map((b) => <option key={b.n} value={b.n}>Fader: Bus {b.n} {nameOf(names, b) === b.label ? '' : nameOf(names, b)}</option>)}</select>
        <input type="search" aria-label="채널 찾기" placeholder="채널 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="chip" aria-pressed={all} onClick={() => setAll(!all)}>빈 채널도</button>
        <button type="button" className="chip" aria-pressed={picking} onClick={() => { setPicking(!picking); if (picking) setMulti(new Set()) }}>여러 개 선택</button>
        {songs.length > 0 && <select aria-label="순서에 맞춰 Mute" value={song} onChange={(e) => cueTo(e.target.value)}><option value="">순서 Mute: 없음</option>{songs.map((s) => <option key={s.id} value={s.id}>{s.title || '제목 없음'}</option>)}</select>}
      </div>
      {B && <div className="sof">지금 Fader는 <b>{nameOf(names, B)}</b>(Bus {bus})로 보내는 양입니다.<button type="button" onClick={() => setBus(0)}>Main으로 돌아가기</button></div>}
      <div className="mixbody">
        <div className="strips">
          {list.map((s) => <StripView key={s.key} s={s} name={nameOf(names, s)} bus={isInput(s) ? bus : 0} open={open === s.key} sel={multi.has(s.key)} picking={picking} onPick={pick} group={multi.has(s.key) && group.length > 1 ? group : null} />)}
          {!list.length && <p className="small" style={{ padding: 24 }}>{load ? '콘솔에서 읽는 중…' : on ? '맞는 채널이 없습니다.' : '이름이 있는 채널이 없습니다. "빈 채널도"를 눌러 모두 볼 수 있습니다.'}</p>}
        </div>
        {!phone && <div className="master"><StripView s={B ?? MAIN} name={B ? nameOf(names, B) : 'Main LR'} bus={0} open={open === (B ?? MAIN).key} sel={false} picking={false} onPick={pick} group={null} /></div>}
        {wide && cur && <aside className="side"><div className="row nowrap"><h2 className="grow">{cur.kind === 'main' ? 'Main LR' : `${cur.short} ${nameOf(names, cur)}`}</h2><IconBtn label="닫기" onClick={() => setOpen(null)}><X /></IconBtn></div><Detail s={cur} name={nameOf(names, cur)} /></aside>}
      </div>
      {phone && <div className="phonemaster"><HFader s={B ?? MAIN} name={B ? nameOf(names, B) : 'Main LR'} addr={A.fader(B ?? MAIN)} onAddr={A.on(B ?? MAIN)} onOpen={() => setOpen((B ?? MAIN).key)} /></div>}
      {picking && <div className="bulk" style={{ margin: 10 }}><b>{group.length}개 선택</b><Btn disabled={!group.length} onClick={() => mute(0)}>Mute</Btn><Btn disabled={!group.length} onClick={() => mute(1)}>켜기</Btn><small>고른 채널 중 하나의 Fader를 움직이면 같은 dB만큼 함께 움직입니다.</small></div>}
      {!wide && cur && <Sheet title={cur.kind === 'main' ? 'Main LR' : `${cur.short} ${nameOf(names, cur)}`} onClose={() => setOpen(null)}><Detail s={cur} name={nameOf(names, cur)} /></Sheet>}
    </div>
  )
}

interface StripProps { s: Strip; name: string; bus: number; open: boolean; sel: boolean; picking: boolean; onPick: (k: string, add: boolean) => void; group: Strip[] | null }
const StripView = memo(function StripView({ s, name, bus, open, sel, picking, onPick, group }: StripProps) {
  const color = colorHex(useVal(A.color(s)))
  const onAddr = bus ? A.send(s, bus, 'on') : A.on(s)
  const fAddr = bus ? A.send(s, bus, 'level') : A.fader(s)
  const on = useNum(onAddr, 1), solo = useNum(A.solo(s)), pan = useNum(A.pan(s), 0.5)
  // 여러 개를 고르면 dB 차이를 지키며 같이 움직인다
  const all = useCallback((v: number): [string, number][] => {
    const from = faderDb(x32.num(fAddr)), to = faderDb(v)
    if (!group || from === -Infinity || to === -Infinity) return [[fAddr, v]]
    return group.map((g) => { const a = bus && isInput(g) ? A.send(g, bus, 'level') : A.fader(g); const d = faderDb(x32.num(a)); return [a, a === fAddr ? v : d === -Infinity ? 0 : dbFader(Math.min(10, d + to - from))] })
  }, [group, fAddr, bus])
  return (
    <div className={cx('strip', !on && 'muted', open && 'open', sel && 'sel')} style={{ '--c': color } as React.CSSProperties}>
      <button type="button" className="sname" title={`${s.label} ${name}`} aria-pressed={picking ? sel : open} onClick={(e) => onPick(s.key, picking || e.shiftKey || e.ctrlKey || e.metaKey)}><small>{s.short}</small><b>{name}</b></button>
      {hasPan(s) && !bus ? <Slide className="pan" center value={pan} steps={100} reset={0.5} label={`${name} Pan`} text={show(R.pan, pan)} onValue={(v) => put(`${name} Pan`, [[A.pan(s), v]], A.pan(s))} /> : <span className="pan" />}
      <Fader s={s} addr={fAddr} label={name} color={color} all={all} reset={bus || s.kind === 'ch' ? undefined : 0.75} />
      <button type="button" className="mute" aria-pressed={!on} aria-label={`${name} Mute`} onClick={() => put(`${name} ${on ? 'Mute' : '켜기'}`, [[onAddr, on ? 0 : 1]])}>{on ? 'On' : 'Mute'}</button>
      {s.kind !== 'main' ? <button type="button" className="solo" aria-pressed={!!solo} aria-label={`${name} Solo`} onClick={() => soloToggle(s)}>Solo</button> : <span className="solo" />}
    </div>
  )
})

/** 가로 Fader 한 줄. 휴대폰과 Monitor 화면에서 쓴다. */
export function HFader({ s, name, addr, onAddr, onOpen, big }: { s: Strip; name: string; addr: string; onAddr: string; onOpen?: () => void; big?: boolean }) {
  const v = useNum(addr), on = useNum(onAddr, 1)
  const color = colorHex(useVal(A.color(s)))
  return (
    <div className={cx('hf', !on && 'muted', big && 'tall')} style={{ '--c': color } as React.CSSProperties}>
      <div className="hfhead"><i /><b>{name}</b>{onOpen && <IconBtn label={`${name} 자세히`} onClick={onOpen}><SlidersHorizontal /></IconBtn>}<span>{dbText(v)}dB</span></div>
      <div className="hfrow"><Slide value={v} label={name} text={`${dbText(v)}dB`} steps={big ? 160 : 1023} color={color} nudge={faderNudge} onValue={(x) => put(`${name} Fader`, [[addr, x]], addr)}><Meter s={s} flat /></Slide>
        <button type="button" className="mute" aria-pressed={!on} aria-label={`${name} Mute`} onClick={() => put(`${name} ${on ? 'Mute' : '켜기'}`, [[onAddr, on ? 0 : 1]])}>{on ? 'On' : 'Mute'}</button></div>
    </div>
  )
}

/** 연주자 Monitor: 한 Bus에 무엇을 얼마나 보낼지만 조절한다. */
export function Monitor({ p }: { p: Project | null }) {
  const names = useNames(p)
  const info = useInfo()
  const [own, setOwn] = useState(1)
  const bus = info.bus ?? own
  const [all, setAll] = useState(false)
  const [ready, setReady] = useState(false)
  const [, tick] = useState(0)
  const ins = [...CHS, ...AUXS, ...FXS]
  useEffect(() => { const off = BUSES.concat(ins).map((s) => x32.sub(A.name(s), () => tick((v) => v + 1))); return () => off.forEach((f) => f()) }, []) // eslint-disable-line
  useEffect(() => { let on = true; setReady(false); void x32.need(ins.flatMap((s) => [A.send(s, bus, 'level'), A.send(s, bus, 'on')])).then(() => on && setReady(true)); return () => { on = false } }, [bus, info.status, !!info.load]) // eslint-disable-line
  const B = BUSES[bus - 1]
  const list = ins.filter((s) => all || !!x32.str(A.name(s)) || x32.num(A.send(s, bus, 'level')) > 0)
  return (
    <div className="view"><div className="narrow stack">
      <div className="head" style={{ margin: 0 }}><h1>{info.bus ? `${nameOf(names, B)} Monitor` : 'Monitor'}</h1><button type="button" className="chip" aria-pressed={all} onClick={() => setAll(!all)}>빈 채널도</button></div>
      {!info.bus && <><div className="row">{BUSES.filter((b) => b.n === own || x32.str(A.name(b)) || all).map((b) => <button type="button" key={b.n} className="chip" aria-pressed={b.n === bus} onClick={() => setOwn(b.n)}>{b.n} {nameOf(names, b) === b.label ? '' : nameOf(names, b)}</button>)}</div>
        <HFader big s={B} name={`${nameOf(names, B)} 전체 크기`} addr={A.fader(B)} onAddr={A.on(B)} /></>}
      <p className="small"><Headphones style={{ verticalAlign: -4 }} /> {info.bus ? '내 Monitor로 들어오는 소리만 바뀝니다. Main 스피커에는 영향이 없습니다.' : '채널마다 이 Monitor로 보내는 양을 조절합니다.'}</p>
      {!ready ? <p className="small">콘솔에서 읽는 중…</p> : list.map((s) => <HFader big key={s.key} s={s} name={nameOf(names, s)} addr={A.send(s, bus, 'level')} onAddr={A.send(s, bus, 'on')} />)}
    </div></div>
  )
}
