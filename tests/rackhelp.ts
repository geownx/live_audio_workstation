import { permits } from '../bridge/server.mjs'
import { X32 } from '../src/x32/client'
import { decode } from '../src/x32/osc'
import { SimConsole } from '../src/x32/sim'
/** 네트워크 없이 가상 콘솔에 붙인다. PC 앱의 중계 규칙은 똑같이 적용해서, 실제로는 막힐 주소를 시험에서 잡는다. */
export async function startDemoFor(x: X32): Promise<SimConsole> {
  const con = new SimConsole()
  x.attach({ send: (b) => { const m = decode(b); if (m && !permits(null, m.addr, m.args.map((a) => a.t).join(''))) return; con.handle(b).replies.forEach((r) => setTimeout(() => x.onPacket(r), 1)) }, ctl: () => {}, close: () => {} })
  x.onCtl({ t: 'status', state: 'off' })
  x.patch({ bridge: 'demo', bus: null })
  x.onCtl({ t: 'status', state: 'on', console: null })
  const t = Date.now()
  while (!x.vals.has('/headamp/031/gain') || x.info.load) { if (Date.now() - t > 4000) throw new Error('읽기 시간 초과'); await new Promise((r) => setTimeout(r, 10)) }
  x.patch({ locked: false })
  return con
}
