import { expect, it } from 'vitest'
import { checkProject, packingList } from '../src/domain/checks'
import { CONSOLES } from '../src/domain/consoles'
import { buildFlow, trace } from '../src/domain/flow'
import * as ops from '../src/domain/ops'
import { autoSlots, drumBus, pmLeft, pmRoute, pmSlots, setSlot } from '../src/domain/pmix'
import { fromTemplate } from '../src/domain/templates'
import type { Project } from '../src/domain/types'
import { tables } from '../src/export/tables'
import { x32 } from '../src/x32/client'
import { A, AREAS, areaOf, BUSES, CHS, everything } from '../src/x32/params'
import { mixAddrs, p16Addrs, p16Name, p16Source, pull, push, pushPlan } from '../src/x32/project'
import { startDemoFor } from './rackhelp'

const X = CONSOLES.find((c) => c.id === 'behringer-x32')!, SQ = CONSOLES.find((c) => c.id === 'ah-sq5')!
const base = (key = 'concert') => ops.addItem(fromTemplate(key, 'x'), 'p16', 1, 1).project
const filled = (p: Project) => ({ ...p, pm: { ...p.pm, slots: autoSlots(p) } })
const texts = (p: Project, c = X) => checkProject(p, c, []).map((i) => i.text).join('\n')

