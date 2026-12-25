import { josa } from '../domain/josa'
import { Lock, LockOpen, Undo2, VolumeX } from 'lucide-react'
import qrcode from 'qrcode-generator'
import { useEffect, useMemo, useState } from 'react'
import { DOWNLOADS } from '../config'
import type { Project } from '../domain/types'
import { edit, toast, undo as undoEdit, useStore } from '../store/store'
import { Btn, Empty, Field, Seg, Sheet, Text, Toggle, useAsk } from '../ui/common'
import { Analyze } from './Analyze'
import { useInfo, useNum, x32, type Found } from './client'
import { openBridge, sim, startDemo } from './link'
import { Mixer, Monitor } from './Mixer'
import { togglePanic, usePanic } from './panic'
import { refuse } from './parts'
import { A, AREAS, BUSES, type Area } from './params'
import { mixAddrs, p16Addrs, PARTS, pull, push, pushPlan, ROUTE, type BoxMap, type Part } from './project'
import { RackView } from './RackView'
import { compare, dropSnap, listSnaps, takeSnap, type Diff, type Snap } from './snap'

type Tab = 'mix' | 'mon' | 'rta' | 'rack' | 'snap' | 'proj' | 'net'
/** 다른 화면에서 '보내기'를 바로 열 때 쓴다. 고른 항목만 켠 채로 연다. */
let want: Part | null = null
export const openPush = (x: Part) => { want = x }
export function Console({ p }: { p: Project | null }) {
  const i = useInfo()
  const [tab, setTab] = useState<Tab>(want ? 'proj' : 'mix')
  const dead = usePanic()
  useEffect(() => { if (i.bridge === 'wait') void openBridge(inviteCode(location.hash) ?? undefined) }, [i.bridge])
  if (i.status === 'off' || i.status === 'connecting') return <Connect />
  if (i.bus != null) return <div className="x32"><Bar /><Monitor p={p} /></div>
  const undo = async () => { const r = await x32.undo(); if (r) toast(`되돌림: ${r.label}${r.skipped ? ` (그 사이 다른 곳에서 바꾼 ${r.skipped}개는 그대로 뒀습니다)` : ''}`) }
  return (
    <div className="x32">
      <Bar>
        <button type="button" className={`chip lock ${i.locked ? 'warn' : ''}`} aria-pressed={!i.locked} onClick={() => x32.patch({ locked: !i.locked })}>{i.locked ? <Lock /> : <LockOpen />}{i.locked ? '잠김: 눌러서 조작' : '조작 중'}</button>
        <Btn disabled={!i.undo || i.locked} aria-label="되돌리기" title={i.undo ? `되돌리기: ${i.undo}` : undefined} onClick={() => void undo()}><Undo2 /><span className="lbl">되돌리기</span></Btn>
        <Btn disabled={i.locked} onClick={() => x32.action('/-action/clearsolo', 1)}>Clear Solo</Btn>
        <Btn kind={dead ? 'pri' : 'danger'} disabled={i.locked} onClick={() => void togglePanic()}><VolumeX />{dead ? 'Mute 풀기' : 'Mute All'}</Btn>
      </Bar>
      <div className="xtabs"><Seg label="X32 화면" value={tab} onValue={setTab} options={[['mix', 'Mixer'], ['mon', 'Monitor'], ['rta', 'RTA·공진'], ['rack', 'SuperRack'], ['snap', 'Snapshot'], ['proj', '프로젝트'], ['net', '연결']]} /></div>
      {tab === 'mix' ? <Mixer p={p} /> : tab === 'mon' ? <Monitor p={p} /> : tab === 'rta' ? <Analyze /> : tab === 'rack' ? <RackView /> : tab === 'snap' ? <Snaps /> : tab === 'proj' ? <Sync p={p} /> : <Net />}
    </div>
  )
}
function Bar({ children }: { children?: React.ReactNode }) {
  const i = useInfo()
  return (
    <div className="xbar">
      <span className={`state ${i.status === 'on' ? 'ok' : 'err'}`}><i />{i.status === 'on' ? (i.bridge === 'demo' ? '연습 모드 (실제 콘솔 아님)' : `${i.console?.name ?? 'X32'} 연결됨`) : '연결 끊김, 다시 연결하는 중'}</span>
      {i.load && <small>읽는 중 {Math.round((i.load.done / i.load.total) * 100)}%</small>}
      <span className="grow" />{children}
    </div>
  )
}

