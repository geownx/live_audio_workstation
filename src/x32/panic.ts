import { useSyncExternalStore } from 'react'
import { x32 } from './client'
import { A, BUSES, MAIN } from './params'
import { refuse } from './parts'

// Mute All: Main·Center·Bus를 한꺼번에 끄고, 다시 누르면 원래 켜져 있던 것만 켠다.
// Mixer와 공연 화면이 같은 상태를 써야 어느 쪽에서든 풀 수 있다.
const OUTS = [A.on(MAIN), '/main/m/mix/on', ...BUSES.map(A.on)]
let list: string[] | null = null
const subs = new Set<() => void>()
const set = (l: string[] | null) => { if (l === list) return; list = l; subs.forEach((f) => f()) }
export const usePanic = (): boolean => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => !!list)

export async function togglePanic(): Promise<void> {
  if (!x32.canWrite) return refuse()
  if (list) { const l = list; set(null); await x32.send('소리 다시 켜기', l.map((a) => [a, 1])); return }
  const l = OUTS.filter((a) => x32.num(a) === 1)
  x32.set('Mute All', l.map((a) => [a, 0]))
  set(l)
}
// 연결을 끊었거나, 콘솔에서 직접 Main을 켰으면 끝난 것으로 본다
x32.subInfo(() => { if (x32.info.status === 'off') set(null) })
x32.sub(A.on(MAIN), () => { if (list?.includes(A.on(MAIN)) && x32.num(A.on(MAIN)) === 1) set(null) })
