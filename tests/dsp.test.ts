import { describe, expect, it } from 'vitest'
import { bandLevels, bands, correlation, dB, HowlFinder, Loudness, makeWindow, Spectrum, TruePeak, type WindowName } from '../src/audio/dsp'

const fs = 48000
const sine = (hz: number, amp: number, n: number, ph = 0, rate = fs) => Float64Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate + ph))
let seed = 1
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
const noise = (amp: number, n: number) => Float64Array.from({ length: n }, () => amp * rnd())
const top = (a: Float64Array) => a.indexOf(Math.max(...a))

describe('FFT', () => {
  const wins: WindowName[] = ['hann', 'blackman', 'flattop', 'rect']
  it.each(wins)('%s: 빈 중앙 사인파의 주파수와 Level이 맞는다', (w) => {
    for (const n of [2048, 8192, 32768]) {
      const k = Math.round((1000 * n) / fs)
      const s = new Spectrum(n, w).run(sine((k * fs) / n, 0.5, n))
      expect(top(s.amp)).toBe(k)
      expect(20 * Math.log10(s.amp[k])).toBeCloseTo(-6.02, 1)
    }
  })
  it('빈 사이에 걸린 사인파의 Level 오차가 창 함수 이론값 안이다', () => {
    const n = 8192
    const f = (170.5 * fs) / n
    const err = (w: WindowName) => 20 * Math.log10(Math.max(...new Spectrum(n, w).run(sine(f, 1, n)).amp))
    expect(err('hann')).toBeCloseTo(-1.42, 1)
    expect(Math.abs(err('flattop'))).toBeLessThan(0.05)
  })
  it('전력 합이 시간축 평균 제곱과 같다', () => {
    const n = 16384
    const x = noise(0.3, n)
    const s = new Spectrum(n, 'rect').run(x)
    expect(s.pow.reduce((a, b) => a + b, 0)).toBeCloseTo(x.reduce((a, b) => a + b * b, 0) / n, 8)
  })
  it('창 함수 길이가 맞고 Hann의 합은 n/2', () => {
    expect(makeWindow('hann', 1024).reduce((a, b) => a + b, 0)).toBeCloseTo(512, 6)
  })
})

describe('RTA', () => {
  it.each([1, 3, 6, 12])('1/%i 옥타브: 1kHz 사인이 맞는 밴드에 0dB로 나온다', (b) => {
    const bs = bands(b, fs)
    const s = new Spectrum(16384, 'hann').run(sine(1010, 1, 16384))
    const l = bandLevels(s.pow, 16384, fs, bs)
    const i = top(l)
    expect(bs[i].lo).toBeLessThan(1010)
    expect(bs[i].hi).toBeGreaterThan(1010)
    if (b <= 6) expect(l[i]).toBeCloseTo(0, 1)
  })
  it('1/3 옥타브 중심 주파수가 표준값과 맞는다', () => {
    const f = bands(3, fs).map((x) => Math.round(x.fc))
    expect(f).toContain(1000)
    expect(f).toContain(501)
    expect(f[0]).toBe(20)
    expect(f.at(-1)).toBe(19953)
  })
  it('백색잡음은 옥타브당 3dB씩 올라간다', () => {
    const bs = bands(1, fs)
    const acc = new Float64Array(bs.length)
    const s = new Spectrum(8192, 'hann')
    for (let i = 0; i < 40; i++) bandLevels(s.run(noise(0.5, 8192)).pow, 8192, fs, bs).forEach((v, k) => (acc[k] += 10 ** (v / 10) / 40))
    const at = (hz: number) => dB(acc[bs.findIndex((x) => Math.round(x.fc) === hz)])
    expect(at(7943) - at(1000)).toBeCloseTo(9, 0)
  })
})

describe('Level', () => {
  it('True Peak가 샘플 사이 피크를 찾는다', () => {
    const x = sine(fs / 4, 1, 4800, Math.PI / 4) // 샘플값은 0.707까지만 나온다
    expect(Math.max(...x)).toBeCloseTo(0.707, 2)
    const tp = 20 * Math.log10(new TruePeak().run(x.subarray(0)))
    expect(Math.abs(tp)).toBeLessThan(0.4)
  })
  it.each([44100, 48000])('LUFS: %iHz에서 997Hz 풀스케일 사인 한 채널이 -3.01', (rate) => {
    const x = sine(997, 1, rate * 4, 0, rate)
    const one = new Loudness(rate, 1)
    one.push([x])
    expect(one.integrated).toBeCloseTo(-3.01, 1)
    expect(one.short).toBeCloseTo(-3.01, 1)
    const two = new Loudness(rate, 2)
    two.push([x, x])
    expect(two.momentary).toBeCloseTo(0, 1)
  })
  it('LUFS Gate: 뒤에 무음이 길어도 값이 거의 그대로다', () => {
    const l = new Loudness(fs, 1)
    l.push([sine(997, 0.1, fs * 5)])
    const before = l.integrated
    l.push([new Float64Array(fs * 20)])
    expect(l.integrated).toBeGreaterThan(before - 0.5)
  })
  it('상관도: 같으면 1, 뒤집으면 -1, 무음이면 없음', () => {
    const x = noise(0.5, 4096)
    expect(correlation(x, x)).toBeCloseTo(1)
    expect(correlation(x, x.map((v) => -v))).toBeCloseTo(-1)
    expect(Math.abs(correlation(x, noise(0.5, 4096))!)).toBeLessThan(0.1)
    expect(correlation(x, new Float64Array(4096))).toBeNull()
  })
})

describe('Feedback 후보', () => {
  const run = (make: (i: number) => Float64Array, secs: number) => {
    const n = 8192, hop = 0.05
    const h = new HowlFinder()
    const s = new Spectrum(n, 'hann')
    let r = [] as ReturnType<HowlFinder['push']>
    for (let t = 0; t < secs; t += hop) r = h.push(s.run(make(Math.round(t * fs))).amp, fs, n, t)
    return r
  }
  it('잡음 속 2.5kHz 지속음을 찾는다', () => {
    const r = run((o) => { const a = noise(0.05, 8192); return a.map((v, i) => v + 0.2 * Math.sin((2 * Math.PI * 2500 * (o + i)) / fs)) }, 2)
    expect(r).toHaveLength(1)
    expect(Math.abs(r[0].hz - 2500)).toBeLessThan(5)
    expect(r[0].secs).toBeGreaterThan(1)
  })
  it('잡음만 있거나 짧은 음이면 나오지 않는다', () => {
    expect(run(() => noise(0.2, 8192), 2)).toHaveLength(0)
    expect(run((o) => (o < fs * 0.4 ? sine(1000, 0.3, 8192) : noise(0.01, 8192)), 1.5)).toHaveLength(0)
  })
})
