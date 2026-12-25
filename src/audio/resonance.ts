// 공진: 연주가 바뀌어도 늘 같은 자리가 주변보다 솟아 있는 대역. Feedback은 '지금 울리는 것', 공진은 '계속 튀어나오는 것'이다.
export interface Reso { hz: number; over: number; q: number; share: number; cut: number }

/** 로그 간격 스펙트럼(dB)을 계속 넣으면 시간 평균에서 튀는 대역을 찾는다. 입력은 1/10~1/12옥타브 간격을 가정한다. */
export class ResonanceFinder {
  private ex: Float64Array
  private hit: Float64Array
  private loud = -200
  /** 소리가 나는 동안 들은 시간(초) */
  heard = 0
  constructor(private hz: ArrayLike<number>, private minHz = 60, private maxHz = 12000, readonly needs = 6) {
    this.ex = new Float64Array(hz.length)
    this.hit = new Float64Array(hz.length)
  }
  reset() { this.ex.fill(0); this.hit.fill(0); this.heard = 0; this.loud = -200 }
  push(db: ArrayLike<number>, dt: number): void {
    const n = Math.min(db.length, this.hz.length)
    let top = -200
    for (let k = 0; k < n; k++) if (db[k] > top) top = db[k]
    this.loud = Math.max(top, this.loud - dt * 1.5)
    if (top < -75 || top < this.loud - 30) return // 쉬는 구간은 세지 않는다
    this.heard += dt
    const a = Math.max(1 - Math.exp(-dt / 12), dt / this.heard) // 처음에는 단순 평균, 그 뒤 12초 기억
    const near: number[] = []
    for (let k = 0; k < n; k++) {
      near.length = 0
      const f = this.hz[k]
      for (let j = k - 1; j >= 0 && this.hz[j] > f / 2; j--) if (this.hz[j] < f / 1.13) near.push(Math.max(db[j], top - 60))
      const low = near.length
      for (let j = k + 1; j < n && this.hz[j] < f * 2; j++) if (this.hz[j] > f * 1.13) near.push(Math.max(db[j], top - 60))
      // 한쪽 이웃만 있으면 기울기 때문에 잘못 잡히므로 양쪽 중앙값의 평균을 쓴다
      const x = low && low < near.length ? Math.max(db[k], top - 60) - (median(near.slice(0, low)) + median(near.slice(low))) / 2 : 0
      this.ex[k] += (x - this.ex[k]) * a
      this.hit[k] += ((x >= 3 ? 1 : 0) - this.hit[k]) * a
    }
  }
  result(): Reso[] {
    if (this.heard < this.needs) return []
    const { ex, hit, hz } = this
    const out: Reso[] = []
    for (let k = 1; k < ex.length - 1; k++) {
      if (hz[k] < this.minHz || hz[k] > this.maxHz || ex[k] < 4 || hit[k] < 0.6 || ex[k] < ex[k - 1] || ex[k] <= ex[k + 1]) continue
      const edge = (d: 1 | -1) => { let j = k; while (j + d >= 0 && j + d < ex.length && ex[j + d] > ex[k] - 3) j += d; const m = j + d; if (m < 0 || m >= ex.length) return hz[j]; const t = (ex[j] - (ex[k] - 3)) / Math.max(1e-6, ex[j] - ex[m]); return hz[j] * (hz[m] / hz[j]) ** t }
      const [A, B, C] = [ex[k - 1], ex[k], ex[k + 1]]
      const den = A - 2 * B + C
      const p = den ? (0.5 * (A - C)) / den : 0
      const f = hz[k] * (hz[k + 1] / hz[k]) ** p
      out.push({ hz: f, over: B, q: Math.min(10, Math.max(1, f / Math.max(1, edge(1) - edge(-1)))), share: hit[k], cut: -Math.min(6, Math.max(2, Math.round(B * 0.6))) })
    }
    return out.sort((a, b) => b.over * b.share - a.over * a.share).slice(0, 6)
  }
}
const median = (l: number[]) => { l.sort((a, b) => a - b); return l.length % 2 ? l[l.length >> 1] : (l[l.length / 2 - 1] + l[l.length / 2]) / 2 }
