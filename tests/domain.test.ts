import { describe, expect, it } from 'vitest'
import { beatMs, distanceToMs, noteName, soundSpeed } from '../src/domain/calc'
import { checkProject, packingList } from '../src/domain/checks'
import { allConsoles, CONSOLES, limit, SPEC_FIELDS } from '../src/domain/consoles'
import { diffChannels, diffItems } from '../src/domain/diff'
import { buildFlow, trace } from '../src/domain/flow'
import * as ops from '../src/domain/ops'
import { fromTemplate, TEMPLATES } from '../src/domain/templates'

const gear = ops.newLibrary().gear
const x32 = CONSOLES.find((c) => c.id === 'behringer-x32')!
const worship = () => fromTemplate('worship', '주일')

describe('배치도 → 입력 연동', () => {
  it('드럼을 놓으면 후보가 나오고 확인해야 채널이 생긴다', () => {
    const { project: p } = ops.addItem(ops.newProject('t'), 'drums', 1, 1)
    expect(p.channels).toHaveLength(0)
    const d = ops.draftsFrom(p)
    expect(d.map((x) => x.name)).toEqual(['킥', '스네어', '하이햇', '탐 1', '탐 2', '플로어 탐', '오버헤드'])
    d[2].use = false
    const q = ops.applyDrafts(p, d, gear)
    expect(q.channels).toHaveLength(7) // 6개 중 오버헤드가 L/R
    expect(q.channels.find((c) => c.name === '킥')!.phantom).toBe('off')
    expect(q.channels.filter((c) => c.name === '오버헤드').map((c) => [c.side, c.phantom])).toEqual([['L', 'on'], ['R', 'on']])
    expect(ops.draftsFrom(q)).toHaveLength(0) // 다시 만들지 않는다
  })
  it('장비를 지우면 연결된 채널·Monitor Mix·체크 기록이 남지 않는다', () => {
    let p = worship()
    const it0 = p.items.find((i) => i.type === 'drums')!
    const kick = p.channels.find((c) => c.itemId === it0.id)!
    const mon = p.outputs.find((o) => o.use === 'wedge')!
    p = { ...p, mix: { [mon.id]: { [kick.id]: 2 } }, checks: { [kick.id]: { state: 'ok', note: '', at: 1 } }, songs: [{ id: 's', kind: 'song' as const, sec: null, title: '', key: '', bpm: null, lead: '', notes: '', off: [kick.id] }] }
    const q = ops.removeItems(p, [it0.id], true)
    expect(JSON.stringify(q)).not.toContain(kick.id)
    expect(JSON.stringify(q)).not.toContain(it0.id)
    const r = ops.removeItems(p, [it0.id], false)
    expect(r.channels).toHaveLength(p.channels.length)
    expect(JSON.stringify(r)).not.toContain(it0.id)
  })
  it('Stagebox를 지우면 포트 배정이 풀린다', () => {
    const p = worship()
    const q = ops.removeItems(p, [p.items.find((i) => i.type === 'stagebox')!.id], true)
    expect(q.boxes).toHaveLength(0)
    expect(q.channels.every((c) => c.src.box === 'local' && c.src.port === null)).toBe(true)
  })
  it('두 번째 Stagebox는 SB2', () => {
    const a = ops.addItem(ops.newProject('t'), 'stagebox', 1, 1).project
    expect(ops.addItem(a, 'stagebox', 1, 1).project.boxes.map((b) => b.name)).toEqual(['SB1', 'SB2'])
  })
})

