import { X32 } from '../src/x32/client'
import { SimConsole } from '../src/x32/sim'
/** 네트워크 없이 가상 콘솔에 붙인다 */
export async function startDemoFor(x: X32): Promise<SimConsole> {
  const con = new SimConsole()
  x.attach({ send: (b) => { con.handle(b).replies.forEach((r) => setTimeout(() => x.onPacket(r), 1)) }, ctl: () => {}, close: () => {} })
  x.onCtl({ t: 'status', state: 'off' })
  x.patch({ bridge: 'demo', bus: null })
  x.onCtl({ t: 'status', state: 'on', console: null })
  const t = Date.now()
  while (!x.vals.has('/headamp/031/gain') || x.info.load) { if (Date.now() - t > 4000) throw new Error('읽기 시간 초과'); await new Promise((r) => setTimeout(r, 10)) }
  x.patch({ locked: false })
  return con
}
