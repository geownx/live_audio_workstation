import { josa } from '../domain/josa'
import { useSyncExternalStore } from 'react'
import { firebaseConfig } from '../config'
import { newLibrary, parseLibrary, parseProject, uid } from '../domain/ops'
import type { Library, Project } from '../domain/types'
import * as db from './db'
import type { Account } from './firebase'
import { mergeRemote, type Local, type Meta } from './sync'

export type SyncState = 'local' | 'saving' | 'synced' | 'offline' | 'error'
export interface State {
  ready: boolean
  projects: Record<string, Project>
  meta: Record<string, Meta>
  gone: string[]
  lib: Library
  current: string | null
  account: Account | null
  sync: SyncState
  syncMsg: string
  saveError: string
  toast: { id: number; text: string; undo?: () => void } | null
  canUndo: boolean
  canRedo: boolean
  theme: 'dark' | 'light'
}
const theme0 = (): 'dark' | 'light' => { try { return localStorage.getItem('law-theme') === 'light' ? 'light' : 'dark' } catch { return 'dark' } }
let state: State = {
  ready: false, projects: {}, meta: {}, gone: [], lib: newLibrary(), current: null, account: null, sync: 'local', syncMsg: '', saveError: '', toast: null, canUndo: false, canRedo: false, theme: theme0(),
}
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const getState = () => state
export function useStore<T>(pick: (s: State) => T): T {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => pick(state))
}
export const useProject = (): Project | null => useStore((s) => (s.current ? s.projects[s.current] ?? null : null))

// ---------- 기기 저장 ----------
let space = 'guest'
const dirtyKeys = new Set<string>()
const dropKeys = new Set<string>()
let timer: ReturnType<typeof setTimeout> | undefined
function queue(...keys: string[]) {
  keys.forEach((k) => dirtyKeys.add(k))
  clearTimeout(timer)
  timer = setTimeout(() => void flush(), 250)
}
export async function flush(): Promise<void> {
  clearTimeout(timer)
  const put = new Map<string, unknown>()
  const del = [...dropKeys].map((k) => `${space}/${k}`)
  for (const k of dirtyKeys) {
    if (k === 'lib') put.set(`${space}/lib`, state.lib)
    else if (k === 'meta') put.set(`${space}/meta`, { meta: state.meta, gone: state.gone })
    else if (state.projects[k.slice(2)]) put.set(`${space}/${k}`, state.projects[k.slice(2)])
  }
  dirtyKeys.clear(), dropKeys.clear()
  if (!put.size && !del.length) return
  try {
    await db.write(put, del)
    if (state.saveError) set({ saveError: '' })
  } catch (e) {
    set({ saveError: `이 기기에 저장하지 못했습니다. 저장 공간을 확인하고 백업 파일을 받아 두세요. (${e instanceof Error ? e.message : ''})` })
  }
}
async function load(sp: string): Promise<Pick<State, 'projects' | 'meta' | 'gone' | 'lib'>> {
  const rows = await db.all(`${sp}/`)
  const projects: Record<string, Project> = {}
  for (const [k, v] of rows) if (k.startsWith(`${sp}/p/`)) { const p = parseProject(v); if (p) projects[p.id] = p }
  const m = rows.get(`${sp}/meta`) as { meta: Record<string, Meta>; gone: string[] } | undefined
  return { projects, meta: m?.meta ?? {}, gone: m?.gone ?? [], lib: rows.has(`${sp}/lib`) ? parseLibrary(rows.get(`${sp}/lib`)) : newLibrary() }
}

// ---------- 편집·되돌리기 ----------
let past: Project[] = []
let future: Project[] = []
let lastKey = ''
let lastAt = 0
const hist = () => ({ canUndo: past.length > 0, canRedo: future.length > 0 })
function resetHistory() { past = []; future = []; lastKey = '' }

function put(p: Project) {
  const m = state.meta[p.id] ?? { rev: 0, dirty: true }
  set({ projects: { ...state.projects, [p.id]: p }, meta: { ...state.meta, [p.id]: { ...m, dirty: true } }, ...hist() })
  queue(`p/${p.id}`, 'meta')
  schedulePush()
}
/** 현재 프로젝트를 고친다. key가 같은 연속 편집(글자 입력 등)은 한 번에 되돌린다. */
export function edit(fn: (p: Project) => Project, key = ''): void {
  const cur = state.current ? state.projects[state.current] : null
  if (!cur) return
  const next = fn(cur)
  if (next === cur) return
  const now = Date.now()
  if (!key || key !== lastKey || now - lastAt > 1000) { past.push(cur); if (past.length > 100) past.shift() }
  future = []
  lastKey = key
  lastAt = now
  put({ ...next, updatedAt: now })
}
function step(from: Project[], to: Project[]) {
  const cur = state.current ? state.projects[state.current] : null
  const p = from.pop()
  if (!cur || !p) return
  to.push(cur)
  lastKey = ''
  put({ ...p, shareId: cur.shareId, updatedAt: Date.now() })
}
export const undo = () => step(past, future)
export const redo = () => step(future, past)

