// 순수 계산 함수만 둔다. 화면·Web Audio와 분리돼 있어서 테스트 신호로 그대로 검증할 수 있다.

export type WindowName = 'hann' | 'blackman' | 'flattop' | 'rect'
export const WINDOWS: Record<WindowName, string> = { hann: 'Hann', blackman: 'Blackman-Harris', flattop: 'Flat top', rect: '사각' }

export function makeWindow(name: WindowName, n: number): Float64Array {
  const a = { hann: [0.5, 0.5], blackman: [0.35875, 0.48829, 0.14128, 0.01168], flattop: [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368], rect: [1] }[name]
  const w = new Float64Array(n)
  for (let i = 0; i < n; i++) for (let k = 0; k < a.length; k++) w[i] += (k % 2 ? -1 : 1) * a[k] * Math.cos((2 * Math.PI * k * i) / n)
  return w
}

export class FFT {
  private cos: Float64Array
  private sin: Float64Array
  private rev: Uint32Array
  constructor(readonly n: number) {
    if (n < 2 || n & (n - 1)) throw new Error('FFT 크기는 2의 거듭제곱이어야 합니다')
    this.cos = new Float64Array(n / 2)
    this.sin = new Float64Array(n / 2)
    for (let i = 0; i < n / 2; i++) (this.cos[i] = Math.cos((2 * Math.PI * i) / n)), (this.sin[i] = Math.sin((2 * Math.PI * i) / n))
    this.rev = new Uint32Array(n)
    const bits = Math.log2(n)
    for (let i = 0; i < n; i++) {
      let r = 0
      for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b)
      this.rev[i] = r
    }
  }
  run(re: Float64Array, im: Float64Array): void {
    const { n, rev, cos, sin } = this
    for (let i = 0; i < n; i++) {
      const j = rev[i]
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t
        t = im[i]; im[i] = im[j]; im[j] = t
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1
      const step = n / size
      for (let i = 0; i < n; i += size)
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half
          const tr = re[b] * cos[k] + im[b] * sin[k]
          const ti = im[b] * cos[k] - re[b] * sin[k]
          re[b] = re[a] - tr; im[b] = im[a] - ti
          re[a] += tr; im[a] += ti
        }
    }
  }
}

export const dB = (power: number): number => 10 * Math.log10(Math.max(power, 1e-20))

/** 한 블록의 스펙트럼. amp: 풀스케일 사인 = 1, pow: 전체 합이 평균 제곱(파스발)이 되는 전력 */
export class Spectrum {
  readonly fft: FFT
  readonly w: Float64Array
  private re: Float64Array
  private im: Float64Array
  readonly amp: Float64Array
  readonly pow: Float64Array
  private sum: number
  private sq: number
  constructor(readonly n: number, readonly win: WindowName) {
    this.fft = new FFT(n)
    this.w = makeWindow(win, n)
    this.re = new Float64Array(n)
    this.im = new Float64Array(n)
    this.amp = new Float64Array(n / 2 + 1)
    this.pow = new Float64Array(n / 2 + 1)
    this.sum = this.w.reduce((s, x) => s + x, 0)
    this.sq = this.w.reduce((s, x) => s + x * x, 0)
  }
  run(x: ArrayLike<number>): this {
    const { n, re, im, w } = this
    for (let i = 0; i < n; i++) (re[i] = x[i] * w[i]), (im[i] = 0)
    this.fft.run(re, im)
    for (let k = 0; k <= n / 2; k++) {
      const m2 = re[k] * re[k] + im[k] * im[k]
      const one = k === 0 || k === n / 2 ? 1 : 2
      this.amp[k] = (one * Math.sqrt(m2)) / this.sum
      this.pow[k] = (one * m2) / (n * this.sq)
    }
    return this
  }
}

