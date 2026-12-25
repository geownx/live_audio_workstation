import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles.css'
import './x32/x32.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { boot } from './store/store'

createRoot(document.getElementById('root')!).render(<App />)
void boot()

// 처음 연 화면의 파일도 저장해 두어야 다음에 인터넷 없이 열린다
if (import.meta.env.PROD && 'serviceWorker' in navigator && isSecureContext) {
  void navigator.serviceWorker.register('sw.js').then(async () => {
    const reg = await navigator.serviceWorker.ready
    reg.active?.postMessage(performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) && u.includes('/assets/')))
  }).catch(() => {})
}