describe('채널 편집', () => {
  it('Stereo 짝은 이름·48V를 같이 바꾸고 포트는 따로 둔다', () => {
    let p = ops.newProject('t')
    p = { ...p, channels: [ops.makeChannel({ id: 'a', name: '신디' })] }
    p = ops.toggleStereo(p, 'a')
    const r = p.channels[1]
    p = ops.patchChannel(p, r.id, { name: '피아노', phantom: 'on', src: { box: 'local', port: 5 } })
    expect(p.channels.map((c) => [ops.chName(c), c.phantom, c.src.port])).toEqual([['피아노 L', 'on', null], ['피아노 R', 'on', 5]])
    p = ops.toggleStereo(p, 'a')
    expect(p.channels.map((c) => [ops.chName(c), c.pair])).toEqual([['피아노 L', null], ['피아노 R', null]])
  })
  it('한쪽만 지우면 남은 쪽은 Mono가 된다', () => {
    let p = ops.toggleStereo({ ...ops.newProject('t'), channels: [ops.makeChannel({ id: 'a', name: 'x' })] }, 'a')
    p = ops.removeChannels(p, ['a'])
    expect(p.channels).toMatchObject([{ pair: null, side: null }])
  })
  it('순서를 옮길 때 Stereo는 붙어 다닌다', () => {
    let p = { ...ops.newProject('t'), channels: [ops.makeChannel({ id: 'a', name: 'a' }), ops.makeChannel({ id: 'b', name: 'b' })] }
    p = ops.toggleStereo(p, 'a')
    p = ops.moveChannel(p, 'b', -1)
    expect(p.channels.map(ops.chName)).toEqual(['b', 'a L', 'a R'])
  })
  it('자동 배정은 이미 배정한 포트를 피하고 포트 수를 넘지 않는다', () => {
    const p = { ...ops.newProject('t'), channels: [1, 2, 3, 4].map((i) => ops.makeChannel({ id: String(i), src: { box: 'local', port: i === 2 ? 1 : null } })) }
    expect(ops.autoPatchIn(p, 'local', 3).channels.map((c) => c.src.port)).toEqual([2, 1, 3, null])
  })
})

describe('검사', () => {
  it('기본 템플릿에는 오류가 없다', () => {
    for (const t of TEMPLATES) expect(checkProject(fromTemplate(t.key, 't'), x32, gear).filter((i) => i.level === 'error')).toEqual([])
  })
  it('포트 중복, 없는 포트, 48V, Bus 초과를 찾는다', () => {
    const p = worship()
    const has = (q: typeof p, s: string) => checkProject(q, x32, gear).some((i) => i.level === 'error' && i.text.includes(s))
    expect(has(ops.patchChannel(p, p.channels[1].id, { src: p.channels[0].src }), '겹칩니다')).toBe(true)
    expect(has(ops.patchChannel(p, p.channels[0].id, { src: { box: p.boxes[0].id, port: 99 } }), '없는 포트')).toBe(true)
    expect(has(ops.patchChannel(p, p.channels.find((c) => c.mic === 'RØDE NT5')!.id, { phantom: 'off' }), '48V')).toBe(true)
    expect(has(ops.patchOutput(p, p.outputs.find((o) => o.kind === 'mix')!.id, { bus: 17 }), 'Mix Bus')).toBe(true)
    expect(has(ops.patchChannel(p, p.channels[0].id, { dcas: [9] }), 'DCA')).toBe(true)
  })
  it('콘솔이 지원하지 않는 연결은 단정하지 않고 확인하라고 한다', () => {
    const p = worship()
    const at = (protocol: 'Dante' | 'AES50') => checkProject({ ...p, boxes: p.boxes.map((b) => ({ ...b, protocol })) }, x32, gear).find((i) => i.area === 'box')!
    expect(at('Dante')).toMatchObject({ level: 'warn' })
    expect(at('Dante').text).toContain('확인')
    expect(at('AES50')).toMatchObject({ level: 'info' })
  })
  it('보유 수량이 모자라면 알려준다', () => {
    const g = gear.map((x) => (x.name === 'Shure SM58' ? { ...x, qty: 3, out: 1 } : x))
    expect(checkProject(worship(), null, g).find((i) => i.area === 'gear')!.text).toContain('3개 필요, 쓸 수 있는 수량 2개')
  })
  it('준비물 수가 채널 수와 맞는다', () => {
    const p = worship()
    const mics = packingList(p).filter((r) => r.group === '마이크·DI').reduce((s, r) => s + r.n, 0)
    expect(mics).toBe(p.channels.length)
  })
})

