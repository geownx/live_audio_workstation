import { createSocket, type Socket } from 'node:dgram'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { isLocalIp, permits, startBridge } from '../bridge/server.mjs'
import { X32 } from '../src/x32/client'
import { decode, encode, f, i, meterFloats, rtaDb, s } from '../src/x32/osc'
import { A, bandDb, CHS, dbFader, dec, enc, everything, faderDb, inputJacks, MAIN, R, RtaHowl, STRIPS } from '../src/x32/params'
import { SimConsole } from '../src/x32/sim'

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex')
describe('OSC', () => {
  it('바이트 배열이 규격과 같다', () => {
    // /ch/01/mix/fader ,f 0.75
    expect(hex(encode('/ch/01/mix/fader', f(0.75)))).toBe('2f63682f30312f6d69782f666164657200000000' + '2c660000' + '3f400000')
    expect(hex(encode('/xinfo'))).toBe('2f78696e666f0000')
    expect(hex(encode('/meters', s('/meters/1'), i(1)))).toBe('2f6d657465727300' + '2c736900' + '2f6d65746572732f31000000' + '00000001')
  })
  it('한글 이름·블롭도 왕복한다', () => {
    expect(decode(encode('/ch/01/config/name', s('인도자')))).toEqual({ addr: '/ch/01/config/name', args: [{ t: 's', v: '인도자' }] })
    const b = new Uint8Array([1, 2, 3, 4, 5])
    expect(decode(encode('/m', { t: 'b', v: b }))!.args[0]).toEqual({ t: 'b', v: b })
  })
  it('깨진 패킷은 버린다', () => {
    for (const h of ['', '00', '2f61', '2f610000' + '2c660000' + '3f40', '2f610000' + '2c620000' + '7fffffff', '2f610000' + '2c7a0000']) expect(decode(new Uint8Array(Buffer.from(h, 'hex')))).toBeNull()
  })
  it('미터는 리틀엔디언으로 읽는다', () => {
    expect([...meterFloats(new Uint8Array(Buffer.from('02000000' + '0000003f' + '0000803f', 'hex')))]).toEqual([0.5, 1])
    expect([...rtaDb(new Uint8Array(Buffer.from('01000000' + '00c0' + '00f6', 'hex')))]).toEqual([-64, -10])
  })
})
describe('값 변환', () => {
  it('Fader 눈금', () => {
    for (const [x, d] of [[1, 10], [0.75, 0], [0.5, -10], [0.25, -30], [0.0625, -60]]) expect(faderDb(x)).toBeCloseTo(d, 5)
    expect(faderDb(0)).toBe(-Infinity)
    for (const d of [10, 3, 0, -7.5, -10, -25, -30, -45, -60, -75]) expect(faderDb(dbFader(d))).toBeCloseTo(d, 5)
  })
  it('범위 양 끝과 왕복', () => {
    for (const r of Object.values(R)) { expect(dec(r, 0)).toBeCloseTo(r.min); expect(dec(r, 1)).toBeCloseTo(r.max); expect(Math.abs(enc(r, dec(r, 0.5)) - 0.5)).toBeLessThanOrEqual(0.5 / r.steps + 1e-9) }
    expect(dec(R.gain, enc(R.gain, 30))).toBeCloseTo(30)
    expect(dec(R.freq, 0.5)).toBeCloseTo(632.5, 0)
  })
  it('EQ 곡선', () => {
    expect(bandDb({ type: 2, f: 1000, g: 6, q: 2 }, 1000)).toBeCloseTo(6, 1)
    expect(bandDb({ type: 0, f: 100, g: 0, q: 1 }, 100)).toBeCloseTo(-3, 1)
    expect(bandDb({ type: 1, f: 200, g: 6, q: 1 }, 20)).toBeCloseTo(6, 0)
    expect(bandDb({ type: 4, f: 5000, g: -6, q: 1 }, 20000)).toBeCloseTo(-6, 0)
  })
  it('입력 Routing 해석', () => {
    const j = inputJacks([0, 4, 10, 20], [33, 81, 5, 0, 129])
    expect(j[0]).toEqual({ bank: 'local', port: 1 }); expect(j[8]).toEqual({ bank: 'A', port: 1 }); expect(j[23]).toEqual({ bank: 'B', port: 8 })
    expect(j[24]).toEqual({ bank: 'A', port: 1 }); expect(j[25]).toEqual({ bank: 'B', port: 1 }); expect(j[26]).toEqual({ bank: 'local', port: 5 }); expect(j[27]).toBeNull(); expect(j[28]).toBeNull()
  })
  it('한 대역만 튀면 Feedback 후보로 고른다', () => {
    const h = new RtaHowl(), l = Array.from({ length: 100 }, (_, k) => -60 + 3 * Math.sin(k)); l[60] = -20
    expect(h.push(l, 0)).toEqual([]); const r = h.push(l, 1); expect(r).toHaveLength(1); expect(r[0].hz).toBeCloseTo(20 * 1000 ** (60 / 99))
    expect(new RtaHowl().push(l.map(() => -20), 2)).toEqual([])
  })
  it('쓰기 주소는 모두 브리지 허용 목록에 있다', () => {
    for (const a of everything([0, 33, 127])) { expect(permits(null, a, 'f'), a).toBe(true); expect(permits(null, a, ''), a).toBe(true) }
  })
})
describe('브리지 권한', () => {
  it('위험한 명령을 막는다', () => {
    for (const a of ['/shutdown', '/-action/initall', '/-prefs/name', '/save', '/load', '/delete', '/xremote', '/config/routing/OUT/1-4', '/-stat/lock', '/node']) expect(permits(null, a, 'i'), a).toBe(false)
  })
  it('연주자는 자기 Bus Send만', () => {
    expect(permits([5], '/ch/01/mix/05/level', 'f')).toBe(true)
    for (const a of ['/ch/01/mix/06/level', '/ch/01/mix/fader', '/bus/05/mix/fader', '/headamp/000/gain', '/ch/01/mix/05/type']) expect(permits([5], a, 'f'), a).toBe(false)
  })
  it('인터넷 주소로는 보내지 않는다', () => {
    for (const x of ['192.168.0.5', '10.1.2.3', '169.254.3.4', '172.20.0.1']) expect(isLocalIp(x)).toBe(true)
    for (const x of ['8.8.8.8', '172.32.0.1', '192.168.0.300', 'evil.com', '255.255.255.255', '']) expect(isLocalIp(x)).toBe(false)
  })
})

