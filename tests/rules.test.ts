import { describe, expect, it } from 'vitest'

// 보안 규칙 시험. Firebase 에뮬레이터가 켜져 있을 때만 돈다:
//   npx firebase-tools emulators:exec --project demo-law --only auth,firestore "npx vitest run tests/rules.test.ts"
const HOST = process.env.FIRESTORE_EMULATOR_HOST
const DB = 'projects/demo-law/databases/(default)/documents'
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const token = (uid: string) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, aud: 'demo-law', iss: 'https://securetoken.google.com/demo-law', iat: 1, exp: 4102444800, firebase: { sign_in_provider: 'password', identities: {} } })}.`
const call = (path: string, uid: string | null, body?: unknown, method = body ? 'POST' : 'GET') =>
  fetch(`http://${HOST}/v1/${DB}${path}`, { method, headers: { ...(uid && { Authorization: `Bearer ${token(uid)}` }), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
type V = string | number
/** 문서 쓰기. at은 서버 시각으로 넣는다(stamp=false면 넣지 않음). */
const put = async (doc: string, uid: string | null, f: Record<string, V>, stamp = true) =>
  (await call(':commit', uid, { writes: [{
    update: { name: `${DB}/${doc}`, fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v }])) },
    ...(stamp && { updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }),
  }] })).status
const get = async (doc: string, uid: string | null) => (await call(`/${doc}`, uid)).status
const del = async (doc: string, uid: string | null) => (await call(`/${doc}`, uid, undefined, 'DELETE')).status
const run = Math.random().toString(36).slice(2)
const A = `a${run}`, B = `b${run}`

describe.skipIf(!HOST)('Firestore 보안 규칙', () => {
  it('프로젝트는 주인만 읽고 쓴다', async () => {
    const d = `users/${A}/projects/p1`
    expect(await put(d, A, { rev: 1, data: '{}', by: 'x' })).toBe(200)
    expect(await get(d, A)).toBe(200)
    expect(await get(d, B)).toBe(403); expect(await get(d, null)).toBe(403)
    expect(await put(d, B, { rev: 2, data: '{}', by: 'x' })).toBe(403); expect(await del(d, B)).toBe(403)
  })
  it('다른 기기의 새 내용을 옛 번호로 덮어쓸 수 없다', async () => {
    const d = `users/${A}/projects/p2`
    expect(await put(d, A, { rev: 1, data: '1', by: 'x' })).toBe(200)
    expect(await put(d, A, { rev: 1, data: '2', by: 'x' })).toBe(403); expect(await put(d, A, { rev: 3, data: '2', by: 'x' })).toBe(403)
    expect(await put(d, A, { rev: 2, data: '2', by: 'x' })).toBe(200)
  })
  it('정해진 모양이 아니면 거절한다', async () => {
    const d = `users/${A}/projects/p3`
    expect(await put(d, A, { rev: 1, data: '{}', by: 'x', extra: 'y' })).toBe(403)
    expect(await put(d, A, { rev: 1, data: 'x'.repeat(960000), by: 'x' })).toBe(403)
    expect(await put(d, A, { rev: 1, data: '{}', by: 'x' }, false)).toBe(403)
    expect(await put(`users/${A}/other/p`, A, { rev: 1 }, false)).toBe(403)
  })
  it('공유는 링크를 아는 사람만 읽고, 주인만 고치고 지운다', async () => {
    const t = run.padEnd(32, 'k'), d = `shares/${t}`
    expect(await put(d, A, { owner: A, data: '{}' })).toBe(200)
    expect(await get(d, null)).toBe(200); expect(await get(d, B)).toBe(200)
    expect((await call('/shares', null)).status).toBe(403); expect((await call('/shares', B)).status).toBe(403)
    expect(await put(d, B, { owner: B, data: 'x' })).toBe(403); expect(await put(d, A, { owner: B, data: 'x' })).toBe(403)
    expect(await put(`shares/${run}short`, A, { owner: A, data: '{}' })).toBe(403)
    expect(await put(`shares/${'z'.repeat(32)}`, B, { owner: A, data: '{}' })).toBe(403)
    expect(await del(d, B)).toBe(403); expect(await del(d, A)).toBe(200); expect(await get(d, null)).toBe(404)
  })
})
