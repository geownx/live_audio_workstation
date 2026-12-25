import { useSyncExternalStore } from 'react'

/** 공연 중 상태: 지금 곡, 곡 Mute를 적용한 곡, 공연을 시작한 시각, 지금 순서로 넘어온 시각. 이 기기에만 두고, 새로고침해도 남는다. */
export interface Now { song: string | null; applied: string | null; start: number | null; cueAt: number | null; follow: boolean; pins: string[] | null }
const EMPTY: Now = { song: null, applied: null, start: null, cueAt: null, follow: false, pins: null }
const key = (pid: string) => `law-now-${pid}`
const cache = new Map<string, Now>()
const subs = new Set<() => void>()
export function getNow(pid: string): Now {
  let n = cache.get(pid)
  if (!n) { try { n = { ...EMPTY, ...JSON.parse(localStorage.getItem(key(pid)) ?? '{}') } as Now } catch { n = EMPTY } cache.set(pid, n) }
  return n
}
export function setNow(pid: string, patch: Partial<Now>) {
  const n = { ...getNow(pid), ...patch }
  cache.set(pid, n)
  try { localStorage.setItem(key(pid), JSON.stringify(n)) } catch { /* 이번에만 씀 */ }
  subs.forEach((f) => f())
}
export const useNow = (pid: string): Now => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => getNow(pid))
