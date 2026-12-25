import { describe, expect, it } from 'vitest'
import { newProject } from '../src/domain/ops'
import type { Project } from '../src/domain/types'
import { mergeRemote, type Local, type RemoteDoc } from '../src/store/sync'

const P = (id: string, name: string): Project => ({ ...newProject(name), id })
const D = (p: Project, rev: number, by = 'other'): RemoteDoc => ({ id: p.id, rev, by, data: JSON.stringify(p) })
const L = (p: Project | null, rev = 0, dirty = false, gone: string[] = []): Local => ({ projects: p ? { [p.id]: p } : {}, meta: p ? { [p.id]: { rev, dirty } } : {}, gone })

describe('기기 간 합치기', () => {
  it('서버에만 있으면 가져온다', () => {
    const r = mergeRemote(L(null), [D(P('a', 'A'), 3)], 'me')
    expect(r.next.projects.a.name).toBe('A')
    expect(r.next.meta.a).toEqual({ rev: 3, dirty: false })
  })
  it('여기서 안 고쳤으면 서버 것으로 바꾼다', () => {
    const r = mergeRemote(L(P('a', '옛날'), 1), [D(P('a', '새것'), 2)], 'me')
    expect(r.next.projects.a.name).toBe('새것')
    expect(r.replaced).toEqual(['a'])
  })
  it('양쪽에서 고쳤으면 둘 다 남긴다', () => {
    const r = mergeRemote(L(P('a', '여기'), 1, true), [D(P('a', '저기'), 2)], 'me')
    expect(Object.values(r.next.projects).map((p) => p.name).sort()).toEqual(['여기 (이 기기에서 수정)', '저기'])
    expect(r.next.meta[r.copied.a]).toEqual({ rev: 0, dirty: true })
  })
  it('내가 방금 올린 것이 돌아오면 사본을 만들지 않는다', () => {
    const r = mergeRemote(L(P('a', '계속 고치는 중'), 1, true), [D(P('a', '조금 전'), 2, 'me')], 'me')
    expect(Object.keys(r.next.projects)).toEqual(['a'])
    expect(r.next.projects.a.name).toBe('계속 고치는 중')
    expect(r.next.meta.a).toEqual({ rev: 2, dirty: true })
  })
  it('다른 기기에서 지웠으면 지우고, 여기서 고친 것은 살린다', () => {
    expect(mergeRemote(L(P('a', 'A'), 2), [], 'me').next.projects).toEqual({})
    const r = mergeRemote(L(P('a', 'A'), 2, true), [], 'me')
    expect(r.next.meta.a).toEqual({ rev: 0, dirty: true })
  })
  it('아직 안 올린 새 프로젝트는 지우지 않는다', () => {
    expect(mergeRemote(L(P('a', 'A'), 0, true), [], 'me').next.projects.a).toBeTruthy()
  })
  it('여기서 지운 것은 서버 목록에 남아 있어도 되살리지 않는다', () => {
    const r = mergeRemote(L(null, 0, false, ['a']), [D(P('a', 'A'), 2)], 'me')
    expect(r.next.projects).toEqual({})
    expect(r.next.gone).toEqual(['a'])
    expect(mergeRemote(r.next, [], 'me').next.gone).toEqual([])
  })
  it('깨진 데이터는 무시하고 센다', () => {
    expect(mergeRemote(L(null), [{ id: 'a', rev: 1, by: 'x', data: '{' }], 'me')).toMatchObject({ bad: 1, next: { projects: {} } })
  })
})
