// IndexedDB를 키-값 저장소로 쓴다. 막혀 있으면(일부 비공개 창) 메모리로 대신하고 그 사실을 알린다.
const NAME = 'live-audio-workstation'
let open: Promise<IDBDatabase | null> | null = null
const mem = new Map<string, unknown>()
export let persistent = true

function db(): Promise<IDBDatabase | null> {
  return (open ??= new Promise((ok) => {
    const fail = () => { persistent = false; ok(null) }
    try {
      const r = indexedDB.open(NAME, 1)
      r.onupgradeneeded = () => r.result.createObjectStore('kv')
      r.onsuccess = () => ok(r.result)
      r.onerror = fail
    } catch { fail() }
  }))
}
async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db()
  if (!d) return undefined
  return new Promise((ok, no) => {
    const t = d.transaction('kv', mode)
    const r = run(t.objectStore('kv'))
    t.oncomplete = () => ok(r ? r.result : undefined)
    t.onerror = t.onabort = () => no(t.error ?? new Error('저장 공간을 쓸 수 없습니다'))
  })
}
export async function all(prefix: string): Promise<Map<string, unknown>> {
  const d = await db()
  if (!d) return new Map([...mem].filter(([k]) => k.startsWith(prefix)))
  const range = IDBKeyRange.bound(prefix, prefix + '\uffff')
  const keys = (await tx('readonly', (s) => s.getAllKeys(range))) ?? []
  const vals = (await tx('readonly', (s) => s.getAll(range))) ?? []
  return new Map(keys.map((k, i) => [String(k), vals[i]]))
}
export async function write(put: Map<string, unknown>, del: string[] = []): Promise<void> {
  if (!(await db())) { put.forEach((v, k) => mem.set(k, v)); del.forEach((k) => mem.delete(k)); return }
  await tx('readwrite', (s) => { put.forEach((v, k) => s.put(v, k)); del.forEach((k) => s.delete(k)) })
}
export async function clear(prefix: string): Promise<void> {
  if (!(await db())) { [...mem.keys()].filter((k) => k.startsWith(prefix)).forEach((k) => mem.delete(k)); return }
  await tx('readwrite', (s) => { s.delete(IDBKeyRange.bound(prefix, prefix + '\uffff')) })
}
