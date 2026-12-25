import { initializeApp } from 'firebase/app'
import {
  browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, GoogleAuthProvider, indexedDBLocalPersistence, initializeAuth,
  onAuthStateChanged, reauthenticateWithCredential, reauthenticateWithPopup, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth'
import { collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { EMULATOR, firebaseConfig } from '../config'
import type { Remote, RemoteDoc } from './sync'

const app = initializeApp(firebaseConfig!)
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver })
const fs = getFirestore(app)
if (EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(fs, '127.0.0.1', 8080)
}
auth.languageCode = 'ko'

export interface Account { uid: string; email: string; google: boolean }
const toAccount = (u: User): Account => ({ uid: u.uid, email: u.email ?? '', google: u.providerData.some((p) => p.providerId === 'google.com') })
export const onAccount = (cb: (a: Account | null) => void) => onAuthStateChanged(auth, (u) => cb(u && toAccount(u)))
export const signIn = async (email: string, pw: string) => void (await signInWithEmailAndPassword(auth, email, pw))
export const signUp = async (email: string, pw: string) => void (await createUserWithEmailAndPassword(auth, email, pw))
export const google = async () => void (await signInWithPopup(auth, new GoogleAuthProvider()))
export const resetPw = (email: string) => sendPasswordResetEmail(auth, email)
export const leave = () => signOut(auth)

const col = (uid: string) => collection(fs, 'users', uid, 'projects')
const MAX = 900_000 // Firestore 문서 한도 1MiB보다 여유 있게

export const remote = (uid: string): Remote => ({
  watch: (cb, fail) =>
    onSnapshot(col(uid), (s) => {
      // 오프라인에서 나온 불완전한 목록을 '서버에서 지워짐'으로 착각하지 않는다
      if (!s.metadata.fromCache) cb(s.docs.map((d) => ({ id: d.id, rev: d.get('rev'), data: d.get('data'), by: d.get('by') }) as RemoteDoc))
    }, fail),
  push: (id, baseRev, data, by) => {
    if (data.length > MAX || new Blob([data]).size > MAX) throw new Error('프로젝트가 너무 커서 올릴 수 없습니다.')
    const ref = doc(col(uid), id)
    return runTransaction(fs, async (t) => {
      const cur = await t.get(ref)
      const rev = cur.exists() ? (cur.get('rev') as number) : 0
      if (cur.exists() && rev !== baseRev) return { ok: false as const, doc: { id, rev, data: cur.get('data'), by: cur.get('by') } }
      const next = Math.max(rev, baseRev) + 1
      t.set(ref, { rev: next, data, by, at: serverTimestamp() })
      return { ok: true as const, rev: next }
    })
  },
  remove: (id) => deleteDoc(doc(col(uid), id)),
})

export const watchLibrary = (uid: string, cb: (at: number, data: string | null) => void, fail: (e: unknown) => void) =>
  onSnapshot(doc(fs, 'users', uid, 'private', 'library'), (s) => { if (!s.metadata.fromCache) cb(s.exists() ? s.get('updatedAt') : 0, s.exists() ? s.get('data') : null) }, fail)
export const pushLibrary = (uid: string, updatedAt: number, data: string) => setDoc(doc(fs, 'users', uid, 'private', 'library'), { updatedAt, data })

export const putShare = (uid: string, token: string, data: string) => setDoc(doc(fs, 'shares', token), { owner: uid, data, at: serverTimestamp() })
export const dropShare = (token: string) => deleteDoc(doc(fs, 'shares', token))
export const getShare = async (token: string): Promise<string | null> => {
  const s = await getDoc(doc(fs, 'shares', token))
  return s.exists() ? (s.get('data') as string) : null
}

/** 계정과 서버의 모든 자료를 지운다. 최근 로그인이 필요해서 먼저 본인 확인을 한다. */
export async function deleteAccount(password: string): Promise<void> {
  const u = auth.currentUser
  if (!u) return
  if (toAccount(u).google) await reauthenticateWithPopup(u, new GoogleAuthProvider())
  else await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email!, password))
  const mine = await getDocs(query(collection(fs, 'shares'), where('owner', '==', u.uid)))
  const projects = await getDocs(col(u.uid))
  await Promise.all([...mine.docs, ...projects.docs].map((d) => deleteDoc(d.ref)))
  await deleteDoc(doc(fs, 'users', u.uid, 'private', 'library'))
  await deleteUser(u)
}

const MSG: Record<string, string> = {
  'auth/invalid-email': '이메일 형식을 확인해 주세요.', 'auth/missing-password': '비밀번호를 입력해 주세요.',
  'auth/invalid-credential': '이메일이나 비밀번호가 맞지 않습니다.', 'auth/user-not-found': '이메일이나 비밀번호가 맞지 않습니다.', 'auth/wrong-password': '비밀번호가 맞지 않습니다.',
  'auth/email-already-in-use': '이미 가입한 이메일입니다. 로그인해 주세요.', 'auth/weak-password': '비밀번호는 8자 이상으로 정해 주세요.', 'auth/password-does-not-meet-requirements': '비밀번호는 8자 이상으로 정해 주세요.',
  'auth/too-many-requests': '시도가 너무 많았습니다. 잠시 뒤에 다시 해 주세요.', 'auth/network-request-failed': '인터넷 연결을 확인해 주세요.',
  'auth/popup-closed-by-user': '', 'auth/cancelled-popup-request': '', 'auth/popup-blocked': '팝업이 막혀 있습니다. 브라우저에서 팝업을 허용해 주세요.',
  'auth/unauthorized-domain': '이 주소는 아직 Firebase에 등록되지 않았습니다. 승인된 도메인에 추가해야 합니다.', 'auth/operation-not-allowed': '이 로그인 방식이 Firebase에서 꺼져 있습니다.',
  'permission-denied': '서버가 저장을 거절했습니다. 보안 규칙을 확인해야 합니다.', 'resource-exhausted': '오늘 무료 사용량을 다 썼습니다. 이 기기에는 계속 저장됩니다.', unavailable: '인터넷 연결을 확인해 주세요.',
}
export const authMessage = (e: unknown): string => {
  const code = (e as { code?: string })?.code ?? ''
  return MSG[code] ?? (e instanceof Error && !code ? e.message : `처리하지 못했습니다. (${code || '알 수 없는 오류'})`)
}
