import type { CueKind, Song } from './types'

// 공연 진행 시간. 길이를 모르는 순서는 0으로 치지 않고 '모름'으로 센다.
export const CUE_KINDS: Record<CueKind, string> = { song: '곡', talk: '멘트', break: '휴식', change: '무대 전환' }
export const cueName = (s: Song): string => s.title || (s.kind === 'song' ? '제목 없음' : CUE_KINDS[s.kind])
const two = (n: number) => String(n).padStart(2, '0')
/** 270 → 4:30, 3900 → 1:05:00 */
export const lenText = (sec: number): string => { const s = Math.max(0, Math.round(sec)); return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}` }
/** '4:30' → 270, '4' → 240(분), '1:05:00' → 3900. 읽을 수 없으면 undefined, 비었으면 null */
export function parseLen(t: string): number | null | undefined {
  const x = t.trim().replace(/\s*분$/, '')
  if (!x) return null
  if (/^\d{1,3}$/.test(x)) return +x * 60
  const m = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/.exec(x)
  return m ? +(m[1] ?? 0) * 3600 + +m[2] * 60 + +m[3] : undefined
}
export const total = (l: Song[]) => ({ sec: l.reduce((a, s) => a + (s.sec ?? 0), 0), unknown: l.filter((s) => s.sec == null).length })
const minutes = (hm: string): number | null => (/^\d\d:\d\d$/.test(hm) ? +hm.slice(0, 2) * 60 + +hm.slice(3) : null)
/** 순서마다 시작 예정 시각. 앞에 길이를 모르는 순서가 있으면 그 뒤는 알 수 없다. */
export function starts(l: Song[], startAt: string): (string | null)[] {
  let at: number | null = minutes(startAt)
  return l.map((s) => {
    const r = at == null ? null : `${two(Math.floor(at / 60) % 24)}:${two(Math.floor(at) % 60)}`
    at = at == null || s.sec == null ? null : at + s.sec / 60
    return r
  })
}
/** 지금 순서가 spent초째일 때 끝까지 남은 시간. 예정보다 길어진 만큼은 뒤로 밀린다. */
export function left(l: Song[], at: number, spent: number) {
  const rest = total(l.slice(at + 1)), cur = l[at]?.sec
  return { sec: rest.sec + (cur == null ? 0 : Math.max(0, cur - spent)), unknown: rest.unknown + (cur == null ? 1 : 0) }
}
/** 끝나야 하는 시각까지 남는 분. 음수면 넘긴 것. 자정을 넘기는 공연도 맞게 센다. */
export function spare(end: Date, endAt: string): number | null {
  const lim = minutes(endAt)
  if (lim == null) return null
  const d = (((lim - (end.getHours() * 60 + end.getMinutes() + end.getSeconds() / 60)) % 1440) + 1440) % 1440
  return Math.floor(d > 720 ? d - 1440 : d)
}
