import { parseProject, uid } from '../domain/ops'
import type { Project } from '../domain/types'

export interface RemoteDoc { id: string; rev: number; data: string; by: string }
export type PushResult = { ok: true; rev: number } | { ok: false; doc: RemoteDoc }
/** 서버 하나를 감싼 최소 기능. Firebase가 아닌 다른 서버로 바꿀 때는 이것만 새로 만들면 된다. */
export interface Remote {
  /** 서버의 전체 목록이 바뀔 때마다 부른다 */
  watch(cb: (docs: RemoteDoc[]) => void, fail: (e: unknown) => void): () => void
  /** 서버 버전이 baseRev와 다르면 덮어쓰지 않고 충돌을 돌려준다 */
  push(id: string, baseRev: number, data: string, by: string): Promise<PushResult>
  remove(id: string): Promise<void>
}
export interface Meta { rev: number; dirty: boolean }
export interface Local {
  projects: Record<string, Project>
  meta: Record<string, Meta>
  gone: string[] // 이 기기에서 지웠지만 서버에는 아직 반영하지 못한 것
}

const same = (a: Project, b: Project) => JSON.stringify({ ...a, updatedAt: 0 }) === JSON.stringify({ ...b, updatedAt: 0 })

/**
 * 서버 목록을 기기에 합친다. 양쪽에서 같은 프로젝트를 고쳤으면 둘 다 남긴다.
 * copied: 원래 ID → 사본 ID
 */
export function mergeRemote(l: Local, docs: RemoteDoc[], me: string): { next: Local; copied: Record<string, string>; replaced: string[]; bad: number } {
  const projects = { ...l.projects }
  const meta = { ...l.meta }
  const copied: Record<string, string> = {}
  const replaced: string[] = []
  let bad = 0
  const onServer = new Set(docs.map((d) => d.id))
  for (const d of docs) {
    if (l.gone.includes(d.id)) continue
    const m = meta[d.id]
    const mine = projects[d.id]
    if (mine && m && d.rev <= m.rev) continue
    if (mine && m && d.by === me) { meta[d.id] = { ...m, rev: d.rev }; continue } // 방금 내가 올린 것
    let theirs: Project | null = null
    try { theirs = parseProject(JSON.parse(d.data)) } catch { /* 아래에서 센다 */ }
    if (!theirs) { bad++; continue }
    theirs = { ...theirs, id: d.id }
    if (mine && (m?.dirty ?? true) && !same(mine, theirs)) {
      const id = uid()
      projects[id] = { ...mine, id, name: `${mine.name} (이 기기에서 수정)`, shareId: null }
      meta[id] = { rev: 0, dirty: true }
      copied[d.id] = id
    }
    projects[d.id] = theirs
    meta[d.id] = { rev: d.rev, dirty: false }
    if (mine) replaced.push(d.id)
  }
  for (const id of Object.keys(projects)) {
    const m = meta[id]
    if (!m || m.rev === 0 || onServer.has(id)) continue
    if (m.dirty) meta[id] = { rev: 0, dirty: true } // 다른 기기에서 지웠지만 여기서 고친 내용이 있으면 살린다
    else { delete projects[id]; delete meta[id]; replaced.push(id) }
  }
  return { next: { projects, meta, gone: l.gone.filter((id) => onServer.has(id)) }, copied, replaced, bad }
}