export function openProject(id: string | null): void {
  if (state.current === id) return
  resetHistory()
  set({ current: id, ...hist() })
}
export function addProject(p: Project): void { put(p) }
export function deleteProject(id: string): void {
  const p = state.projects[id]
  if (!p) return
  const { [id]: _p, ...projects } = state.projects
  const { [id]: m, ...meta } = state.meta
  void _p
  const onServer = !!state.account && !!m?.rev
  set({ projects, meta, gone: onServer ? [...state.gone, id] : state.gone, current: state.current === id ? null : state.current })
  dirtyKeys.delete(`p/${id}`)
  dropKeys.add(`p/${id}`)
  queue('meta')
  if (p.shareId && cloud) void cloud.dropShare(p.shareId).catch(() => {})
  schedulePush(1500)
  // 서버에서 이미 지웠을 수 있으므로 되살릴 때는 새 ID를 준다
  toast(`${josa(`'${p.name}'`, '을/를')} 지웠습니다.`, () => put({ ...p, id: uid(), shareId: null }))
}
export function editLibrary(fn: (l: Library) => Library): void {
  set({ lib: { ...fn(state.lib), updatedAt: Date.now() } })
  queue('lib')
  schedulePush()
}

let toastId = 0
let toastTimer: ReturnType<typeof setTimeout> | undefined
export function toast(text: string, undoFn?: () => void): void {
  if (!text) return
  clearTimeout(toastTimer)
  set({ toast: { id: ++toastId, text, undo: undoFn } })
  toastTimer = setTimeout(() => set({ toast: null }), undoFn ? 7000 : 4000)
}
export const closeToast = () => { clearTimeout(toastTimer); set({ toast: null }) }
export function setTheme(theme: 'dark' | 'light'): void {
  try { localStorage.setItem('law-theme', theme) } catch { /* 이번에만 적용 */ }
  document.documentElement.dataset.theme = theme
  set({ theme })
}

// ---------- 서버 ----------
export const cloudReady = !!firebaseConfig
type Cloud = typeof import('./firebase')
let cloud: Cloud | null = null
export const loadCloud = async (): Promise<Cloud> => (cloud ??= await import('./firebase'))
const me = uid()
let unwatch: (() => void)[] = []
let pushTimer: ReturnType<typeof setTimeout> | undefined
let pushing = false
let libRemote = -1

function schedulePush(ms = 2000) {
  if (!state.account) return
  set({ sync: navigator.onLine ? 'saving' : 'offline' })
  clearTimeout(pushTimer)
  pushTimer = setTimeout(() => void push(), ms)
}
const shareData = (p: Project): string => JSON.stringify({ ...p, memo: '', base: null, checks: {}, packed: {}, shareId: null })

export async function push(): Promise<void> {
  const acc = state.account
  if (!acc || !cloud || pushing) return
  if (!navigator.onLine) return set({ sync: 'offline' })
  pushing = true
  clearTimeout(pushTimer)
  const r = cloud.remote(acc.uid)
  try {
    for (const id of state.gone) await r.remove(id)
    for (const id of Object.keys(state.projects)) {
      const m = state.meta[id]
      const p = state.projects[id]
      if (!m?.dirty || !p) continue
      const res = await r.push(id, m.rev, JSON.stringify(p), me)
      if (state.account?.uid !== acc.uid) return
      if (!res.ok) { merge([...docsNow.filter((d) => d.id !== id), res.doc]); continue }
      const cur = state.meta[id]
      if (cur) set({ meta: { ...state.meta, [id]: { rev: res.rev, dirty: state.projects[id] !== p } } })
      if (p.shareId) await cloud.putShare(acc.uid, p.shareId, shareData(p))
    }
    if (libRemote >= 0 && state.lib.updatedAt > libRemote) {
      const at = state.lib.updatedAt
      await cloud.pushLibrary(acc.uid, at, JSON.stringify(state.lib))
      libRemote = Math.max(libRemote, at)
    }
    queue('meta')
    const left = Object.values(state.meta).some((m) => m.dirty)
    set({ sync: left ? 'saving' : 'synced', syncMsg: '' })
    if (left) schedulePush(500)
  } catch (e) {
    const msg = cloud.authMessage(e)
    set({ sync: navigator.onLine ? 'error' : 'offline', syncMsg: msg })
    pushTimer = setTimeout(() => void push(), 30000)
  } finally { pushing = false }
}
let docsNow: Parameters<typeof mergeRemote>[1] = []
function merge(docs: typeof docsNow) {
  docsNow = docs
  const l: Local = { projects: state.projects, meta: state.meta, gone: state.gone }
  const { next, copied, replaced, bad } = mergeRemote(l, docs, me)
  let current = state.current
  if (current && copied[current]) { current = copied[current]; location.hash = location.hash.replace(state.current!, current) }
  if (current && (replaced.includes(current) || current !== state.current)) resetHistory()
  for (const id of Object.keys(l.projects)) if (!next.projects[id]) dropKeys.add(`p/${id}`)
  for (const id of Object.keys(next.projects)) if (next.projects[id] !== l.projects[id]) queue(`p/${id}`)
  set({ ...next, current: current && next.projects[current] ? current : null, ...hist() })
  queue('meta')
  if (Object.keys(copied).length) toast('다른 기기에서도 고친 프로젝트가 있어 두 버전을 모두 남겼습니다.')
  if (bad) set({ syncMsg: `읽지 못한 프로젝트가 ${bad}개 있습니다. 앱을 새로고침해 주세요.` })
}

