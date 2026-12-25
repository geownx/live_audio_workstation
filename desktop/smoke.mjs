// 설치한 앱을 실제로 켜서 화면과 연결 프로그램이 뜨는지 확인한다: node smoke.mjs <실행 파일> [추가 인자]
import { spawn } from 'node:child_process'
const [exe, ...extra] = process.argv.slice(2)
const CDP = 'http://127.0.0.1:9333', APP = 'http://127.0.0.1:5032'
const app = spawn(exe, ['--remote-debugging-port=9333', ...extra], { stdio: 'inherit' })
let code = null
app.on('exit', (c) => { code = c ?? 1 })
app.on('error', (e) => { console.error(e.message); code = 1 })
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const until = async (what, fn) => {
  for (const end = Date.now() + 60000; Date.now() < end; await wait(500)) {
    if (code !== null) throw new Error(`앱이 꺼졌습니다 (${code}): ${what}`)
    const r = await fn().catch(() => null)
    if (r) return r
  }
  throw new Error(`시간 초과: ${what}`)
}
const read = (url, expression) => new Promise((ok, no) => {
  const ws = new WebSocket(url)
  ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
  ws.onmessage = (m) => { const r = JSON.parse(m.data); if (r.id === 1) { ws.close(); ok(r.result?.result?.value) } }
  ws.onerror = () => no(new Error('화면에 붙지 못했습니다'))
})
try {
  await until('연결 프로그램', async () => (await fetch(APP)).ok)
  const page = await until('창', async () => (await (await fetch(`${CDP}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith(APP)))
  // PC 앱 안에서만 나오는 콘솔 찾기 화면이 그려져야 한다
  const text = await until('화면', async () => { const t = await read(page.webSocketDebuggerUrl, 'document.querySelector("#root")?.innerText ?? ""'); return /콘솔/.test(t) && /연습 모드/.test(t) ? t : null })
  console.log(`통과: ${process.platform} ${process.arch}\n${text.replace(/\s*\n\s*/g, ' / ').slice(0, 400)}`)
} catch (e) { console.error(`실패: ${e.message}`); process.exitCode = 1 }
if (code === null) app.kill()
setTimeout(() => process.exit(), 3000)
