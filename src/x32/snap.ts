import { uid } from '../domain/ops'
import * as db from '../store/db'
import { x32 } from './client'
import { areaOf, A, CHS, everything, STRIPS, type Area, type Val } from './params'
import { headamp } from './project'

export interface Snap { id: string; name: string; at: number; from: string; vals: Record<string, Val> }
const PRE = 'x32/'
export const listSnaps = async (): Promise<Snap[]> => ([...(await db.all(PRE)).values()] as Snap[]).sort((a, b) => b.at - a.at)
export const dropSnap = (id: string) => db.write(new Map(), [PRE + id])
const addrs = () => everything(CHS.flatMap((c) => { const h = headamp(c.n); return h == null ? [] : [h] }))
/** 콘솔의 지금 상태를 통째로 읽어 이 기기에 저장한다. */
export async function takeSnap(name: string): Promise<{ snap: Snap; missing: number }> {
  const list = addrs()
  const missing = await x32.load(list, true)
  const lost = new Set(missing)
  const vals: Snap['vals'] = {}
  for (const a of list) { const v = x32.vals.get(a); if (v !== undefined && !lost.has(a)) vals[a] = v }
  const snap = { id: uid(), name, at: Date.now(), from: x32.info.console?.name ?? '', vals }
  await db.write(new Map([[PRE + snap.id, snap]]))
  return { snap, missing: missing.length }
}
export interface Diff { key: string; name: string; areas: Partial<Record<Area, [string, Val][]>>; n: number }
/** Snapshot과 지금 콘솔이 다른 곳을 채널별로 모은다. */
export async function compare(s: Snap): Promise<Diff[]> {
  await x32.load(Object.keys(s.vals), true)
  const by = new Map<string, Diff>()
  for (const [a, v] of Object.entries(s.vals)) {
    const cur = x32.vals.get(a)
    if (cur === undefined || cur === v || (typeof cur === 'number' && typeof v === 'number' && Math.abs(cur - v) < 0.002)) continue
    const ha = /^\/headamp\/(\d{3})\//.exec(a)
    const strip = ha ? CHS.find((c) => headamp(c.n) === Number(ha[1])) : STRIPS.find((x) => a.startsWith(`${x.key}/`))
    const key = strip?.key ?? 'etc'
    const d = by.get(key) ?? { key, name: strip ? `${strip.label}${x32.str(A.name(strip)) && ` ${x32.str(A.name(strip))}`}` : '전체 설정', areas: {}, n: 0 }
    const ar = areaOf(a)
    ;(d.areas[ar] ??= []).push([a, v])
    d.n++
    by.set(key, d)
  }
  const order = (k: string) => { const i = STRIPS.findIndex((x) => x.key === k); return i < 0 ? 999 : i }
  return [...by.values()].sort((a, b) => order(a.key) - order(b.key))
}
