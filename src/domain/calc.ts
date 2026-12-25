/** 섭씨 온도에서 공기 중 음속(m/s) */
export const soundSpeed = (celsius: number): number => 331.3 * Math.sqrt(1 + celsius / 273.15)
export const distanceToMs = (m: number, celsius: number): number => (m / soundSpeed(celsius)) * 1000
export const msToDistance = (ms: number, celsius: number): number => (ms / 1000) * soundSpeed(celsius)

export const NOTES: [string, number][] = [
  ['2분음표', 2], ['점4분음표', 1.5], ['4분음표', 1], ['점8분음표', 0.75], ['4분 셋잇단', 2 / 3], ['8분음표', 0.5], ['8분 셋잇단', 1 / 3], ['16분음표', 0.25],
]
export const beatMs = (bpm: number): number => 60000 / bpm

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
/** 가장 가까운 음 이름 (A4 = 440Hz) */
export function noteName(hz: number): string {
  if (!(hz > 0)) return ''
  const n = Math.round(12 * Math.log2(hz / 440)) + 69
  return NAMES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1)
}
export const M_PER_FT = 0.3048
export const toUnit = (m: number, unit: 'm' | 'ft'): number => (unit === 'ft' ? m / M_PER_FT : m)
export const fromUnit = (v: number, unit: 'm' | 'ft'): number => (unit === 'ft' ? v * M_PER_FT : v)
export const fmt = (n: number, d = 1): string => (Number.isFinite(n) ? String(Math.round(n * 10 ** d) / 10 ** d) : '-')
export const hzLabel = (f: number): string => (f >= 1000 ? `${fmt(f / 1000, f >= 10000 ? 1 : 2)}kHz` : `${fmt(f, f < 100 ? 1 : 0)}Hz`)