function Connect() {
  const i = useInfo()
  const [ip, setIp] = useState(() => { try { return localStorage.getItem('law-x32-ip') ?? '' } catch { return '' } })
  const [code, setCode] = useState('')
  const op = i.bridge === 'open' && i.bus == null
  const find = () => { x32.patch({ finding: true }); x32.ctl({ t: 'find' }) }
  useEffect(() => { if (op && i.status === 'off') find() }, [op, i.status])
  const go = (to: string) => { const v = to.trim(); if (!v) return; setIp(v); try { localStorage.setItem('law-x32-ip', v) } catch { /* 다음에 다시 입력 */ } x32.ctl({ t: 'connect', ip: v }) }
  return (
    <div className="view"><div className="narrow stack">
      <h1>X32 연결</h1>
      {i.bridge === 'wait' && <p className="small">연결을 확인하는 중…</p>}
      {i.bridge === 'none' && <>
        <p>브라우저는 보안 때문에 콘솔에 직접 신호를 보낼 수 없습니다. 콘솔과 같은 네트워크에 있는 컴퓨터에 PC 앱을 설치하면 연결됩니다. 휴대폰과 아이패드는 그 컴퓨터를 거쳐 씁니다.</p>
        {DOWNLOADS ? <div className="row"><a className="btn pri" href={DOWNLOADS} target="_blank" rel="noreferrer">PC 앱 받기 (Windows·Mac)</a><Btn onClick={startDemo}>연습 모드로 보기</Btn></div> : <Btn onClick={startDemo}>연습 모드로 보기</Btn>}
        <small>연습 모드는 가상 콘솔이라 실제 장비 없이 모든 화면을 눌러 볼 수 있습니다.</small></>}
      {i.bridge === 'pin' && <>
        <p>컴퓨터의 X32 화면 &gt; 연결에 표시된 6자리 번호를 입력하세요.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); void openBridge(code.trim()) }}><input style={{ width: 160 }} type="text" inputMode="numeric" autoComplete="off" maxLength={6} aria-label="연결 번호" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /><Btn kind="pri" type="submit" disabled={code.length !== 6}>연결</Btn></form>
        {i.pinMsg && <p className="err">{i.pinMsg}</p>}</>}
      {i.bridge === 'closed' && <p className="err">컴퓨터의 앱과 연결이 끊겼습니다. 앱이 켜져 있는지 확인해 주세요. 자동으로 다시 연결합니다.</p>}
      {i.bridge === 'open' && i.bus != null && <p>컴퓨터에서 콘솔에 연결하면 Monitor 화면이 열립니다.</p>}
      {op && i.status === 'connecting' && <><p><b>{ip || 'X32'}</b>에 연결하는 중…</p>{i.error && <p className="err">{i.error}</p>}<Btn onClick={() => x32.ctl({ t: 'disconnect' })}>취소</Btn></>}
      {op && i.status === 'off' && <>
        <div className="row"><h2 className="grow">찾은 콘솔</h2><Btn disabled={i.finding} onClick={find}>{i.finding ? '찾는 중…' : '다시 찾기'}</Btn></div>
        {i.found?.map((f: Found) => <button type="button" className="found" key={f.ip} onClick={() => go(f.ip)}><b>{f.name}</b><small>{f.model} · {f.ip} · 펌웨어 {f.fw || '모름'}</small></button>)}
        {i.found && !i.found.length && !i.finding && <p className="small">자동으로 찾지 못했습니다. 콘솔의 SETUP &gt; network에서 IP 주소를 확인해 아래에 입력하세요. 컴퓨터와 콘솔은 같은 공유기에 연결돼 있어야 합니다.</p>}
        <form className="row" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); go(ip) }}><Field label="콘솔 IP 주소" className="grow">{(id) => <Text id={id} inputMode="decimal" placeholder="예: 192.168.0.10" value={ip} onValue={setIp} />}</Field><Btn kind="pri" type="submit">연결</Btn></form>
        {i.error && <p className="err">{i.error}</p>}
        <div className="note"><b>처음 연결할 때</b>는 앰프나 스피커를 끄거나 줄인 상태에서 시험해 보세요. 연결하면 잠긴 상태로 시작해서 실수로 소리가 바뀌지 않습니다.</div>
        <div><Btn kind="ghost" onClick={startDemo}>콘솔 없이 연습 모드로 보기</Btn></div></>}
    </div></div>
  )
}

