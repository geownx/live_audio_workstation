import { useEffect, useMemo, useState } from 'react'
import { parseProject, uid } from '../domain/ops'
import type { Project } from '../domain/types'
import { tables } from '../export/tables'
import { addProject, cloudReady, loadCloud } from '../store/store'
import { Btn, Empty } from '../ui/common'
import { go, link } from '../ui/route'
import { Paper } from './Docs'

const ALL = new Set(['stage', 'in', 'out', 'mix', 'pm', 'patch', 'flow', 'songs'])
/** 공유 링크로 들어온 사람이 보는 읽기 전용 화면. 로그인하지 않아도 열린다. */
export function Share({ token }: { token: string }) {
  const [p, setP] = useState<Project | null>(null)
  const [msg, setMsg] = useState('불러오는 중…')
  useEffect(() => {
    let on = true
    setP(null); setMsg('불러오는 중…')
    void (async () => {
      try {
        const raw = cloudReady ? await (await loadCloud()).getShare(token) : null
        const x = raw ? parseProject(JSON.parse(raw)) : null
        if (!on) return
        if (x) setP(x); else setMsg('공유가 끝났거나 잘못된 링크입니다. 보낸 분께 새 링크를 받아 주세요.')
      } catch { if (on) setMsg('불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.') }
    })()
    return () => { on = false }
  }, [token])
  const list = useMemo(() => (p ? tables(p) : []), [p])
  if (!p) return <div className="view"><Empty title={msg} /></div>
  const copy = () => { const q = { ...p, id: uid(), shareId: null, updatedAt: Date.now() }; addProject(q); go(link(q.id, 'stage')) }
  return <div className="view"><div style={{ maxWidth: 1000, margin: '0 auto' }}><div className="head"><h1>공유받은 프로젝트</h1><Btn onClick={copy}>내 프로젝트로 복사</Btn></div><Paper p={p} show={ALL} list={list} /></div></div>
}
