import { Activity, AudioLines, Cable, Calculator, ClipboardCheck, CloudOff, Ellipsis, FileText, FolderOpen, LayoutGrid, ListChecks, ListMusic, MonitorPlay, Moon, Music, Package, Redo2, Server, SlidersVertical, Speaker, Sun, Undo2, UserRound, Workflow, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { checkProject } from './domain/checks'
import { findConsole } from './domain/consoles'
import type { Project } from './domain/types'
import { closeToast, cloudReady, edit, openProject, redo, setShare, setTheme, toast as say, undo, useProject, useStore } from './store/store'
import { AskHost, Btn, cx, Field, IconBtn, Sheet, Text, Toggle } from './ui/common'
import { go, link, useRoute } from './ui/route'
import { AccountSheet } from './views/Account'
import { Analyzer } from './views/Analyzer'
import { Calc } from './views/Calc'
import { Consoles } from './views/Consoles'
import { Cues } from './views/Cues'
import { Docs } from './views/Docs'
import { FlowView } from './views/Flow'
import { GearView } from './views/GearView'
import { Home, saveBackup } from './views/Home'
import { Inputs } from './views/Inputs'
import { LineCheck } from './views/LineCheck'
import { Outputs } from './views/Outputs'
import { Patch } from './views/Patch'
import { Review } from './views/Review'
import { Share } from './views/Share'
import { Show } from './views/Show'
import { StageView } from './views/StageView'
import { useInfo } from './x32/client'
import { Console } from './x32/Console'
import { RackBar } from './x32/RackView'

type Item = [key: string, name: string, icon: LucideIcon]
const DESIGN: [string, Item[]][] = [
  ['설계', [['stage', '배치도', LayoutGrid], ['inputs', '입력', ListMusic], ['outputs', '출력', Speaker], ['patch', 'Patch', Cable]]],
  ['확인', [['flow', '흐름도', Workflow], ['review', '점검', ClipboardCheck]]],
  ['현장', [['show', '공연 화면', MonitorPlay], ['x32', 'X32 Mixer', SlidersVertical], ['check', 'Line Check', ListChecks], ['cues', 'Cue Sheet', Music], ['analyzer', 'Analyzer', Activity], ['calc', '계산기', Calculator]]],
  ['자료', [['gear', '장비', Package], ['consoles', '콘솔', Server], ['docs', '문서', FileText]]],
]
const FREE: [string, Item[]][] = [['', [['home', '프로젝트', FolderOpen]]], ['현장', [['show', '공연 화면', MonitorPlay], ['x32', 'X32 Mixer', SlidersVertical], ['analyzer', 'Analyzer', Activity], ['calc', '계산기', Calculator]]], ['자료', [['gear', '장비', Package], ['consoles', '콘솔', Server]]]]
const TABS = ['stage', 'inputs', 'x32', 'show']
const FREE_TABS = ['home', 'x32', 'show', 'analyzer']

export function App() {
  const r = useRoute()
  const ready = useStore((s) => s.ready)
  const lib = useStore((s) => s.lib)
  const theme = useStore((s) => s.theme)
  const toast = useStore((s) => s.toast)
  const canUndo = useStore((s) => s.canUndo), canRedo = useStore((s) => s.canRedo)
  const saveError = useStore((s) => s.saveError)
  const p = useProject()
  const { bus } = useInfo()
  const [sheet, setSheet] = useState<'more' | 'info' | 'account' | null>(null)
  useEffect(() => { if (ready) openProject(r.page === 'project' ? r.id : null) }, [ready, r.page, r.id])
  useEffect(() => setSheet(null), [r])
  useEffect(() => { document.title = p ? `${p.name} - LIVE AUDIO WORKSTATION` : 'LIVE AUDIO WORKSTATION' }, [p?.name]) // eslint-disable-line
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || (e.target as HTMLElement).closest('input,textarea,select')) return
      e.preventDefault()
      if (e.shiftKey) redo(); else undo()
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
  const issues = useMemo(() => (p ? checkProject(p, findConsole(lib, p.consoleId), lib.gear) : []), [p, lib])
  if (!ready) return null
  const missing = r.page === 'project' && !p
  const at = p ? r.view : r.page
  const groups = p ? DESIGN : FREE
  const href = (k: string) => (p ? link(p.id, k) : k === 'home' ? '#/' : `#/${k}`)
  const errs = issues.filter((i) => i.level === 'error').length
  const body = () => {
    if (at === 'x32') return <Console p={p} />
    if (at === 'analyzer') return <Analyzer />
    if (at === 'calc') return <Calc />
    if (at === 'gear') return <GearView p={p} />
    if (at === 'consoles') return <Consoles key={p?.id} p={p} />
    if (r.page === 'share') return <Share token={r.id!} />
    if (!p) return <Home />
    switch (at) {
      case 'inputs': return <Inputs p={p} issues={issues} />
      case 'outputs': return <Outputs p={p} />
      case 'patch': return <Patch p={p} />
      case 'flow': return <FlowView p={p} />
      case 'review': return <Review p={p} issues={issues} />
      case 'check': return <LineCheck p={p} />
      case 'cues': return <Cues p={p} />
      case 'docs': return <Docs p={p} />
      default: return <StageView p={p} />
    }
  }
  // 연주자 초대로 들어온 사람에게는 자기 Monitor만 보여준다
  if (bus != null && at === 'x32') return <AskHost><div className="solo-page"><Console p={null} /></div><Toast t={toast} /></AskHost>
  // 공연 화면에는 메뉴를 두지 않는다. SuperRack 비상 버튼만 그대로 맨 위에 나온다
  if (at === 'show' && !missing) return <AskHost><div className="showpage"><RackBar /><Show key={p?.id} p={p} /></div><Toast t={toast} /></AskHost>
  const flat = groups.flatMap(([, l]) => l)
  const tab = (k: string) => { const [, n, I] = flat.find((x) => x[0] === k)!; return <a key={k} href={href(k)} aria-current={at === k ? 'page' : undefined}><I />{n.replace('X32 ', '')}</a> }
  const tabs = p ? TABS : FREE_TABS
  return (
    <AskHost>
      <div className="app">
        <nav className="nav" aria-label="메뉴">
          <a href="#/" className="brand"><AudioLines /><span>LIVE AUDIO<br />WORKSTATION</span></a>
          {groups.map(([g, l]) => <div key={g} className="navg">{g && <div className="cap">{g}</div>}{l.map(([k, n, I]) => <a key={k} href={href(k)} aria-current={at === k ? 'page' : undefined}><I />{n}{k === 'review' && errs > 0 && <span className="n err">{errs}</span>}</a>)}</div>)}
        </nav>
        <div className="main">
          <div>
            <RackBar />
            {saveError && <div className="alert" role="alert">{saveError}</div>}
            <header className="bar">
              {p ? <><IconBtn label="프로젝트 목록" className="only-phone" onClick={() => go('#/')}><FolderOpen /></IconBtn><button type="button" className="title" title="프로젝트 정보" onClick={() => setSheet('info')}>{p.name || '이름 없음'}</button></> : <a href="#/" className="title" style={{ textDecoration: 'none' }}>LIVE AUDIO WORKSTATION</a>}
              <span className="grow" />
              <SaveState />
              {p && <><IconBtn label="되돌리기" disabled={!canUndo} onClick={undo}><Undo2 /></IconBtn><IconBtn label="다시 하기" disabled={!canRedo} onClick={redo}><Redo2 /></IconBtn></>}
              <IconBtn label={theme === 'dark' ? '밝은 화면' : '어두운 화면'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun /> : <Moon />}</IconBtn>
              {cloudReady && <IconBtn label="계정" onClick={() => setSheet('account')}><UserRound /></IconBtn>}
            </header>
          </div>
          <main>{missing ? <div className="view"><div className="empty"><h3>이 프로젝트를 찾을 수 없습니다</h3><p>지웠거나 다른 계정의 프로젝트일 수 있습니다.</p><Btn onClick={() => go('#/')}>프로젝트 목록</Btn></div></div> : body()}</main>
        </div>
        <nav className="tabs" aria-label="빠른 메뉴">{tabs.map(tab)}<button type="button" aria-current={!tabs.includes(at) ? 'page' : undefined} onClick={() => setSheet('more')}><Ellipsis />더보기</button></nav>
      </div>
      {sheet === 'more' && <Sheet title="메뉴" onClose={() => setSheet(null)}><div className="menu">{p && <a href="#/"><FolderOpen />프로젝트 목록</a>}{groups.map(([g, l]) => { const rest = l.filter(([k]) => !tabs.includes(k)); return rest.length > 0 && <div key={g}><div className="cap">{g}</div>{rest.map(([k, n, I]) => <a key={k} href={href(k)} aria-current={at === k ? 'page' : undefined}><I />{n}{k === 'review' && errs > 0 && <b className="err">{errs}</b>}</a>)}</div> })}</div></Sheet>}
      {sheet === 'info' && p && <InfoSheet p={p} onClose={() => setSheet(null)} onSignIn={() => setSheet('account')} />}
      {sheet === 'account' && <AccountSheet onClose={() => setSheet(null)} />}
      <Toast t={toast} />
    </AskHost>
  )
}
function Toast({ t }: { t: { id: number; text: string; undo?: () => void } | null }) {
  return <div aria-live="polite">{t && <div className="toast" key={t.id}><span>{t.text}</span>{t.undo && <button type="button" onClick={() => { t.undo!(); closeToast() }}>되돌리기</button>}</div>}</div>
}
function SaveState() {
  const acc = useStore((s) => s.account), sync = useStore((s) => s.sync)
  if (!acc) return null
  const bad = sync === 'offline' || sync === 'error'
  return <span className={cx('save', sync === 'error' && 'err')}>{bad && <CloudOff size={15} />}<span>{{ local: '', saving: '저장 중', synced: '저장됨', offline: '오프라인', error: '저장 안 됨' }[sync]}</span></span>
}
function InfoSheet({ p, onClose, onSignIn }: { p: Project; onClose: () => void; onSignIn: () => void }) {
  const acc = useStore((s) => s.account)
  const [busy, setBusy] = useState(false)
  const url = p.shareId ? `${location.origin}${location.pathname}#/share/${p.shareId}` : ''
  const share = async (on: boolean) => { setBusy(true); try { await setShare(on) } catch { say('공유 설정을 바꾸지 못했습니다. 인터넷 연결을 확인해 주세요.') } setBusy(false) }
  const copy = async () => { try { await navigator.clipboard.writeText(url); say('링크를 복사했습니다.') } catch { say('복사하지 못했습니다. 주소를 길게 눌러 직접 복사해 주세요.') } }
  const set = (patch: Partial<Project>, key: string) => edit((x) => ({ ...x, ...patch }), key)
  return (
    <Sheet title="프로젝트 정보" onClose={onClose} foot={<><Btn onClick={() => saveBackup(p)}>백업 파일 받기</Btn><Btn kind="pri" onClick={onClose}>완료</Btn></>}>
      <Field label="이름">{(i) => <Text id={i} value={p.name} onValue={(name) => set({ name }, 'pname')} />}</Field>
      <div className="two">
        <Field label="장소">{(i) => <Text id={i} value={p.venue} onValue={(venue) => set({ venue }, 'pvenue')} />}</Field>
        <Field label="날짜">{(i) => <input id={i} type="date" value={p.date} onChange={(e) => set({ date: e.target.value }, 'pdate')} />}</Field>
      </div>
      <Field label="메모" hint="공유 링크에는 나오지 않습니다.">{(i) => <textarea id={i} rows={3} value={p.memo} onChange={(e) => set({ memo: e.target.value }, 'pmemo')} />}</Field>
      {cloudReady && (acc ? <div className="stack" style={{ gap: 8 }}>
        <Toggle on={!!p.shareId} disabled={busy} onValue={(on) => void share(on)}>보기 전용 링크로 공유</Toggle>
        {url && <div className="row nowrap"><input type="text" readOnly aria-label="공유 링크" value={url} onFocus={(e) => e.target.select()} /><Btn onClick={() => void copy()}>복사</Btn></div>}
        <small>링크를 아는 사람은 누구나 배치도와 입력 리스트를 볼 수 있습니다. 고칠 수는 없습니다.</small>
      </div> : <div><Btn onClick={onSignIn}>로그인하고 링크로 공유하기</Btn></div>)}
    </Sheet>
  )
}