export interface Band { fc: number; lo: number; hi: number }
/** 1/b 옥타브 밴드 (IEC 61260의 밑 10 방식) */
export function bands(b: number, fs: number): Band[] {
  const G = 10 ** 0.3
  const out: Band[] = []
  for (let k = -6 * b; k <= 5 * b; k++) {
    const fc = 1000 * G ** (b % 2 ? k / b : (2 * k + 1) / (2 * b))
    const lo = fc * G ** (-1 / (2 * b)), hi = fc * G ** (1 / (2 * b))
    if (fc >= 19 && fc <= 20500 && hi <= fs / 2) out.push({ fc, lo, hi })
  }
  return out
}
/** 밴드에 걸친 만큼 빈 전력을 나눠 더한다. 풀스케일 사인 = 0dB */
export function bandLevels(pow: Float64Array, n: number, fs: number, bs: Band[]): Float64Array {
  const df = fs / n
  const out = new Float64Array(bs.length)
  bs.forEach(({ lo, hi }, i) => {
    let s = 0
    const a = Math.max(0, Math.floor(lo / df - 0.5)), z = Math.min(n / 2, Math.ceil(hi / df + 0.5))
    for (let k = a; k <= z; k++) {
      const part = Math.min(hi, (k + 0.5) * df) - Math.max(lo, (k - 0.5) * df)
      if (part > 0) s += (pow[k] * part) / df
    }
    out[i] = dB(s / 0.5)
  })
  return out
}

/** 4배 오버샘플링으로 샘플 사이 피크를 추정한다. */
export class TruePeak {
  private static TAPS = 16
  private static PH: Float64Array[] | null = null
  private hist = new Float64Array(TruePeak.TAPS)
  private pos = 0
  constructor() {
    if (TruePeak.PH) return
    const T = TruePeak.TAPS
    TruePeak.PH = [0.25, 0.5, 0.75].map((frac) => {
      const h = new Float64Array(T)
      for (let i = 0; i < T; i++) {
        const t = i - (T / 2 - 1) - frac
        const x = Math.PI * t
        const w = 0.5 + 0.5 * Math.cos((2 * Math.PI * t) / (T + 1))
        h[i] = (Math.abs(t) < 1e-9 ? 1 : Math.sin(x) / x) * w
      }
      const s = h.reduce((a, b) => a + b, 0)
      return h.map((v) => v / s)
    })
  }
  run(x: ArrayLike<number>): number {
    const T = TruePeak.TAPS, ph = TruePeak.PH!
    let peak = 0
    for (let i = 0; i < x.length; i++) {
      this.hist[this.pos] = x[i]
      this.pos = (this.pos + 1) % T
      peak = Math.max(peak, Math.abs(x[i]))
      for (const h of ph) {
        let y = 0
        for (let k = 0; k < T; k++) y += h[k] * this.hist[(this.pos + k) % T]
        peak = Math.max(peak, Math.abs(y))
      }
    }
    return peak
  }
}

