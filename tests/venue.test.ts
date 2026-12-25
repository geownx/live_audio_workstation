import { expect, it } from 'vitest'
import { checkProject } from '../src/domain/checks'
import { CONSOLES } from '../src/domain/consoles'
import { addItem, draftsFrom, parseProject } from '../src/domain/ops'
import { left, lenText, parseLen, spare, starts, total } from '../src/domain/run'
import { fromTemplate, TEMPLATES } from '../src/domain/templates'
import type { Song } from '../src/domain/types'
import { asciiName } from '../src/x32/ascii'

const cue = (sec: number | null, kind: Song['kind'] = 'song'): Song => ({ id: String(Math.random()), kind, sec, title: '', key: '', bpm: null, lead: '', notes: '', off: [] })
const x32 = CONSOLES.find((c) => c.model.startsWith('X32'))!

it.each(TEMPLATES.map((t) => [t.name, t.key]))('%s 구성은 X32 한 대로 오류 없이 쓸 수 있다', (_, key) => {
  const p = fromTemplate(key, 'x')
  expect(checkProject(p, x32, []).filter((i) => i.level === 'error').map((i) => i.text)).toEqual([])
  expect(p.channels.length).toBeLessThanOrEqual(32)
  expect([...p.channels, ...p.outputs].filter((x) => ('src' in x ? x.src : x.dest).port == null)).toEqual([])
  for (const l of [p.channels, p.outputs]) { const n = l.map((x) => `${x.name}|${x.side}`); expect(new Set(n).size).toBe(n.length) }
  for (const o of p.outputs) if (o.kind === 'mix' && o.side === 'L') expect(o.bus! % 2).toBe(1)
  const names = p.channels.map((c) => asciiName(c.name + (c.side ? ` ${c.side}` : '')))
  expect(new Set(names).size).toBe(names.length)
})
it('기타 앰프가 있으면 그 수만큼만 DI 채널을 권하지 않는다', () => {
  let p = fromTemplate('club', 'x')
  expect(draftsFrom(p)).toEqual([])
  p = addItem(p, 'egtr', 1, 1).project
  expect(draftsFrom(p).map((d) => d.itemId)).toEqual([p.items.at(-1)!.id])
  const first = p.items.find((i) => i.type === 'egtr')!
  expect(draftsFrom(p, [first.id])).toHaveLength(1)
})
it('길이를 읽고 쓴다', () => {
  expect(['4:30', '4', '90분', '1:05:00', '', '4:70', 'abc'].map(parseLen)).toEqual([270, 240, 5400, 3900, null, undefined, undefined])
  expect([270, 3900, 5].map(lenText)).toEqual(['4:30', '1:05:00', '0:05'])
})
it('시작 예정과 남은 시간. 길이를 모르면 아는 척하지 않는다', () => {
  const l = [cue(270), cue(90, 'talk'), cue(null), cue(300)]
  expect(starts(l, '23:55')).toEqual(['23:55', '23:59', '00:01', null])
  expect(starts(l, '')).toEqual([null, null, null, null])
  expect(total(l)).toEqual({ sec: 660, unknown: 1 })
  expect(left(l, 0, 100)).toEqual({ sec: 170 + 390, unknown: 1 })
  expect(left(l, 0, 999)).toEqual({ sec: 390, unknown: 1 })
})
it('끝나야 하는 시각은 자정을 넘겨도 맞다', () => {
  const at = (h: number, m: number) => new Date(2026, 0, 1, h, m)
  expect(spare(at(21, 24), '21:30')).toBe(6); expect(spare(at(21, 38), '21:30')).toBe(-8)
  expect(spare(at(23, 50), '00:10')).toBe(20); expect(spare(at(0, 5), '23:55')).toBe(-10); expect(spare(at(1, 0), '')).toBeNull()
})
it('예전에 저장한 프로젝트도 그대로 열린다', () => {
  const old = JSON.parse(JSON.stringify(fromTemplate('worship', 'x')))
  delete old.startAt; delete old.endAt; old.songs = [{ id: 'a', title: '예전 곡', key: 'G', bpm: 72, lead: '', notes: '', off: [] }]
  const p = parseProject(old)!
  expect(p.songs[0]).toMatchObject({ title: '예전 곡', kind: 'song', sec: null }); expect([p.startAt, p.endAt]).toEqual(['', ''])
  expect(parseProject({ ...old, startAt: '25:00', endAt: '21:30' })).toMatchObject({ startAt: '', endAt: '21:30' })
})
