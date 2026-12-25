import { josa } from '../domain/josa'
import { useSyncExternalStore } from 'react'
import { toast } from '../store/store'
import { x32 } from './client'
import { BLOCKS, two, type Val } from './params'
import { ROUTE } from './project'

// SuperRack(Waves SuperRack) 연결. 콘솔에는 입력 경로가 두 벌(IN, PLAY) 있고 routswitch 값 하나로 통째로 바뀐다.
//   평소(0)  : 무대 단자 → 채널
//   SuperRack(1): 무대 단자 → 카드 → SuperRack → 카드 → 채널
// 원래 경로는 건드리지 않으므로 컴퓨터가 멈춰도 명령 하나로 돌아온다. SuperRack 프로그램 자체는 공개된 조작 방법이 없어 다루지 않는다.
const IN = (b: string) => `/config/routing/IN/${b}`
const PLAY = (b: string) => `/config/routing/PLAY/${b}`
const CARD = (b: string) => `/config/routing/CARD/${b}`
export const isCard = (v: number) => v >= 16 && v < 20

export interface Rack { silent: boolean; auto: boolean; bypassed: boolean; busy: boolean }
let state: Rack = { silent: false, auto: false, bypassed: false, busy: false }
const subs = new Set<() => void>()
const set = (p: Partial<Rack>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useRack = () => useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f) }, () => state)
export const setAuto = (auto: boolean) => set({ auto })

/** 지금 PLAY 경로에서 SuperRack을 거치는 묶음 */
export const rackBlocks = (): number[] => BLOCKS.flatMap((b, k) => (x32.num(PLAY(b), -1) === 16 + k ? [k] : []))
/** 이 묶음들을 SuperRack으로 돌리려면 바꿔야 할 값. 켜기 전에는 소리에 영향이 없다. */
export function rackPlan(want: number[]): { list: [string, Val][]; error: string } {
  const list: [string, Val][] = []
  const bad: string[] = []
  BLOCKS.forEach((b, k) => {
    const src = x32.num(IN(b), -1)
    if (src < 0) return void bad.push(b)
    const on = want.includes(k)
    if (on && isCard(src)) return void bad.push(b)
    // 카드 출력 목록에서는 User In이 20~23번이 아니라 32~35번이다
    if (on) list.push([CARD(b), src >= 20 ? src + 12 : src])
    list.push([PLAY(b), on ? 16 + k : src])
  })
  const aux = x32.vals.get('/config/routing/IN/AUX')
  if (aux !== undefined) list.push(['/config/routing/PLAY/AUX', aux])
  return { list, error: bad.length ? `CH ${josa(bad.join(', '), '은/는')} 이미 카드에서 소리를 받고 있어 SuperRack으로 돌릴 수 없습니다. 콘솔의 ROUTING 화면을 확인해 주세요.` : '' }
}
export const ready = (want: number[]) => { const p = rackPlan(want); return !p.error && want.length > 0 && p.list.every(([a, v]) => x32.vals.get(a) === v) }

export async function connectRack(want: number[]): Promise<void> {
  const p = rackPlan(want)
  if (p.error) return toast(p.error)
  if (!x32.canWrite) return toast('조작이 잠겨 있습니다. 위의 자물쇠를 풀어 주세요.')
  set({ busy: true })
  try {
    // 이미 SuperRack으로 나가는 중이면 PLAY를 바꾸는 순간 소리가 바뀌므로 먼저 원래 소리로 돌린다
    if (x32.num(ROUTE)) await x32.emergency(ROUTE, 0)
    const r = await x32.send('SuperRack 경로', p.list, false)
    if (r.failed.length) return toast('경로 일부가 콘솔에 들어가지 않았습니다. 소리는 바뀌지 않았으니 다시 눌러 주세요.')
    if (!(await x32.emergency(ROUTE, 1))) { await x32.emergency(ROUTE, 0); return toast('콘솔이 전환을 받지 않아 원래 소리로 되돌렸습니다.') }
    seen = 0; since = 0
    set({ bypassed: false, silent: false })
    toast(`CH ${josa(want.map((k) => BLOCKS[k]).join(', '), '이/가')} SuperRack을 거칩니다.`)
  } finally { set({ busy: false }) }
}
/** 비상: SuperRack을 빼고 원래 소리로. 잠금과 상관없이 바로 보낸다. */
export async function bypassRack(why = ''): Promise<void> {
  set({ bypassed: true, silent: false })
  const ok = await x32.emergency(ROUTE, 0)
  toast(ok ? `${why}원래 소리로 돌렸습니다. SuperRack을 고친 뒤 다시 연결하세요.` : '콘솔이 응답하지 않습니다. 콘솔 화면의 ROUTING에서 직접 입력 경로를 되돌려 주세요.')
}

// ---------- 멈춤 감시 ----------
// 살아 있는 마이크 입력에는 늘 잡음이 조금 있다. 카드로 받는 채널이 한꺼번에 완전한 무음이 되면 컴퓨터가 멈춘 것으로 의심한다.
let seen = 0
let since = 0
const DEAD = 3e-6 // 약 -110dBFS
export function watchRack(levels: ArrayLike<number>, now: number): boolean {
  if (!x32.num(ROUTE)) { seen = since = 0; return false }
  const ch = rackBlocks().flatMap((k) => Array.from({ length: 8 }, (_, i) => k * 8 + i))
  if (!ch.length) return false
  if (ch.some((k) => levels[k] > DEAD)) { seen = now; since = 0; return false }
  if (!seen) return false
  since ||= now
  return now - since > 600
}
let off: (() => void) | null = null
x32.subInfo(() => {
  const on = x32.info.status === 'on' && x32.info.bus == null
  if (on && !off) off = x32.onMeter(['/meters/1'], () => {
    const l = x32.meters['/meters/1']
    if (!l) return
    const dead = watchRack(l, Date.now())
    if (dead === state.silent) return
    set({ silent: dead })
    if (dead && state.auto) void bypassRack('SuperRack 소리가 끊겨 ')
  })
  else if (!on && off) { off(); off = null; set({ silent: false, bypassed: false }) }
})
export const cardLabel = (k: number) => `카드 ${two(k * 8 + 1)}~${two(k * 8 + 8)}`