class Biquad {
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0
  constructor(private b0: number, private b1: number, private b2: number, private a1: number, private a2: number) {}
  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y
    return y
  }
}
/** ITU-R BS.1770 K 가중 필터 */
function kFilter(fs: number): [Biquad, Biquad] {
  let K = Math.tan((Math.PI * 1681.974450955533) / fs)
  let Q = 0.7071752369554196
  const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416
  let a0 = 1 + K / Q + K * K
  const shelf = new Biquad((Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0)
  K = Math.tan((Math.PI * 38.13547087602444) / fs)
  Q = 0.5003270373238773
  a0 = 1 + K / Q + K * K
  return [shelf, new Biquad(1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0)]
}

/** ITU-R BS.1770 라우드니스: M 400ms, S 3초, I Gate 적용 전체 */
export class Loudness {
  private f: [Biquad, Biquad][]
  private acc = 0
  private count = 0
  private readonly hop: number
  private hops: number[] = [] // 100ms 단위 평균 제곱(채널 합)
  private blocks: number[] = [] // 400ms 블록
  constructor(fs: number, readonly channels: number) {
    this.f = Array.from({ length: channels }, () => kFilter(fs))
    this.hop = Math.round(fs / 10)
  }
  push(ch: ArrayLike<number>[]): void {
    for (let i = 0; i < ch[0].length; i++) {
      for (let c = 0; c < this.channels; c++) {
        const y = this.f[c][1].run(this.f[c][0].run(ch[c][i]))
        this.acc += y * y
      }
      if (++this.count === this.hop) {
        this.hops.push(this.acc / this.hop)
        if (this.hops.length > 30) this.hops.shift()
        this.acc = this.count = 0
        if (this.hops.length >= 4) this.blocks.push(this.mean(4))
      }
    }
  }
  private mean(n: number): number {
    const l = this.hops.slice(-n)
    return l.reduce((a, b) => a + b, 0) / l.length
  }
  private static L = (p: number) => (p > 0 ? -0.691 + 10 * Math.log10(p) : -Infinity)
  get momentary(): number { return this.hops.length >= 4 ? Loudness.L(this.mean(4)) : -Infinity }
  get short(): number { return this.hops.length >= 30 ? Loudness.L(this.mean(30)) : -Infinity }
  get integrated(): number {
    const avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length
    const abs = this.blocks.filter((p) => Loudness.L(p) > -70)
    if (!abs.length) return -Infinity
    const gate = Loudness.L(avg(abs)) - 10
    const rel = abs.filter((p) => Loudness.L(p) > gate)
    return rel.length ? Loudness.L(avg(rel)) : -Infinity
  }
}

export function correlation(l: ArrayLike<number>, r: ArrayLike<number>): number | null {
  let a = 0, b = 0, c = 0
  for (let i = 0; i < l.length; i++) (a += l[i] * r[i]), (b += l[i] * l[i]), (c += r[i] * r[i])
  return b < 1e-9 || c < 1e-9 ? null : a / Math.sqrt(b * c)
}

export interface Howl { hz: number; level: number; over: number; secs: number }
/** 좁게 솟은 채 계속 남아 있는 봉우리를 찾는다. 길게 끄는 음도 잡히므로 '후보'일 뿐이다. */
export class HowlFinder {
  private tracks: { hz: number; level: number; over: number; since: number; seen: number }[] = []
  private smooth: Float64Array | null = null
  constructor(private minDb = -55, private overDb = 15) {}
  push(amp: Float64Array, fs: number, n: number, t: number): Howl[] {
    const df = fs / n
    const m = amp.length
    if (!this.smooth || this.smooth.length !== m) this.smooth = new Float64Array(m + 1)
    // 누적합으로 1/3 옥타브 주변 평균 전력을 빠르게 구한다
    const cum = new Float64Array(m + 1)
    for (let k = 0; k < m; k++) cum[k + 1] = cum[k] + amp[k] * amp[k]
    const found: { hz: number; level: number; over: number }[] = []
    for (let k = Math.max(2, Math.ceil(80 / df)); k < Math.min(m - 2, 12000 / df); k++) {
      if (amp[k] < amp[k - 1] || amp[k] <= amp[k + 1]) continue
      const level = 20 * Math.log10(Math.max(amp[k], 1e-10))
      if (level < this.minDb) continue
      const side = Math.max(8, Math.round(k * 0.12))
      const skip = 4 // 창 함수 때문에 퍼진 부분은 뺀다
      const a = Math.max(1, k - side), z = Math.min(m, k + side + 1)
      const lo = cum[Math.max(a, k - skip)] - cum[a], hi = cum[z] - cum[Math.min(z, k + skip + 1)]
      const bg = (lo + hi) / Math.max(1, z - a - 2 * skip - 1)
      const over = level - dB(bg)
      if (over < this.overDb) continue
      const [A, B, C] = [k - 1, k, k + 1].map((i) => Math.log(Math.max(amp[i], 1e-12)))
      const den = A - 2 * B + C
      found.push({ hz: (k + (den ? (0.5 * (A - C)) / den : 0)) * df, level, over })
    }
    found.sort((a, b) => b.level - a.level)
    for (const f of found.slice(0, 12)) {
      const tr = this.tracks.find((x) => Math.abs(x.hz - f.hz) < Math.max(df, f.hz * 0.012))
      if (tr) Object.assign(tr, { level: f.level, over: f.over, seen: t, hz: tr.hz * 0.7 + f.hz * 0.3 })
      else this.tracks.push({ ...f, since: t, seen: t })
    }
    this.tracks = this.tracks.filter((x) => t - x.seen < 0.35)
    return this.tracks.filter((x) => x.seen - x.since >= 0.8).sort((a, b) => b.level - a.level).slice(0, 5)
      .map((x) => ({ hz: x.hz, level: x.level, over: x.over, secs: x.seen - x.since }))
  }
}
