import { useState } from 'react'
import { deleteLocal, loadCloud, push, setAdopt, signOut, toast, useStore } from '../store/store'
import { Btn, Field, Sheet, Toggle, useAsk } from '../ui/common'

const SYNC = { local: '이 기기에만 저장', saving: '저장하는 중…', synced: '모든 기기에 저장됨', offline: '오프라인: 연결되면 저장합니다', error: '서버에 저장하지 못했습니다' } as const
/** Google은 앱 안의 창에서 로그인하는 것을 막는다. PC 앱에서는 이메일로만 로그인한다. */
const PC_APP = navigator.userAgent.includes('Electron/')
export function AccountSheet({ onClose }: { onClose: () => void }) {
  const acc = useStore((s) => s.account)
  return acc ? <Mine onClose={onClose} /> : <SignIn onClose={onClose} />
}
function SignIn({ onClose }: { onClose: () => void }) {
  const mine = useStore((s) => Object.keys(s.projects).length)
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [move, setMove] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const run = async (kind: 'form' | 'google') => {
    setMsg('')
    if (kind === 'form' && mode === 'up' && pw.length < 8) return setMsg('비밀번호는 8자 이상으로 정해 주세요.')
    setBusy(true)
    try {
      const c = await loadCloud()
      try {
        if (kind === 'form' && mode === 'reset') { await c.resetPw(email.trim()); setMode('in'); setMsg('가입된 이메일이면 비밀번호를 바꾸는 메일을 보냈습니다. 스팸함도 확인해 주세요.'); return }
        setAdopt(move && mine > 0)
        if (kind === 'google') await c.google()
        else if (mode === 'up') await c.signUp(email.trim(), pw)
        else await c.signIn(email.trim(), pw)
        toast('로그인했습니다.')
        onClose()
      } catch (e) { setAdopt(false); setMsg(c.authMessage(e)) }
    } catch { setMsg('로그인 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.') } finally { setBusy(false) }
  }
  const title = { in: '로그인', up: '회원가입', reset: '비밀번호 찾기' }[mode]
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="small">로그인하면 휴대폰, 아이패드, 컴퓨터에서 같은 프로젝트를 이어서 쓸 수 있습니다. 로그인하지 않아도 이 기기에서는 모두 쓸 수 있습니다.</p>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void run('form') }}>
        <Field label="이메일">{(i) => <input id={i} data-focus type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        {mode !== 'reset' && <Field label="비밀번호" hint={mode === 'up' ? '8자 이상' : undefined}>{(i) => <input id={i} type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} required value={pw} onChange={(e) => setPw(e.target.value)} />}</Field>}
        {mode !== 'reset' && mine > 0 && <Toggle on={move} onValue={setMove}>이 기기의 프로젝트 {mine}개를 계정으로 옮기기</Toggle>}
        {msg && <p role="alert" className={msg.startsWith('가입된') ? 'ok' : 'err'}>{msg}</p>}
        <Btn kind="pri" type="submit" disabled={busy}>{busy ? '잠시만요…' : mode === 'reset' ? '메일 받기' : title}</Btn>
      </form>
      {mode !== 'reset' && !PC_APP && <Btn disabled={busy} onClick={() => void run('google')}>Google 계정으로 계속하기</Btn>}
      <div className="row">
        {mode !== 'in' && <Btn kind="ghost" onClick={() => { setMode('in'); setMsg('') }}>로그인으로</Btn>}
        {mode === 'in' && <><Btn kind="ghost" onClick={() => { setMode('up'); setMsg('') }}>처음이면 회원가입</Btn><Btn kind="ghost" onClick={() => { setMode('reset'); setMsg('') }}>비밀번호를 잊었어요</Btn></>}
      </div>
    </Sheet>
  )
}
function Mine({ onClose }: { onClose: () => void }) {
  const acc = useStore((s) => s.account)!
  const sync = useStore((s) => s.sync)
  const why = useStore((s) => s.syncMsg)
  const left = useStore((s) => Object.values(s.meta).filter((m) => m.dirty).length)
  const [del, setDel] = useState(false)
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const ask = useAsk()
  const out = async () => {
    if (left && (await ask({ title: '아직 올리지 못한 내용이 있습니다', text: `프로젝트 ${left}개가 이 기기에만 저장돼 있습니다. 로그아웃해도 이 기기에 남아 있다가 다시 로그인하면 올라갑니다.`, yes: '로그아웃' })) !== 'yes') return
    setBusy(true)
    await signOut()
    onClose()
  }
  const erase = async () => {
    setBusy(true); setMsg('')
    const c = await loadCloud()
    try { await c.deleteAccount(pw); await deleteLocal(acc.uid); toast('계정과 서버의 자료를 모두 지웠습니다.'); onClose() } catch (e) { setMsg(c.authMessage(e)) }
    setBusy(false)
  }
  return (
    <Sheet title="계정" onClose={onClose} foot={!del && <Btn disabled={busy} onClick={() => void out()}>로그아웃</Btn>}>
      <div><b>{acc.email}</b><br /><small className={sync === 'error' ? 'err' : ''}>{SYNC[sync]}{why && ` · ${why}`}</small></div>
      {(sync === 'error' || sync === 'offline') && <div><Btn onClick={() => void push()}>다시 저장</Btn></div>}
      {!del ? <div><Btn kind="ghost" onClick={() => setDel(true)}>계정 삭제</Btn></div> : (
        <form className="note stack" onSubmit={(e) => { e.preventDefault(); void erase() }}>
          <p>계정, 서버에 저장한 프로젝트, 공유 링크가 모두 지워지고 되돌릴 수 없습니다. 필요한 프로젝트는 먼저 백업 파일로 받아 두세요.</p>
          {!acc.google && <Field label="비밀번호 확인">{(i) => <input id={i} type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} />}</Field>}
          {msg && <p className="err" role="alert">{msg}</p>}
          <div className="row"><Btn onClick={() => setDel(false)}>취소</Btn><Btn kind="danger" type="submit" disabled={busy}>{acc.google ? 'Google로 확인하고 삭제' : '영구 삭제'}</Btn></div>
        </form>
      )}
    </Sheet>
  )
}