let adopt = false
/** 로그인할 때 이 기기에만 있던 프로젝트도 계정으로 옮길지 정한다. */
export const setAdopt = (v: boolean) => { adopt = v }

async function enter(acc: Account | null) {
  await flush()
  unwatch.forEach((f) => f())
  unwatch = []
  clearTimeout(pushTimer)
  docsNow = []
  libRemote = -1
  const guest = space === 'guest' ? { projects: state.projects, lib: state.lib } : null
  const keep = state.current
  const move = acc && adopt && guest
  adopt = false
  space = acc?.uid ?? 'guest'
  const data = await load(space)
  if (move) {
    for (const p of Object.values(guest.projects)) if (!data.projects[p.id]) { data.projects[p.id] = p; data.meta[p.id] = { rev: 0, dirty: true }; dirtyKeys.add(`p/${p.id}`) }
    if (guest.lib.updatedAt > data.lib.updatedAt) { data.lib = guest.lib; dirtyKeys.add('lib') }
    dirtyKeys.add('meta')
  }
  resetHistory()
  set({ ...data, account: acc, current: keep && data.projects[keep] ? keep : null, sync: acc ? 'saving' : 'local', syncMsg: '', ...hist() })
  if (!acc || !cloud) return
  await flush()
  if (move) await db.clear('guest/')
  const fail = (e: unknown) => set({ sync: 'error', syncMsg: cloud!.authMessage(e) })
  unwatch.push(
    cloud.remote(acc.uid).watch((d) => { merge(d); void push() }, fail),
    cloud.watchLibrary(acc.uid, (at, data) => {
      libRemote = at
      if (data && at > state.lib.updatedAt) { try { set({ lib: parseLibrary(JSON.parse(data)) }); queue('lib') } catch { /* 다음에 덮어쓴다 */ } }
      else if (state.lib.updatedAt > at) schedulePush(300)
    }, fail),
  )
}
export async function signOut(): Promise<void> {
  const acc = state.account
  if (!acc || !cloud) return
  await push()
  await cloud.leave()
  // 같이 쓰는 기기에 계정 자료가 남지 않게 한다. 못 올린 것이 있으면 남겨 둔다.
  if (!Object.values(state.meta).some((m) => m.dirty)) { await flush(); clearOn = acc.uid }
}
let clearOn: string | null = null
/** 계정을 지운 뒤 이 기기에 남은 사본도 지운다 */
export async function deleteLocal(uid: string): Promise<void> { clearOn = uid; await db.clear(`${uid}/`) }

export async function setShare(on: boolean): Promise<string | null> {
  const p = state.current ? state.projects[state.current] : null
  const acc = state.account
  if (!p || !acc || !cloud) return null
  if (on) {
    const token = p.shareId ?? uid() + uid()
    await cloud.putShare(acc.uid, token, shareData(p))
    put({ ...p, shareId: token, updatedAt: Date.now() })
    return token
  }
  if (p.shareId) await cloud.dropShare(p.shareId)
  put({ ...p, shareId: null, updatedAt: Date.now() })
  return null
}

export async function boot(): Promise<void> {
  document.documentElement.dataset.theme = state.theme
  try { set({ ...(await load('guest')) }) } catch { set({ saveError: '이 브라우저에서는 저장이 막혀 있습니다. 비공개 창이라면 일반 창에서 열어 주세요.' }) }
  if (!db.persistent) set({ saveError: '이 브라우저에서는 저장이 막혀 있습니다. 비공개 창이라면 일반 창에서 열어 주세요.' })
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { void flush(); void push() } })
  addEventListener('pagehide', () => void flush())
  addEventListener('online', () => { if (state.account) void push() })
  addEventListener('offline', () => { if (state.account) set({ sync: 'offline' }) })
  if (!cloudReady) return set({ ready: true })
  try {
    const c = await loadCloud()
    let q: Promise<void> = Promise.resolve()
    let first = true
    c.onAccount((a) => {
      q = q.then(async () => {
        const f = first
        first = false
        if (a?.uid !== state.account?.uid) await enter(a)
        if (clearOn && clearOn !== a?.uid) { await db.clear(`${clearOn}/`); clearOn = null }
        if (f) set({ ready: true })
      })
    })
  } catch { set({ ready: true, syncMsg: '로그인 서버에 연결하지 못했습니다.' }) } // 오프라인 첫 실행
  void navigator.storage?.persist?.()
}