describe('콘솔 DB', () => {
  it('모든 값에 확인 상태가 있고, 값이 없으면 미확인이다', () => {
    for (const c of CONSOLES) {
      expect(c.sources.length, c.model).toBeGreaterThan(0)
      for (const [k] of SPEC_FIELDS) expect(c.specs[k].v === null, `${c.model} ${k}`).toBe(c.specs[k].s === 'unknown')
    }
  })
  it('사용자 수정값은 구분되고 숫자를 읽는다', () => {
    const lib = { ...ops.newLibrary(), consoleEdits: { 'behringer-x32': { dca: { v: '10', at: 1, history: [] } } } }
    expect(allConsoles(lib)[0].specs.dca).toEqual({ v: '10', s: 'user' })
    expect(limit({ v: '12 Stereo', s: 'official' })).toBe(24)
    expect(limit({ v: 'L/R/C', s: 'official' })).toBeNull()
    expect(limit({ v: null, s: 'unknown' })).toBeNull()
  })
})

describe('비교', () => {
  it('복제 직후에는 차이가 없고, 바꾼 것만 나온다', () => {
    const a = worship()
    let b = ops.duplicateProject(a, '다음 주')
    expect(diffChannels(b.base!, ops.baselineOf(b))).toEqual([])
    b = ops.patchChannel(b, b.channels[0].id, { mic: 'AKG D112' })
    b = ops.removeChannels(b, [b.channels.at(-1)!.id])
    const d = diffChannels(b.base!, ops.baselineOf(b))
    expect(d.find((x) => x.kind === 'mod' && x.name === '킥')!.changes).toEqual([{ field: '마이크·DI', from: 'Shure Beta 52A', to: 'AKG D112' }])
    expect(d.filter((x) => x.kind === 'del')).toHaveLength(1)
    expect(diffItems(b.base!, ops.baselineOf(b))).toEqual({ added: [], removed: [], moved: [] })
  })
})

describe('신호 흐름', () => {
  it('킥에서 Main 스피커까지 이어진다', () => {
    const p = worship()
    const f = buildFlow(p)
    const hit = trace(f, `s-${p.channels[0].id}`)
    for (const o of p.outputs.filter((x) => x.kind === 'main')) expect(hit.has(`d-${o.id}`)).toBe(true)
    expect([...hit].some((x) => x.startsWith('d-') && p.outputs.some((o) => o.kind === 'mix' && x === `d-${o.id}`))).toBe(false)
  })
  it('흐름도의 모든 선은 실제 노드를 잇고, DCA는 선이 아니다', () => {
    const p = ops.patchChannel(worship(), worship().channels[0].id, {})
    const q = { ...p, channels: p.channels.map((c) => ({ ...c, dcas: [1] })) }
    const f = buildFlow(q)
    const ids = new Set(f.nodes.map((n) => n.id))
    for (const e of f.edges) expect(ids.has(e.from) && ids.has(e.to)).toBe(true)
    expect(f.dcas).toEqual([{ n: 1, channels: q.channels.map((c) => c.id) }])
  })
})

describe('저장·불러오기', () => {
  it('저장했다 열면 똑같다', () => {
    const p = ops.duplicateProject(worship(), 'x')
    expect(ops.parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
  it('이상한 파일은 거절하고, 빠진 값은 채운다', () => {
    for (const bad of [null, 3, 'x', [], {}, { name: 'a' }, { ...worship(), schema: 99 }]) expect(ops.parseProject(bad)).toBeNull()
    const p = ops.parseProject({ name: 'a', channels: [{ name: 'k', phantom: 'zzz', src: 5 }], items: [{ x: 'NaN' }] })!
    expect(p.channels[0]).toMatchObject({ phantom: 'check', src: { box: 'local', port: null } })
    expect(p.items[0].x).toBe(1)
  })
})

describe('계산기', () => {
  it('음속·거리·BPM·음 이름', () => {
    expect(soundSpeed(20)).toBeCloseTo(343.2, 1)
    expect(distanceToMs(34.32, 20)).toBeCloseTo(100, 1)
    expect(beatMs(120)).toBe(500)
    expect(noteName(440)).toBe('A4')
    expect(noteName(261.6)).toBe('C4')
  })
})
