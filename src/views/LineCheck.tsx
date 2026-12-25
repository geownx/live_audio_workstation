import { Check as Tick, ChevronLeft, ChevronRight, Headphones, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { OUT_KINDS, PHANTOMS } from '../domain/catalog'
import { chName, pad, portLabel } from '../domain/ops'
import type { Check, Project } from '../domain/types'
import { edit, toast, undo } from '../store/store'
import { Btn, cx, Empty, Seg, Text } from '../ui/common'
import { go, link } from '../ui/route'
import { useInfo, useNum, useVal } from '../x32/client'
import { A, CHS } from '../x32/params'
import { Meter, soloToggle } from '../x32/parts'

interface Row { id: string; i: number; name: string; group: string; port: string; facts: [string, string][] }
const inRows = (p: Project): Row[] => p.channels.map((c, i) => ({
  id: c.id, i, name: chName(c), group: c.group, port: portLabel(p, c.src),
  facts: ([['포트', portLabel(p, c.src)], ['마이크·DI', c.mic || '미정'], ['48V', PHANTOMS[c.phantom]], ['스탠드', c.stand], ['메모', c.notes]] as [string, string][]).filter(([, v]) => v),
}))
const outRows = (p: Project): Row[] => p.outputs.map((o, i) => ({
  id: o.id, i, name: chName(o), group: 'etc', port: portLabel(p, o.dest),
  facts: ([['Bus', OUT_KINDS[o.kind] + (o.bus ? ` ${o.bus}` : '')], ['포트', portLabel(p, o.dest)], ['메모', o.notes]] as [string, string][]).filter(([, v]) => v),
}))

export function LineCheck({ p }: { p: Project }) {
  const [side, setSide] = useState<'in' | 'out'>('in')
  const [at, setAt] = useState<string | null>(null)
  const [badOnly, setBadOnly] = useState(false)
  const all = side === 'in' ? inRows(p) : outRows(p)
  const list = badOnly ? all.filter((x) => p.checks[x.id]?.state === 'bad' || x.id === at) : all
  const cur = list.find((x) => x.id === at) ?? list.find((x) => !p.checks[x.id]) ?? list[0]
  const k = cur ? list.indexOf(cur) : -1
  const step = (d: number) => { const n = list[k + d]; if (n) setAt(n.id) }
  const mark = (state: Check['state']) => {
    if (!cur) return
    const id = cur.id
    edit((x) => ({ ...x, checks: { ...x.checks, [id]: { state, note: x.checks[id]?.note ?? '', at: Date.now() } } }))
    if (state === 'bad') return setAt(id)
    const next = [...list.slice(k + 1), ...list.slice(0, k)].find((x) => !p.checks[x.id])
    setAt(next?.id ?? list[k + 1]?.id ?? id)
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input,select,textarea,[role=dialog]') || (e.key === 'Enter' && t.closest('button,a'))) return
      if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'Enter') mark('ok')
      else return
      e.preventDefault()
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  })
  if (!p.channels.length && !p.outputs.length) return <div className="view"><Empty title="확인할 채널이 없습니다"><p>입력 리스트를 먼저 만들면 순서대로 확인할 수 있습니다.</p><Btn onClick={() => go(link(p.id, 'inputs'))}>입력 리스트로 가기</Btn></Empty></div>
  const count = (s: string) => all.filter((x) => p.checks[x.id]?.state === s).length
  const ok = count('ok'), bad = count('bad'), c = cur && p.checks[cur.id]
  const again = () => {
    const ids = new Set(all.map((x) => x.id))
    edit((x) => ({ ...x, checks: Object.fromEntries(Object.entries(x.checks).filter(([i]) => !ids.has(i))) }))
    setAt(null); setBadOnly(false); toast('처음부터 다시 확인합니다.', undo)
  }
  return (
    <div className="view"><div className="lc">
      <div className="head" style={{ margin: 0 }}><h1>Line Check</h1><Seg label="방향" value={side} onValue={(v) => { setSide(v); setAt(null); setBadOnly(false) }} options={[['in', '입력'], ['out', '출력']]} /></div>
      <div><div className="prog"><i style={{ width: `${(ok / Math.max(1, all.length)) * 100}%` }} /><i style={{ width: `${(bad / Math.max(1, all.length)) * 100}%` }} /></div><small>{all.length}개 중 확인 {ok}, 문제 {bad}</small></div>
      {cur ? (
        <div className="lcbig" data-g={cur.group}>
          <div className="row nowrap" style={{ alignItems: 'flex-end', gap: 16 }}><span className="num">{pad(cur.i + 1)}</span><span className="nm grow">{cur.name}</span>{c && <b className={c.state === 'ok' ? 'ok' : 'err'}>{c.state === 'ok' ? '확인됨' : '문제'}</b>}</div>
          <dl>{cur.facts.map(([a, b]) => <div key={a} style={{ display: 'contents' }}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
          {side === 'in' && cur.i < 32 && <OnConsole i={cur.i} name={cur.name} />}
          {c?.state === 'bad' && <Text aria-label="무엇이 문제인지" placeholder="무엇이 문제인가요? 예: 소리 안 남, 케이블 교체" value={c.note} onValue={(note) => edit((x) => ({ ...x, checks: { ...x.checks, [cur.id]: { ...x.checks[cur.id], note } } }), `check-${cur.id}`)} />}
          <div className="lcbtns"><Btn className="bad" onClick={() => mark('bad')}><X />문제 있음</Btn><Btn className="good" onClick={() => mark('ok')}><Tick />확인</Btn></div>
          <div className="row nowrap"><Btn kind="ghost" disabled={k <= 0} onClick={() => step(-1)}><ChevronLeft />이전</Btn><span className="grow" /><Btn kind="ghost" disabled={k >= list.length - 1} onClick={() => step(1)}>다음<ChevronRight /></Btn></div>
        </div>
      ) : <p className="small">{side === 'in' ? '입력' : '출력'}이 없습니다.</p>}
      <div className="row">
        {bad > 0 && <button type="button" className="chip" aria-pressed={badOnly} onClick={() => setBadOnly(!badOnly)}>문제만 보기 {bad}</button>}
        <span className="grow" />{ok + bad > 0 && <Btn kind="ghost" onClick={again}>처음부터</Btn>}
      </div>
      <div className="lclist">{list.map((x) => {
        const s = p.checks[x.id]
        return (
          <button type="button" key={x.id} aria-current={x === cur ? 'true' : undefined} onClick={() => setAt(x.id)}>
            <span className="gtag" data-g={x.group}>{pad(x.i + 1)}</span><span className="grow">{x.name}{s?.note && <small> {s.note}</small>}</span><small>{x.port}</small>
            <b className={cx(s?.state === 'ok' && 'ok', s?.state === 'bad' && 'err')}>{s ? (s.state === 'ok' ? '확인' : '문제') : ''}</b>
          </button>
        )
      })}</div>
    </div></div>
  )
}
/** 콘솔에 연결돼 있으면 소리가 들어오는지 바로 보고 Solo로 듣는다 */
function OnConsole({ i, name }: { i: number; name: string }) {
  const { status, bus } = useInfo()
  const s = CHS[i]
  const solo = useNum(A.solo(s)), label = useVal(A.name(s))
  if (status !== 'on' || bus != null) return null
  return (
    <div className="oncon">
      <div className="grow"><small>콘솔 CH {pad(i + 1)}{label ? ` · ${label}` : ''}</small><div className="lcm"><Meter s={s} flat /></div></div>
      <button type="button" className="chip" aria-pressed={!!solo} aria-label={`${name} Solo`} onClick={() => soloToggle(s)}><Headphones size={18} />Solo</button>
    </div>
  )
}
