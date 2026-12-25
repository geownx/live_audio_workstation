// 웹앱과 X32 연결 프로그램을 PC 앱 안(app/)으로 복사한다.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const at = (p) => fileURLToPath(new URL(p, import.meta.url))
if (!existsSync(at('../dist/index.html'))) { console.error('먼저 저장소 맨 위 폴더에서 npm run build 를 실행해 주세요.'); process.exit(1) }
rmSync(at('app'), { recursive: true, force: true })
mkdirSync(at('app'))
cpSync(at('../dist'), at('app/web'), { recursive: true })
cpSync(at('../bridge/server.mjs'), at('app/server.mjs'))