function Net() {
  const i = useInfo()
  const [bus, setBus] = useState(1)
  const demo = i.bridge === 'demo'
  const play = useNum(ROUTE)
  return (
    <div className="view"><div className="narrow stack">
      <div className="head" style={{ margin: 0 }}><h1>연결</h1><Btn onClick={() => x32.ctl({ t: 'disconnect' })}>{demo ? '연습 끝내기' : '콘솔 연결 끊기'}</Btn></div>
      <div className="kv"><span className="lab">콘솔</span><b>{i.console?.name}</b><span className="lab">모델·펌웨어</span><b>{i.console?.model} {i.console?.fw}</b><span className="lab">IP 주소</span><b>{i.console?.ip || '가상 콘솔'}</b><span className="lab">입력 경로</span><b>{play ? 'PLAY (SuperRack·재생)' : 'IN (평소)'}</b></div>
      {i.silent > 0 && <p className="small">이 콘솔이 답하지 않은 값이 {i.silent}개 있습니다. 펌웨어나 모델에 따라 없는 기능일 수 있습니다.</p>}
      {demo && <div className="note stack"><b>연습용 상황 만들기</b><div className="row"><DemoSwitch k="howl" on="Feedback 내기" off="Feedback 멈추기" /><DemoSwitch k="rack" on="SuperRack 컴퓨터 멈추기" off="SuperRack 컴퓨터 살리기" /></div></div>}
      {i.lan ? <>
        <h2>휴대폰·아이패드 연결</h2>
        <Toggle on={i.lan.on} onValue={(on) => x32.ctl({ t: 'lan', on })}>같은 와이파이의 기기에서 접속 허용</Toggle>
        {i.lan.on && <>
          {!i.lan.urls.length && <p className="err">이 컴퓨터가 네트워크에 연결돼 있지 않습니다.</p>}
          {i.lan.urls.map((u) => <Invite key={u} url={`${u}/#/x32?code=${i.lan!.pin}`} title="음향 담당 (전체 조작)" sub={u} code={i.lan!.pin} />)}
          <h3>연주자 Monitor</h3>
          <p className="small">고른 Bus의 소리만 바꿀 수 있는 번호입니다. Main이나 다른 사람 Monitor는 건드릴 수 없습니다.</p>
          <div className="row"><select aria-label="연주자 Bus" style={{ width: 'auto' }} value={bus} onChange={(e) => setBus(Number(e.target.value))}>{BUSES.map((b) => <option key={b.n} value={b.n}>Bus {b.n} {x32.str(A.name(b))}</option>)}</select><Btn onClick={() => x32.ctl({ t: 'guest', bus, on: true })}>번호 만들기</Btn></div>
          {Object.entries(i.lan.guests).map(([b, c]) => <Invite key={b} url={`${i.lan!.urls[0] ?? ''}/#/x32?code=${c}`} title={`${x32.str(A.name(BUSES[Number(b) - 1])) || `Bus ${b}`} Monitor`} sub={i.lan!.urls[0] ?? ''} code={c} onDrop={() => x32.ctl({ t: 'guest', bus: Number(b), on: false })} />)}
          <small>접속 허용을 껐다 켜면 번호가 모두 새로 바뀝니다. 콘솔용 와이파이는 관객용과 따로 두는 것이 안전합니다.</small></>}
      </> : !demo && <p className="small">다른 기기 초대는 콘솔에 연결된 컴퓨터 화면에서만 할 수 있습니다.</p>}
    </div></div>
  )
}
function DemoSwitch({ k, on, off }: { k: 'howl' | 'rack'; on: string; off: string }) {
  const [v, setV] = useState(false)
  return <button type="button" className="chip" aria-pressed={v} onClick={() => { const n = !v; setV(n); if (k === 'howl') sim?.ringing(n); else if (sim) sim.rack = !n }}>{v ? off : on}</button>
}
function Invite({ url, title, sub, code, onDrop }: { url: string; title: string; sub: string; code: string; onDrop?: () => void }) {
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`; return { d, n: n + 6 } }, [url])
  return (
    <div className="invite"><svg viewBox={`0 0 ${svg.n} ${svg.n}`} role="img" aria-label={`${title} 접속 QR 코드`}><path d={`M0 0h${svg.n}v${svg.n}H0z`} fill="#fff" /><path d={svg.d} fill="#000" /></svg>
      <div className="stack" style={{ gap: 4 }}><b>{title}</b><small>카메라로 찍거나 {sub}에 접속해 번호 입력</small><span className="code">{code}</span>{onDrop && <div><Btn onClick={onDrop}>번호 없애기</Btn></div>}</div></div>
  )
}

function Snaps() {
  const { load, locked } = useInfo()
  const [list, setList] = useState<Snap[] | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [diff, setDiff] = useState<{ s: Snap; d: Diff[] } | null>(null)
  const refresh = () => listSnaps().then(setList, () => setList([]))
  useEffect(() => void refresh(), [])
  const take = async () => { setBusy(true); try { const r = await takeSnap(name.trim() || new Date().toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })); setName(''); toast(r.missing ? `저장했습니다. 콘솔이 답하지 않은 값 ${r.missing}개는 빠졌습니다.` : '지금 상태를 저장했습니다.'); await refresh() } catch { toast('이 기기에 저장하지 못했습니다.') } setBusy(false) }
  const see = async (s: Snap) => { setBusy(true); setDiff({ s, d: await compare(s) }); setBusy(false) }
  return (
    <div className="view"><div className="narrow stack">
      <div className="head" style={{ margin: 0 }}><h1>Snapshot</h1></div>
      <p>지금 콘솔 상태를 이 컴퓨터에 저장해 두고, 나중에 달라진 곳만 골라 되돌립니다.</p>
      <form className="row nowrap" onSubmit={(e) => { e.preventDefault(); void take() }}><Text aria-label="Snapshot 이름" placeholder="이름 (비우면 날짜)" value={name} onValue={setName} /><Btn kind="pri" type="submit" disabled={busy}>{busy && load ? `${Math.round((load.done / load.total) * 100)}%` : '저장'}</Btn></form>
      {list?.map((s) => <div key={s.id} className="snap"><div className="grow"><b>{s.name}</b><br /><small>{new Date(s.at).toLocaleString('ko-KR')} · {s.from} · 값 {Object.keys(s.vals).length}개</small></div><Btn disabled={busy} onClick={() => void see(s)}>비교</Btn><Btn kind="ghost" onClick={() => { void dropSnap(s.id).then(refresh); toast(`${josa(`'${s.name}'`, '을/를')} 지웠습니다.`) }}>삭제</Btn></div>)}
      {list && !list.length && <Empty title="저장한 Snapshot이 없습니다"><p>리허설이 끝났을 때 하나 저장해 두면 좋습니다.</p></Empty>}
      <small>P16 출력은 들어 있고, Effect 종류, 다른 출력 Routing, 화면 설정은 들어 있지 않습니다. 콘솔 자체의 Scene 저장도 함께 하세요.</small>
      {diff && <DiffSheet {...diff} locked={locked} onClose={() => setDiff(null)} />}
    </div></div>
  )
}
function DiffSheet({ s, d, locked, onClose }: { s: Snap; d: Diff[]; locked: boolean; onClose: () => void }) {
  const has = AREAS.filter((a) => d.some((x) => x.areas[a]))
  const [areas, setAreas] = useState<Set<Area>>(new Set(has.filter((a) => a !== '입력 Gain·48V' && a !== 'P16')))
  const [off, setOff] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const list = d.filter((x) => !off.has(x.key)).flatMap((x) => [...areas].flatMap((a) => x.areas[a] ?? []))
  const pv = list.some(([a]) => a.endsWith('/phantom'))
  const ask = useAsk()
  const run = async () => {
    if (pv && (await ask({ title: '48V도 바뀝니다', text: '스피커와 In-Ear에서 큰 소리가 날 수 있습니다. Main을 끈 상태에서 진행하세요.', yes: '계속' })) !== 'yes') return
    setBusy(true); const r = await x32.send(`Snapshot '${s.name}'`, list); setBusy(false); onClose()
    toast(r.failed.length ? `${r.sent}개를 되돌렸고 ${r.failed.length}개는 들어가지 않았습니다.` : `${r.sent}개를 되돌렸고, 콘솔에 들어간 것을 확인했습니다.`)
  }
  return (
    <Sheet title={`'${s.name}'과 다른 곳`} wide onClose={onClose} foot={d.length > 0 && <Btn kind="pri" disabled={!list.length || busy || locked} onClick={() => void run()}>{locked ? '잠겨 있음' : busy ? '보내는 중…' : `${list.length}개 되돌리기`}</Btn>}>
      {!d.length ? <p>지금 콘솔과 똑같습니다.</p> : <>
        <div className="row">{has.map((a) => <button type="button" key={a} className="chip" aria-pressed={areas.has(a)} onClick={() => { const n = new Set(areas); if (n.has(a)) n.delete(a); else n.add(a); setAreas(n) }}>{a} {d.reduce((x, y) => x + (y.areas[a]?.length ?? 0), 0)}</button>)}</div>
        <div className="menu">{d.map((x) => <label key={x.key} className="row nowrap" style={{ minHeight: 44 }}><input type="checkbox" checked={!off.has(x.key)} onChange={(e) => { const n = new Set(off); if (e.target.checked) n.delete(x.key); else n.add(x.key); setOff(n) }} /><b className="grow">{x.name}</b><small>{Object.entries(x.areas).map(([a, l]) => `${a} ${l.length}`).join(', ')}</small></label>)}</div>
        <small>Fader는 0.3초에 걸쳐 움직입니다. 잘못 눌렀으면 위의 되돌리기로 취소할 수 있습니다.</small></>}
    </Sheet>
  )
}

function Sync({ p }: { p: Project | null }) {
  const { status, locked, load } = useInfo()
  const projects = useStore((s) => s.projects)
  const [map, setMap] = useState<BoxMap>(() => Object.fromEntries((p?.boxes ?? []).map((b, k) => [b.id, { bank: b.protocol === 'Analog Multi' ? 'local' as const : k % 2 ? 'B' as const : 'A' as const, first: 1 }])))
  const [skip, setSkip] = useState<Set<Part>>(() => new Set(want ? PARTS.filter((x) => x !== want) : ['Monitor Mix', 'P16']))
  const [same, setSame] = useState(false)
  const [quiet, setQuiet] = useState(true)
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(true)
  useEffect(() => { want = null }, [])
  useEffect(() => { let on = true; setReading(true); if (p) void x32.need([...mixAddrs(p), ...p16Addrs(p)]).then(() => { if (on) setReading(false) }); return () => { on = false } }, [p, status])
  const plan = useMemo(() => (p && status === 'on' && !load && !reading ? pushPlan(p, map) : null), [p, map, status, load, reading, busy, x32.vals.size]) // eslint-disable-line
  if (!p) return <div className="view"><div className="narrow"><Empty title="프로젝트를 먼저 여세요"><p>프로젝트 안의 'Mixer' 메뉴로 들어오면 입력 리스트를 콘솔로 보내거나 콘솔 설정을 가져올 수 있습니다.{!Object.keys(projects).length && ' 아직 만든 프로젝트가 없습니다.'}</p></Empty></div></div>
  const rows = plan?.rows.filter((r) => !skip.has(r.part)) ?? []
  const lost = [...(plan?.unread ?? [])].filter((x) => !skip.has(x))
  const pv = rows.some((r) => r.part === '48V'), p16 = rows.some((r) => r.part === 'P16')
  const send = async () => {
    if (!x32.canWrite) return refuse()
    setBusy(true); const r = await push(rows, quiet); setBusy(false)
    toast(r.failed.length ? `${r.sent}개를 보냈고 ${r.failed.length}개는 들어가지 않았습니다. 목록을 확인하고 다시 보내 주세요.` : `${r.sent}개를 보냈고, 콘솔에 들어간 것을 확인했습니다.`)
  }
  const get = () => { let r = { added: 0, changed: 0 }; edit((q) => { const x = pull(q, map); r = x; return r.added + r.changed ? x.project : q }); toast(r.added + r.changed ? `채널 ${r.added}개를 추가하고 ${r.changed}개를 고쳤습니다.` : '콘솔과 프로젝트가 이미 같습니다.', r.added + r.changed ? undoEdit : undefined) }
  return (
    <div className="view"><div className="narrow stack" style={{ maxWidth: 860 }}>
      <div className="head" style={{ margin: 0 }}><h1>프로젝트와 맞추기</h1><Btn onClick={get}>콘솔에서 가져오기</Btn></div>
      <p>'{p.name}'의 입력 리스트를 콘솔에 보냅니다. Fader, EQ, Gain은 바꾸지 않습니다.</p>
      {p.boxes.length > 0 && <div className="field"><span className="lab">Stagebox가 꽂힌 곳</span>{p.boxes.map((b) => <div className="row" key={b.id}><b style={{ minWidth: 110 }}>{b.name}</b><select style={{ width: 'auto' }} aria-label={`${b.name} 연결`} value={map[b.id]?.bank ?? 'A'} onChange={(e) => setMap({ ...map, [b.id]: { bank: e.target.value as 'A', first: map[b.id]?.first ?? 1 } })}><option value="A">AES50 A</option><option value="B">AES50 B</option><option value="local">콘솔 본체 입력</option></select><select style={{ width: 'auto' }} aria-label={`${b.name} 시작 번호`} value={map[b.id]?.first ?? 1} onChange={(e) => setMap({ ...map, [b.id]: { bank: map[b.id]?.bank ?? 'A', first: Number(e.target.value) } })}>{[1, 9, 17, 25, 33, 41].map((n) => <option key={n} value={n}>{n}번부터</option>)}</select></div>)}</div>}
      <div className="row">{PARTS.map((x) => { const n = plan?.rows.filter((r) => r.part === x).length ?? 0; return <button type="button" key={x} className="chip" disabled={!n} aria-pressed={n > 0 && !skip.has(x)} onClick={() => { const s = new Set(skip); if (s.has(x)) s.delete(x); else s.add(x); setSkip(s) }}>{x} {n}</button> })}</div>
      {!skip.has('Monitor Mix') && rows.some((r) => r.part === 'Monitor Mix') && <p className="warn">Monitor 크기가 바뀝니다. 연주자가 In-Ear를 빼고 있을 때 보내세요. 작게 -20dB, 보통 -10dB, 크게 0dB로 들어갑니다.</p>}
      {p16 && <><p className="warn">연주자에게 가는 소리가 바뀝니다. In-Ear를 빼고 있을 때 보내세요. 보내기 전에 콘솔의 ROUTING에서 P16 출력 화면을 열어, 아래 '지금 콘솔' 칸과 같은지 확인하세요. 실제 X32에서는 아직 시험하지 못했습니다.</p><Toggle on={same} onValue={setSame}>콘솔 화면과 같은 것을 확인했습니다</Toggle></>}
      {pv && <Toggle on={quiet} onValue={setQuiet}>48V를 바꾸는 동안 Main과 Bus 끄기 (약 2초)</Toggle>}
      {plan?.notes.filter((n) => !n.part || !skip.has(n.part)).map((n) => <p key={n.text} className="warn small">{n.text}</p>)}
      {lost.length > 0 && <p className="warn">콘솔에서 읽지 못한 항목이 있습니다: {lost.join(', ')}. 이 값은 비교할 수 없어 보내지 않습니다. 네트워크를 확인하고 이 화면을 다시 열어 주세요.</p>}
      {!plan ? <p className="small">콘솔에서 읽는 중…</p> : !rows.length ? lost.length > 0 ? null : <p>보낼 것이 없습니다. 콘솔과 프로젝트가 같습니다.</p> : <div className="tablewrap"><table><thead><tr><th>위치</th><th>항목</th><th>지금 콘솔</th><th>보낼 값</th></tr></thead><tbody>{rows.map((r) => <tr key={r.addr}><td>{r.where}</td><td>{r.part}</td><td className="small">{r.from}</td><td><b>{r.to}</b></td></tr>)}</tbody></table></div>}
      {rows.length > 0 && <div className="bulk"><Btn kind="pri" disabled={busy || locked || (p16 && !same)} onClick={() => void send()}>{locked ? '잠겨 있음: 위에서 풀기' : busy ? '보내는 중…' : `${rows.length}개 보내기`}</Btn><small>콘솔 화면은 한글을 표시하지 못해 이름을 영어로 바꿔 보냅니다.</small></div>}
    </div></div>
  )
}
export const inviteCode = (hash: string) => /[?&]code=(\d{6})/.exec(hash)?.[1] ?? null
