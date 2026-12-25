// X32가 쓰는 OSC 메시지(문자열·정수·실수·블롭)만 다룬다. 모든 값은 4바이트 경계, 빅엔디언.
export type Arg = { t: 's'; v: string } | { t: 'i' | 'f'; v: number } | { t: 'b'; v: Uint8Array }
export interface Msg { addr: string; args: Arg[] }

const enc = new TextEncoder()
const dec = new TextDecoder()
const padded = (n: number) => (n + 4) & ~3
const block = (n: number) => (n + 3) & ~3

export function encode(addr: string, ...args: Arg[]): Uint8Array {
  const a = enc.encode(addr)
  const tags = args.length ? enc.encode(',' + args.map((x) => x.t).join('')) : null
  const strs = args.map((x) => (x.t === 's' ? enc.encode(x.v) : null))
  let size = padded(a.length) + (tags ? padded(tags.length) : 0)
  args.forEach((x, i) => { size += x.t === 's' ? padded(strs[i]!.length) : x.t === 'b' ? 4 + block(x.v.length) : 4 })
  const out = new Uint8Array(size)
  const view = new DataView(out.buffer)
  let p = 0
  out.set(a, p); p += padded(a.length)
  if (tags) { out.set(tags, p); p += padded(tags.length) }
  args.forEach((x, i) => {
    if (x.t === 's') { out.set(strs[i]!, p); p += padded(strs[i]!.length) }
    else if (x.t === 'i') { view.setInt32(p, x.v); p += 4 }
    else if (x.t === 'f') { view.setFloat32(p, x.v); p += 4 }
    else if (x.t === 'b') { view.setInt32(p, x.v.length); out.set(x.v, p + 4); p += 4 + block(x.v.length) }
  })
  return out
}

/** 형식이 깨진 패킷은 null. 네트워크에서 온 값이므로 길이를 모두 확인한다. */
export function decode(buf: Uint8Array): Msg | null {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let p = 0
  const str = (): string | null => {
    const end = buf.indexOf(0, p)
    if (end < 0) return null
    const s = dec.decode(buf.subarray(p, end))
    p += padded(end - p)
    return s
  }
  const addr = str()
  if (!addr || addr[0] !== '/') return null
  if (p >= buf.length) return { addr, args: [] }
  const tags = str()
  if (tags == null || tags[0] !== ',') return null
  const args: Arg[] = []
  for (const t of tags.slice(1)) {
    if (t === 's') { const v = str(); if (v == null) return null; args.push({ t, v }) }
    else if (t === 'i' || t === 'f') { if (p + 4 > buf.length) return null; args.push({ t, v: t === 'i' ? view.getInt32(p) : view.getFloat32(p) }); p += 4 }
    else if (t === 'b') {
      if (p + 4 > buf.length) return null
      const n = view.getInt32(p)
      if (n < 0 || p + 4 + n > buf.length) return null
      args.push({ t, v: buf.slice(p + 4, p + 4 + n) }); p += 4 + block(n)
    } else return null
  }
  return { addr, args }
}

/** 미터 블롭: 리틀엔디언 개수 + 리틀엔디언 실수들(0~1 이상 선형). RTA(/meters/15)는 16비트 정수 두 개씩이고 256으로 나누면 dB */
export function meterFloats(b: Uint8Array): Float32Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b.length < 4) return new Float32Array(0)
  const n = Math.min(Math.max(0, v.getInt32(0, true)), (b.length - 4) >> 2)
  return Float32Array.from({ length: n }, (_, i) => v.getFloat32(4 + i * 4, true))
}
export function rtaDb(b: Uint8Array): Float32Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b.length < 4) return new Float32Array(0)
  const n = Math.min(Math.max(0, v.getInt32(0, true) * 2), (b.length - 4) >> 1)
  return Float32Array.from({ length: n }, (_, i) => v.getInt16(4 + i * 2, true) / 256)
}
export const s = (v: string): Arg => ({ t: 's', v })
export const i = (v: number): Arg => ({ t: 'i', v })
export const f = (v: number): Arg => ({ t: 'f', v })
