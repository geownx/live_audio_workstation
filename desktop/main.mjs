import { app, BrowserWindow, dialog, Menu, powerSaveBlocker, session, shell } from 'electron'
import { fileURLToPath } from 'node:url'
import { PORT, startBridge } from './app/server.mjs'

let win = null
let bridge = null
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.whenReady().then(start)
}

async function start() {
  try { bridge = await startBridge({ root: fileURLToPath(new URL('app/web', import.meta.url)) }) } catch (e) {
    dialog.showErrorBox('시작하지 못했습니다', e.code === 'EADDRINUSE' ? `다른 프로그램이 ${PORT}번 포트를 쓰고 있습니다. 그 프로그램을 끄거나 컴퓨터를 다시 시작한 뒤 열어 주세요.` : e.message)
    return app.quit()
  }
  const mine = (u) => { try { return new URL(u).origin === bridge.url } catch { return false } }
  // 이 앱의 화면에만 마이크 분석과 링크 복사를 허용한다
  const allow = new Set(['media', 'clipboard-sanitized-write', 'fullscreen', 'screen-wake-lock'])
  session.defaultSession.setPermissionRequestHandler((wc, what, done) => done(allow.has(what) && mine(wc.getURL())))
  session.defaultSession.setPermissionCheckHandler((_wc, what, origin) => allow.has(what) && mine(origin))
  powerSaveBlocker.start('prevent-display-sleep') // 예배 중에 화면이 꺼지지 않게
  const mac = process.platform === 'darwin'
  Menu.setApplicationMenu(mac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]) : null)
  const open = () => {
    win = new BrowserWindow({ width: 1360, height: 860, minWidth: 380, minHeight: 560, backgroundColor: '#141517', title: 'LIVE AUDIO WORKSTATION', webPreferences: { backgroundThrottling: false, spellcheck: false } })
    win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' } })
    win.webContents.on('will-navigate', (e) => { if (!mine(e.url)) e.preventDefault() })
    win.on('closed', () => { win = null })
    void win.loadURL(`${bridge.url}/#/x32`)
  }
  open()
  app.on('activate', () => { if (!win) open() })
}
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('will-quit', () => { void bridge?.close() })
