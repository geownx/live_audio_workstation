import { describe, expect, it } from 'vitest'
import { ResonanceFinder } from '../src/audio/resonance'
import { startDemoFor } from './rackhelp'
import { A, CHS, RTA_HZ } from '../src/x32/params'
import { headamp, ROUTE } from '../src/x32/project'
import { bypassRack, connectRack, rackBlocks, rackPlan, watchRack } from '../src/x32/rack'
import { x32 } from '../src/x32/client'

const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647) })()
/** 핑크에 가까운 바탕 + 0.4초마다 바뀌는 음 + 고정 공진 */
const music = (t: number, peak: number, gain: number) => { const note = 20 + Math.floor((Math.floor(t / 0.4) * 37) % 60); return RTA_HZ.map((hz, k) => -40 - 6 * Math.log2(hz / 200) * 0.5 + (rnd() - 0.5) * 6 + (k === note ? 18 : 0) + gain * Math.exp(-(((k - peak) / 1.3) ** 2))) }
const run = (f: ResonanceFinder, secs: number, src: (t: number) => number[]) => { for (let t = 0; t < secs; t += 0.1) f.push(src(t), 0.1) }

describe('공진 분석', () => {
  it('곡이 바뀌어도 남는 봉우리를 찾는다', () => {
    const f = new ResonanceFinder(RTA_HZ)
    run(f, 15, (t) => music(t, 37, 9))
    const r = f.result()
    expect(r).toHaveLength(1)
    expect(Math.abs(Math.log2(r[0].hz / RTA_HZ[37]))).toBeLessThan(0.06)
    expect(r[0].over).toBeGreaterThan(6); expect(r[0].share).toBeGreaterThan(0.8); expect(r[0].cut).toBeLessThan(-3)
  })
  it('계속 바뀌는 음과 고른 소리는 공진이 아니다', () => { const f = new ResonanceFinder(RTA_HZ); run(f, 20, (t) => music(t, 37, 0)); expect(f.result()).toEqual([]) })
  it('충분히 듣기 전과 무음에서는 답하지 않는다', () => {
    const f = new ResonanceFinder(RTA_HZ); run(f, 3, (t) => music(t, 37, 12)); expect(f.result()).toEqual([])
    const g = new ResonanceFinder(RTA_HZ); run(g, 20, () => RTA_HZ.map(() => -100)); expect(g.heard).toBe(0)
  })
})
describe('SuperRack', () => {
  it('원래 경로를 두고 카드 경로만 준비해 켠다', async () => {
    const con = await startDemoFor(x32)
    const before = [0, 1, 2, 3].map((k) => con.num(`/config/routing/IN/${['1-8', '9-16', '17-24', '25-32'][k]}`))
    await connectRack([0, 1])
    expect(con.num(ROUTE)).toBe(1); expect(rackBlocks()).toEqual([0, 1])
    expect(con.num('/config/routing/CARD/9-16')).toBe(1); expect(con.num('/config/routing/PLAY/17-24')).toBe(2)
    expect([0, 1, 2, 3].map((k) => con.num(`/config/routing/IN/${['1-8', '9-16', '17-24', '25-32'][k]}`))).toEqual(before)
    await x32.load([A.haIndex(1)]); expect(x32.num(A.haIndex(1))).toBe(-1); expect(headamp(1)).toBe(0) // SuperRack 중에도 Gain 조절 가능
  })
  it('비상 버튼은 잠겨 있어도 바로 원래 소리로 돌린다', async () => {
    const con = await startDemoFor(x32)
    await connectRack([0]); x32.patch({ locked: true })
    const t = Date.now(); const p = bypassRack(); await new Promise((r) => setTimeout(r, 5))
    expect(con.num(ROUTE)).toBe(0); expect(Date.now() - t).toBeLessThan(50)
    await p; expect(x32.num(ROUTE)).toBe(0)
  })
  it('User In 경로는 카드 목록 번호로 바꿔 보낸다', async () => {
    const con = await startDemoFor(x32); con.vals.set('/config/routing/IN/1-8', 20); await x32.load(['/config/routing/IN/1-8'])
    expect(rackPlan([0]).list).toContainEqual(['/config/routing/CARD/1-8', 32])
    con.vals.set('/config/routing/IN/1-8', 17); await x32.load(['/config/routing/IN/1-8']); expect(rackPlan([0]).error).toContain('이미 카드')
  })
  it('한꺼번에 완전 무음이 되면 멈춤으로 의심한다', async () => {
    await startDemoFor(x32); await connectRack([0])
    const live = new Array(96).fill(1e-4), dead = CHS.map((_, k) => (k < 8 ? 0 : 0.1)), one = CHS.map((_, k) => (k === 3 ? 1e-4 : 0))
    expect(watchRack(live, 1000)).toBe(false); expect(watchRack(dead, 1100)).toBe(false); expect(watchRack(dead, 1800)).toBe(true)
    expect(watchRack(one, 1900)).toBe(false); expect(watchRack(one, 9000)).toBe(false)
  })
})
