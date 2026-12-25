import { bandLevels, bands, correlation, dB, HowlFinder, Loudness, Spectrum, TruePeak, type Howl, type WindowName } from './dsp'
import { ResonanceFinder, type Reso } from './resonance'

export interface Settings { fftSize: number; win: WindowName; oct: number; avg: number }
export interface Frame {
  spec: Float32Array // dBFS
  rta: Float32Array
  peak: number[] // 최근 구간 샘플 피크 dBFS
  rms: number[] // 300ms RMS dBFS
  tp: number // 시작 후 최대 True Peak
  clips: number
  corr: number | null
  lufs: { m: number; s: number; i: number }
  howl: Howl[]
  reso: Reso[]
  resoAt: number // 공진 분석에 필요한 시간 중 얼마나 들었는지 0~1
  time: number
}

let fs = 48000
let ch = 1
let set: Settings = { fftSize: 8192, win: 'hann', oct: 3, avg: 0.5 }
let ring: Float32Array[] = []
let pos = 0
let total = 0
let spec: Spectrum
let bs = bands(3, fs)
let avgAmp: Float64Array | null = null
let avgPow: Float64Array | null = null
let tps: TruePeak[] = []
let loud: Loudness
let howl = new HowlFinder()
let fine = bands(12, fs)
let reso = new ResonanceFinder(fine.map((b) => b.fc))
let resoAcc: Float64Array | null = null
let resoN = 0
let tpMax = 0
let clips = 0
let peakHold: number[] = []
let lastFrame = 0
const RING = 65536

function configure() {
  spec = new Spectrum(set.fftSize, set.win)
  bs = bands(set.oct, fs)
  avgAmp = avgPow = null
  howl = new HowlFinder()
  // 낮은 대역은 FFT 간격이 1/12옥타브보다 넓어 구분되지 않으므로 뺀다
  fine = bands(12, fs)
  reso = new ResonanceFinder(fine.map((b) => b.fc), Math.max(60, (14 * fs) / set.fftSize))
  resoAcc = null
  resoN = 0
}
function reset() {
  ring = Array.from({ length: ch }, () => new Float32Array(RING))
  pos = total = tpMax = clips = lastFrame = 0
  tps = Array.from({ length: ch }, () => new TruePeak())
  loud = new Loudness(fs, ch)
  peakHold = new Array(ch).fill(0)
  configure()
}
const last = (c: number, n: number): Float32Array => {
  const out = new Float32Array(n)
  for (let i = 0, p = (pos - n + RING) % RING; i < n; i++, p = (p + 1) % RING) out[i] = ring[c][p]
  return out
}

function onAudio(bufs: Float32Array[]) {
  const len = bufs[0].length
  for (let c = 0; c < ch; c++) {
    let pk = 0
    for (let i = 0; i < len; i++) {
      const v = bufs[c][i]
      ring[c][(pos + i) % RING] = v
      const a = Math.abs(v)
      if (a > pk) pk = a
      if (a >= 0.999) clips++
    }
    peakHold[c] = Math.max(peakHold[c], pk)
    tpMax = Math.max(tpMax, tps[c].run(bufs[c]))
  }
  loud.push(bufs)
  pos = (pos + len) % RING
  total += len
  const t = total / fs
  if (t - lastFrame < 1 / 25) return
  const dt = t - lastFrame
  lastFrame = t

  // Stereo는 두 채널의 전력을 평균한다
  const m = set.fftSize / 2 + 1
  const amp2 = new Float64Array(m), pow = new Float64Array(m)
  for (let c = 0; c < ch; c++) {
    spec.run(last(c, set.fftSize))
    for (let k = 0; k < m; k++) (amp2[k] += spec.amp[k] ** 2 / ch), (pow[k] += spec.pow[k] / ch)
  }
  const found = howl.push(amp2.map(Math.sqrt), fs, set.fftSize, t)
  // 0.2초씩 모아 공진을 계산한다
  resoAcc ??= new Float64Array(m)
  for (let k = 0; k < m; k++) resoAcc[k] += pow[k]
  if (++resoN >= 5) { reso.push(bandLevels(resoAcc.map((x) => x / resoN), set.fftSize, fs, fine), resoN * dt); resoAcc = null; resoN = 0 }
  const a = set.avg > 0 && avgAmp ? Math.exp(-dt / set.avg) : 0
  if (!avgAmp || !avgPow) (avgAmp = amp2.slice()), (avgPow = pow.slice())
  else for (let k = 0; k < m; k++) (avgAmp[k] = a * avgAmp[k] + (1 - a) * amp2[k]), (avgPow[k] = a * avgPow[k] + (1 - a) * pow[k])

  const rmsN = Math.round(fs * 0.3)
  const tail = Array.from({ length: ch }, (_, c) => last(c, rmsN))
  const frame: Frame = {
    spec: Float32Array.from(avgAmp, dB),
    rta: Float32Array.from(bandLevels(avgPow, set.fftSize, fs, bs)),
    peak: peakHold.map((p) => dB(p * p)),
    rms: tail.map((x) => { let s = 0; for (const v of x) s += v * v; return dB(s / x.length) }),
    tp: dB(tpMax * tpMax), clips, corr: ch === 2 ? correlation(tail[0], tail[1]) : null,
    lufs: { m: loud.momentary, s: loud.short, i: loud.integrated }, howl: found, reso: reso.result(), resoAt: Math.min(1, reso.heard / reso.needs), time: t,
  }
  peakHold.fill(0)
  postMessage(frame, { transfer: [frame.spec.buffer, frame.rta.buffer] })
}

onmessage = (e: MessageEvent) => {
  const d = e.data
  if (d.type === 'start') {
    fs = d.fs; ch = d.channels; set = d.settings
    reset()
    ;(d.port as MessagePort).onmessage = (m) => onAudio(m.data)
  } else if (d.type === 'settings') { set = d.settings; configure() }
  else if (d.type === 'reset') reset()
}
