import { josa } from '../domain/josa'
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { GEAR_KINDS } from '../domain/catalog'
import { micCount } from '../domain/checks'
import { uid } from '../domain/ops'
import type { Gear, GearKind, Project } from '../domain/types'
import { editLibrary, toast, useStore } from '../store/store'
import { Btn, cx, Empty, Field, Num, Pick, Sheet, Text } from '../ui/common'

const put = (id: string, patch: Partial<Gear>) => editLibrary((l) => ({ ...l, gear: l.gear.map((g) => (g.id === id ? { ...g, ...patch } : g)) }))

export function GearView({ p }: { p: Project | null }) {
  const gear = useStore((s) => s.lib.gear)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<GearKind | ''>('')
  const [open, setOpen] = useState<string | null>(null)
  const need = useMemo(() => (p ? micCount(p) : new Map<string, number>()), [p])
  const t = q.trim().toLowerCase()
  const list = gear.filter((g) => (!kind || g.kind === kind) && (!t || `${g.name} ${g.place} ${g.note}`.toLowerCase().includes(t)))
  const cur = gear.find((g) => g.id === open)
  const add = () => { const g: Gear = { id: uid(), name: q.trim(), kind: kind || 'dynamic', qty: 1, out: 0, place: '', note: '' }; editLibrary((l) => ({ ...l, gear: [g, ...l.gear] })); setOpen(g.id) }
  const drop = (g: Gear) => { setOpen(null); editLibrary((l) => ({ ...l, gear: l.gear.filter((x) => x.id !== g.id) })); toast(`${josa(`'${g.name}'`, '을/를')} 지웠습니다.`, () => editLibrary((l) => ({ ...l, gear: [g, ...l.gear] }))) }
  const missing = [...need].filter(([n]) => !gear.some((g) => g.name === n))
  return (
    <div className="view"><div className="narrow stack" style={{ maxWidth: 900 }}>
      <div className="head" style={{ margin: 0 }}><h1>장비 목록</h1><Btn kind="pri" onClick={add}><Plus />장비</Btn></div>
      <p className="small">가진 수량을 적어 두면 프로젝트에서 모자란 마이크를 알려 드립니다. 비워 두면 아직 안 센 것으로 봅니다.</p>
      <div className="row nowrap">
        <input type="search" aria-label="장비 찾기" placeholder="장비 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="종류" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as GearKind)}><option value="">모든 종류</option>{Object.entries(GEAR_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      {!list.length && <Empty title="맞는 장비가 없습니다" />}
      <div className="lclist">{list.map((g) => {
        const n = need.get(g.name) ?? 0, have = g.qty == null ? null : g.qty - g.out, short = have != null && n > have
        return (
          <button type="button" key={g.id} onClick={() => setOpen(g.id)}>
            <span className="grow"><b>{g.name || '이름 없음'}</b> <small>{[GEAR_KINDS[g.kind], g.place, g.note].filter(Boolean).join(' · ')}</small></span>
            {n > 0 && <small className={cx(short && 'err')}>이 프로젝트 {n}개{short && ', 모자람'}</small>}
            <b style={{ minWidth: 54, textAlign: 'right' }}>{have == null ? <small>안 셈</small> : `${have}개`}</b>
          </button>
        )
      })}</div>
      {missing.length > 0 && <p className="small">목록에 없는 마이크·DI: {missing.map(([n, k]) => `${n} ${k}개`).join(', ')}</p>}
      {cur && (
        <Sheet title={cur.name || '새 장비'} onClose={() => setOpen(null)} foot={<><Btn onClick={() => drop(cur)}><Trash2 />삭제</Btn><Btn kind="pri" onClick={() => setOpen(null)}>완료</Btn></>}>
          <Field label="이름">{(i) => <Text id={i} data-focus value={cur.name} onValue={(name) => put(cur.id, { name })} />}</Field>
          <Field label="종류">{(i) => <Pick id={i} value={cur.kind} options={GEAR_KINDS} onValue={(k) => put(cur.id, { kind: k })} />}</Field>
          <div className="two">
            <Field label="가진 수량">{(i) => <Num id={i} allowEmpty min={0} max={999} step={1} value={cur.qty} onValue={(qty) => put(cur.id, { qty })} />}</Field>
            <Field label="못 쓰는 수량" hint="대여 중이거나 고장">{(i) => <Num id={i} min={0} max={999} step={1} value={cur.out} onValue={(out) => put(cur.id, { out: out ?? 0 })} />}</Field>
          </div>
          <Field label="보관 장소">{(i) => <Text id={i} value={cur.place} onValue={(place) => put(cur.id, { place })} />}</Field>
          <Field label="메모">{(i) => <Text id={i} value={cur.note} onValue={(note) => put(cur.id, { note })} />}</Field>
        </Sheet>
      )}
    </div></div>
  )
}