it('P16을 놓으면 시스템이 정해지고, 채널을 안 정했으면 알려 준다', () => {
  const p = base()
  expect(p.pm).toMatchObject({ system: 'p16', size: 16 }); expect(texts(p)).toContain('보낼 채널을 아직 정하지 않았습니다')
  expect(ops.draftsFrom(p)).toEqual([]) // P16은 콘솔 Bus를 쓰지 않으므로 출력을 권하지 않는다
})
it('자동으로 채우기: 16칸을 넘지 않고, 보컬은 남기고, Stereo는 붙어 있고, 뺀 채널을 알려 준다', () => {
  const p = filled(base()), s = pmSlots(p).filter((x) => x != null)
  expect(p.channels.length).toBeGreaterThan(16); expect(s.length).toBeLessThanOrEqual(16)
  const heads = p.channels.filter((c) => c.group === 'vocal').map((c) => `ch:${c.id}`); expect(heads.every((k) => p.pm.slots.includes(k))).toBe(true)
  p.pm.slots.forEach((k, i) => { const c = p.channels.find((x) => `ch:${x.id}` === k); if (c?.side === 'L') expect(p.pm.slots[i + 1]).toBe(`ch:${p.channels.find((x) => x.pair === c.pair && x.side === 'R')!.id}`) })
  const on = new Set(p.pm.slots); expect(pmLeft(p)).toEqual(p.channels.filter((c) => c.side !== 'R' && !on.has(`ch:${c.id}`)).map((c) => c.name)); expect(pmLeft(p).length).toBeGreaterThan(0)
  expect(pmLeft(filled(base('acoustic')))).toEqual([])
})
it('드럼 묶어서 채우기: 홀수에서 시작하는 Bus 한 쌍을 쓰고 단자 경고를 내지 않는다', () => {
  const p = drumBus(base())!, l = p.outputs.find((o) => o.name === '드럼 묶음' && o.side === 'L')!, r = p.outputs.find((o) => o.pair === l.pair && o.side === 'R')!
  expect(l.bus! % 2).toBe(1); expect(r.bus).toBe(l.bus! + 1); expect(p.pm.slots.slice(0, 2)).toEqual([`ou:${l.id}`, `ou:${r.id}`])
  expect(new Set(p.outputs.filter((o) => o.kind === 'mix').map((o) => o.bus)).size).toBe(p.outputs.filter((o) => o.kind === 'mix').length)
  expect(pmLeft(p)).toEqual([]); expect(checkProject(p, X, []).filter((i) => i.level === 'error')).toEqual([]); expect(texts(p)).not.toContain('포트를 배정하지 않은 출력')
  expect(drumBus(p)!.outputs).toHaveLength(p.outputs.length) // 두 번 눌러도 더 만들지 않는다
  expect(drumBus({ ...base(), outputs: Array.from({ length: 16 }, (_, i) => ops.makeOutput({ name: `m${i}`, bus: i + 1 })) })).toBeNull()
})
it('칸 바꾸기와 채널 삭제', () => {
  let p = base(); const keys = p.channels.find((c) => c.side === 'L')!, R = p.channels.find((c) => c.pair === keys.pair && c.side === 'R')!
  p = setSlot(p, 4, `ch:${keys.id}`); expect(p.pm.slots.slice(4, 6)).toEqual([`ch:${keys.id}`, `ch:${R.id}`])
  p = setSlot(p, 15, `ch:${p.channels[0].id}`); expect(p.pm.slots).toHaveLength(16)
  expect(texts(setSlot(p, 0, `ch:${p.channels[0].id}`))).toContain('같은 신호가 두 번')
  p = ops.removeChannels(p, [keys.id]); expect(p.pm.slots[4]).toBeNull(); expect(pmSlots(p)[15]!.name).toBe(ops.chName(p.channels[0]))
})
it('연결 안내: P16은 X32에 바로, Aviom은 거쳐서. Analog면 XLR 출력 수를 센다', () => {
  expect(pmRoute('p16', X).direct).toBe(true); expect(pmRoute('p16', SQ).direct).toBe(false); expect(pmRoute('aviom', X)).toMatchObject({ direct: false })
  const p = filled(fromTemplate('club', 'x')), av = { ...p, pm: { ...p.pm, system: 'aviom' as const, via: 'analog' as const } }
  expect(texts(av)).not.toContain('XLR 출력이 모자랍니다')
  const local = { ...av, outputs: av.outputs.map((o, i) => ({ ...o, dest: { box: 'local', port: i + 1 } })) }
  expect(texts(local)).toContain('콘솔 XLR 출력이 모자랍니다'); expect(texts({ ...local, pm: { ...local.pm, via: 'net' } })).not.toContain('XLR 출력이 모자랍니다')
})
it('저장·흐름도·채널표·준비물에 들어간다', () => {
  const p = drumBus(base())!, back = ops.parseProject(JSON.parse(JSON.stringify(p)))!
  expect(back.pm).toEqual(p.pm)
  const old = JSON.parse(JSON.stringify(p)); delete old.pm; expect(ops.parseProject(old)!.pm).toMatchObject({ system: null, slots: [] })
  expect(ops.parseProject({ ...old, pm: { system: 'x', size: 9999, slots: [1, 'ch:a', 'zz'], tap: 99 } })!.pm).toEqual({ system: null, size: 64, slots: [null, 'ch:a', null], tap: 8, via: 'net' })
  const f = buildFlow(p), kick = p.channels[0]; expect(trace(f, `s-${kick.id}`).has('pmd')).toBe(true); expect(f.edges.every((e) => f.nodes.some((n) => n.id === e.from) && f.nodes.some((n) => n.id === e.to))).toBe(true)
  const t = tables(p).find((x) => x.key === 'pm')!; expect(t.title).toBe('Behringer P16 채널표'); expect(t.rows).toHaveLength(16); expect(t.rows[0]).toEqual([1, '드럼 묶음 L', expect.stringMatching(/^Bus \d+$/)])
  const pack = packingList(p).map((r) => `${r.name} ${r.n}`); expect(pack).toContain('P16-M 1'); expect(pack).toContain('CAT5e 케이블 1')
})
it('X32로 보내기: 다른 것만, 확인된 번호로, 콘솔에 들어간 것까지 확인', async () => {
  const con = await startDemoFor(x32), made = drumBus(base())!, wedge = made.outputs.find((o) => o.kind === 'mix' && o.name !== '드럼 묶음' && !o.pair)!
  const p = { ...made, mix: { ...made.mix, [wedge.id]: { [made.channels[0].id]: 3 as const } } }, l = p.outputs.find((o) => o.name === '드럼 묶음')!
  expect(p16Addrs({ ...p, pm: { ...p.pm, system: 'aviom' } })).toEqual([])
  await x32.need([...mixAddrs(p), ...p16Addrs(p)])
  const plan = pushPlan(p, {}), rows = plan.rows.filter((r) => r.part === 'P16')
  expect(plan.notes.filter((n) => n.part === 'P16').every((n) => n.text.startsWith('P16'))).toBe(true)
  expect(rows[0]).toMatchObject({ addr: '/outputs/p16/01/src', from: 'CH 01', to: `Bus ${l.bus}`, v: 3 + l.bus! })
  const r = await push(rows, false); expect(r.failed).toEqual([]); expect(con.vals.get(A.p16(1, 'src'))).toBe(3 + l.bus!); expect(con.vals.get(A.p16(3, 'pos'))).toBe(7)
  expect(pushPlan(p, {}).rows.filter((x) => x.part === 'P16')).toEqual([])
  // P16만 보내도 드럼이 들려야 한다: 전용 Bus가 켜지고, 드럼 채널의 Send가 Pre Fader로 올라간다
  const bus = l.bus!, kick = p.channels.findIndex((c) => c.group === 'drum'), oh = p.channels.findIndex((c) => c.group === 'drum' && c.side === 'L'), vox = p.channels.findIndex((c) => c.group === 'vocal')
  expect(con.vals.get(A.on(BUSES[bus - 1]))).toBe(1); expect(con.vals.get(A.busLink(bus))).toBe(1)
  for (const b of [bus, bus + 1]) { expect(Number(con.vals.get(A.send(CHS[kick], b, 'level')))).toBeCloseTo(0.75, 2); expect(con.vals.get(A.send(CHS[kick], b, 'on'))).toBe(1) }
  expect(con.vals.get(A.send(CHS[kick], bus, 'type'))).toBe(3); expect([oh, oh + 1].map((k) => con.vals.get(A.send(CHS[k], bus, 'pan')))).toEqual([0, 1])
  expect(Number(con.vals.get(A.send(CHS[vox], bus, 'level')))).toBe(0); expect(pushPlan(p, {}).rows.filter((x) => x.part === 'Monitor Mix').map((x) => x.addr)).toEqual([A.send(CHS[0], wedge.bus!, 'level')]) // 다른 Monitor는 건드리지 않는다
  p.pm.slots.forEach((k, i) => { if (k) expect(con.vals.get(A.p16(i + 1, 'src'))).toBe(p16Source(p, k)) })
  expect(pull({ ...p, pm: { ...p.pm, slots: [] } }, {}).project.pm.slots.slice(0, p.pm.slots.length)).toEqual(p.pm.slots)
  expect([0, 1, 4, 20, 26, 57, 60].map(p16Name)).toEqual(['끔', 'Main L', 'Bus 1', 'Matrix 1', 'CH 01', 'CH 32', '다른 신호 (60번)'])
})
it('Snapshot에 P16 출력이 들어가고 따로 고를 수 있다', () => {
  const l = everything([]).filter((a) => a.startsWith('/outputs/')); expect(l).toHaveLength(32); expect(l.every((a) => areaOf(a) === 'P16')).toBe(true); expect(AREAS).toContain('P16')
})