// ---------- 앱 ↔ 브리지 ↔ UDP ↔ 가상 콘솔 ----------
const wait = async (ok: () => boolean, ms = 4000) => { const t = Date.now(); while (!ok()) { if (Date.now() - t > ms) throw new Error('시간 초과'); await new Promise((r) => setTimeout(r, 10)) } }
describe('네트워크 연결', () => {
  const con = new SimConsole('본당 X32')
  let udp: Socket, port = 0, bridge: Awaited<ReturnType<typeof startBridge>>, peers: { address: string; port: number }[] = []
  let deaf = false, drop = 0
  const timers: ReturnType<typeof setInterval>[] = []
  const listen = async () => {
    udp = createSocket('udp4')
    udp.on('message', (m, from) => {
      if (deaf || (drop && Math.random() < drop)) return
      const who = peers.find((p) => p.port === from.port) ?? (peers.push(from), from)
      const r = con.handle(m)
      r.replies.forEach((x) => { if (!drop || Math.random() > drop) udp.send(x, from.port, from.address) })
      // 콘솔처럼 다른 접속자에게만 바뀐 값을 알린다
      if (r.changed) for (const p of peers) if (p !== who) udp.send(con.packet(r.changed)!, p.port, p.address)
    })
    await new Promise<void>((ok) => udp.bind(port, '127.0.0.1', ok))
    port = udp.address().port
  }
  const open = async (code = '', origin = bridge.url, headers = {}) => {
    const w = new WebSocket(`${bridge.url.replace('http', 'ws')}/ws${code ? `?code=${code}` : ''}`, { origin, headers })
    const x = new X32()
    let closed = 0
    w.on('message', (d: Buffer, bin) => { if (bin) x.onPacket(new Uint8Array(d)); else x.onCtl(JSON.parse(d.toString())) })
    w.on('error', () => { closed ||= -1 }); w.on('close', (c) => { closed ||= c })
    x.attach({ send: (b) => { if (w.readyState === 1) w.send(b) }, ctl: (o) => w.readyState === 1 && w.send(JSON.stringify(o)), close: () => w.close() })
    await wait(() => x.info.bridge === 'open' || !!closed)
    return { x, w, closed: () => closed }
  }
  beforeAll(async () => {
    await listen()
    bridge = await startBridge({ root: 'src', port: 0, x32Port: port, testRemote: (r) => r.headers['x-remote'] === '1' })
    timers.push(setInterval(() => { if (!deaf) con.tick(0.05).forEach((p) => peers.forEach((q) => udp.send(p, q.port, q.address))) }, 50))
  })
  afterAll(async () => { timers.forEach(clearInterval); await bridge.close(); udp.close() })
  let a: Awaited<ReturnType<typeof open>>

  it('연결하면 전체 값을 읽고 잠긴 채로 시작한다', async () => {
    a = await open()
    a.x.ctl({ t: 'connect', ip: '127.0.0.1' })
    await wait(() => a.x.info.status === 'on' && a.x.vals.has(A.gain(31)) && !a.x.info.load)
    expect(a.x.info.console?.name).toBe('본당 X32')
    expect(a.x.str(A.name(CHS[11]))).toBe('Lead Vox')
    expect(a.x.info.silent).toBe(0)
    expect(a.x.set('시험', [[A.fader(CHS[0]), 0.1]])).toBe(false)
    expect(con.num(A.fader(CHS[0]))).not.toBeCloseTo(0.1)
  })
  it('바꾸면 콘솔에 들어가고, 한 번에 되돌린다', async () => {
    a.x.patch({ locked: false })
    const addr = A.fader(CHS[0]), before = con.num(addr)
    for (let k = 1; k <= 20; k++) { a.x.set('Kick Fader', [[addr, before + k * 0.01]], 'drag'); await new Promise((r) => setTimeout(r, 5)) }
    await wait(() => Math.abs(con.num(addr) - before - 0.2) < 0.001)
    const r = await a.x.undo()
    expect(r).toMatchObject({ label: 'Kick Fader', n: 1, skipped: 0 })
    expect(con.num(addr)).toBeCloseTo(before, 3)
  })
  it('P16 출력도 PC 앱을 거쳐 읽고 쓴다. 연주자 번호와 없는 칸은 막힌다', async () => {
    const src = A.p16(3, 'src'), pos = A.p16(3, 'pos')
    expect(await a.x.need([src, pos])).toEqual([])
    expect(a.x.num(src)).toBe(28)
    expect(await a.x.send('P16', [[src, 4], [pos, 7]])).toEqual({ sent: 2, failed: [] })
    expect([con.num(src), con.num(pos)]).toEqual([4, 7])
    for (const x of ['/outputs/p16/17/src', '/outputs/p16/00/src', '/outputs/main/01/src', '/outputs/p16/01/iQ/speaker']) expect(permits(null, x, 'i'), x).toBe(false)
    expect(permits([3], src, 'i')).toBe(false)
  })
  it('다른 화면에도 바로 보인다', async () => {
    const b = await open()
    await wait(() => b.x.info.status === 'on' && b.x.vals.has(A.gain(31)))
    a.x.set('Mute', [[A.on(CHS[1]), 0]])
    await wait(() => b.x.num(A.on(CHS[1]), 1) === 0)
    b.x.attach(null)
  })
  it('콘솔에서 직접 바꾼 값도 들어온다', async () => {
    con.vals.set(A.fader(MAIN), 0.33)
    peers.forEach((p) => udp.send(con.packet(A.fader(MAIN))!, p.port, p.address))
    await wait(() => Math.abs(a.x.num(A.fader(MAIN)) - 0.33) < 1e-6)
  })
  it('그 사이 남이 바꾼 값은 되돌리지 않는다', async () => {
    const addr = A.fader(CHS[2])
    a.x.set('HiHat', [[addr, 0.4]]); await new Promise((r) => setTimeout(r, 700))
    con.vals.set(addr, 0.6); peers.forEach((p) => udp.send(con.packet(addr)!, p.port, p.address))
    await wait(() => Math.abs(a.x.num(addr) - 0.6) < 1e-6)
    expect(await a.x.undo()).toMatchObject({ n: 0, skipped: 1 }); expect(con.num(addr)).toBeCloseTo(0.6)
  })
  it('패킷이 20% 사라져도 모두 읽고, 못 넣은 값은 알려준다', async () => {
    drop = 0.2
    const list = CHS.map((c, k): [string, string] => [A.name(c), `T${k}`])
    const r = await a.x.send('이름', list)
    expect(r.sent + r.failed.length).toBe(32)
    const okHere = CHS.filter((c, k) => con.vals.get(A.name(c)) === `T${k}`).length
    expect(okHere).toBeGreaterThanOrEqual(r.sent)
    drop = 0
    expect(await a.x.load(STRIPS.map(A.fader))).toEqual([])
  })
  it('모르는 주소는 기다리다 포기한다', async () => { expect(await a.x.load(['/ch/01/none'])).toEqual(['/ch/01/none']) })
  it('미터가 흐른다', async () => {
    const off = a.x.onMeter(['/meters/1', '/meters/15'], () => {})
    await wait(() => a.x.meters['/meters/1']?.length === 96 && a.x.meters['/meters/15']?.length === 100)
    off()
  })
  it('끊기면 알리고, 돌아오면 다시 읽는다', async () => {
    deaf = true
    await wait(() => a.x.info.status === 'lost', 9000)
    expect(a.x.canWrite).toBe(false)
    con.vals.set(A.name(CHS[0]), 'NEW'); deaf = false
    await wait(() => a.x.info.status === 'on' && a.x.str(A.name(CHS[0])) === 'NEW')
  }, 20000)
  it('다른 사이트에서는 접속할 수 없다', async () => {
    expect((await open('', 'https://evil.example')).closed()).toBeTruthy()
    const r = await fetch(`${bridge.url}/bridge.json`, { headers: { 'x-remote': '1' } }); expect(r.status).toBe(403)
    expect((await fetch(`${bridge.url}/..%2fpackage.json`)).status).toBe(404)
  })
  it('휴대폰은 번호가 있어야 하고, 연주자 번호는 자기 Bus만 된다', async () => {
    const far = { 'x-remote': '1' }
    a.x.ctl({ t: 'lan', on: true }); await wait(() => !!a.x.info.lan?.on)
    a.x.ctl({ t: 'guest', bus: 3, on: true }); await wait(() => !!a.x.info.lan?.guests[3])
    const { pin, guests } = a.x.info.lan!
    expect((await open('000', bridge.url, far)).closed()).toBe(4001)
    const op = await open(pin, bridge.url, far); expect(op.x.info.bus).toBeNull(); expect(op.x.info.lan).toBeNull()
    const g = await open(guests[3], bridge.url, far); expect(g.x.info.bus).toBe(3)
    await wait(() => g.x.info.status === 'on' && g.x.vals.has(A.gain(31))); await g.x.need([A.send(CHS[0], 3, 'level')])
    const main = con.num(A.fader(MAIN))
    g.w.send(encode(A.fader(MAIN), f(0.99)))
    expect(g.x.set('내 Monitor', [[A.send(CHS[0], 3, 'level'), 0.7]])).toBe(true)
    await wait(() => Math.abs(con.num(A.send(CHS[0], 3, 'level')) - 0.7) < 0.001)
    expect(con.num(A.fader(MAIN))).toBe(main)
    for (let k = 0; k < 4; k++) await open('111', bridge.url, far)
    expect((await open(pin, bridge.url, far)).closed()).toBe(4002)
    a.x.ctl({ t: 'lan', on: false }); await wait(() => !!op.closed() && !!g.closed())
  })
})
it('참고: 브리지 소스에 외부 주소가 없다', () => { expect(readFileSync('bridge/server.mjs', 'utf8')).not.toMatch(/https:\/\//) })
