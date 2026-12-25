import { beforeAll, expect, it } from 'vitest'
import { x32 } from '../src/x32/client'
import { togglePanic } from '../src/x32/panic'
import { A, BUSES, MAIN } from '../src/x32/params'
import type { SimConsole } from '../src/x32/sim'
import { startDemoFor } from './rackhelp'

let con: SimConsole
const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms))
beforeAll(async () => { con = await startDemoFor(x32) })
it('Mute All은 켜져 있던 것만 끄고, 풀면 그대로 돌아온다', async () => {
  x32.set('미리 끔', [[A.on(BUSES[4]), 0]]); await wait()
  await togglePanic(); await wait(400)
  expect(con.vals.get(A.on(MAIN))).toBe(0); expect(BUSES.every((b) => con.vals.get(A.on(b)) === 0)).toBe(true)
  await togglePanic(); await wait(400)
  expect(con.vals.get(A.on(MAIN))).toBe(1); expect(con.vals.get(A.on(BUSES[0]))).toBe(1)
  expect(con.vals.get(A.on(BUSES[4]))).toBe(0)
})
it('잠겨 있으면 아무것도 끄지 않는다', async () => {
  x32.patch({ locked: true })
  await togglePanic(); await wait()
  expect(con.vals.get(A.on(MAIN))).toBe(1)
  x32.patch({ locked: false })
})
it('Mute된 사이 Main을 다시 켜면, 다음에 누를 때 다시 끈다', async () => {
  await togglePanic(); await wait(400)
  x32.set('Main 켜기', [[A.on(MAIN), 1]]); await wait()
  await togglePanic(); await wait(400)
  expect(con.vals.get(A.on(MAIN))).toBe(0)
})
