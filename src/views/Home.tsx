import { josa } from '../domain/josa'
import { Copy, Download, FilePlus2, FolderInput, MoreVertical, Plus, Star, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { duplicateProject, parseProject, today, uid } from '../domain/ops'
import { fromTemplate, TEMPLATES } from '../domain/templates'
import type { Project } from '../domain/types'
import { addProject, deleteProject, toast, useStore } from '../store/store'
import { Btn, download, Field, IconBtn, Sheet, Text, useAsk } from '../ui/common'
import { go, link } from '../ui/route'
import { StagePicture } from '../ui/symbols'

export const saveBackup = (p: Project) => download(`${p.name} ${p.date}.law.json`, JSON.stringify({ app: 'live-audio-workstation', ...p, shareId: null }, null, 1), 'application/json')
const count = (p: Project) => `입력 ${p.channels.length} · 출력 ${p.outputs.length}`

export function Home() {
  const projects = useStore((s) => s.projects)
  const [make, setMake] = useState(false)
  const [menu, setMenu] = useState<Project | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const ask = useAsk()
  const list = Object.values(projects).sort((a, b) => b.updatedAt - a.updatedAt)
  const open = async (f: File | undefined) => {
    if (!f) return
    if (f.size > 5e6) return toast('파일이 너무 큽니다. 이 앱에서 받은 백업 파일(.law.json)인지 확인해 주세요.')
    try {
      const p = parseProject(JSON.parse(await f.text()))
      if (!p) throw new Error()
      const clash = !!projects[p.id]
      const q = { ...p, id: clash ? uid() : p.id, name: clash ? `${p.name} (불러옴)` : p.name, shareId: null, updatedAt: Date.now() }
      addProject(q)
      go(link(q.id, 'stage'))
    } catch { toast('읽을 수 없는 파일입니다. 이 앱에서 받은 백업 파일(.law.json)을 골라 주세요.') }
  }
  return (
    <div className="view">
      <div className="home">
        <div className="head">
          <h1>프로젝트</h1>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
          <Btn onClick={() => file.current!.click()}><FolderInput />백업 열기</Btn>
          <Btn kind="pri" onClick={() => setMake(true)}><Plus />새 프로젝트</Btn>
        </div>
        {!list.length && (
          <div className="stack">
            <p style={{ color: 'var(--dim)' }}>구성을 고르면 무대 배치, 채널, Patch가 채워진 상태로 시작합니다.</p>
            <div className="plist">{TEMPLATES.map((t) => <TemplateCard key={t.key} k={t.key} />)}</div>
          </div>
        )}
        <div className="plist">
          {list.map((p) => (
            <div className="pcard" key={p.id}>
              <a href={link(p.id, 'stage')}>
                <StagePicture p={p} className="thumb" labels={false} />
                <div className="meta"><b>{p.name}</b><small>{[p.date, p.venue].filter(Boolean).join(' · ')}</small><br /><small>{p.template ? '내 템플릿 · ' : ''}{count(p)}</small></div>
              </a>
              <IconBtn label={`${p.name} 메뉴`} onClick={() => setMenu(p)}><MoreVertical /></IconBtn>
            </div>
          ))}
        </div>
      </div>
      {make && <NewSheet onClose={() => setMake(false)} />}
      {menu && (
        <Sheet title={menu.name} onClose={() => setMenu(null)}>
          <div className="menu">
            <button type="button" onClick={() => { const q = duplicateProject(menu, `${menu.name} 사본`); addProject(q); setMenu(null); go(link(q.id, 'stage')) }}><Copy />다음 공연으로 복제</button>
            <button type="button" onClick={() => { addProject({ ...menu, template: !menu.template, updatedAt: Date.now() }); setMenu(null) }}><Star />{menu.template ? '템플릿에서 빼기' : '내 템플릿으로 쓰기'}</button>
            <button type="button" onClick={() => { saveBackup(menu); setMenu(null) }}><Download />백업 파일 받기</button>
            <button type="button" onClick={async () => { const p = menu; setMenu(null); if (await ask({ title: '프로젝트 삭제', text: `${josa(`'${p.name}'`, '을/를')} 지울까요?`, yes: '삭제', danger: true })) deleteProject(p.id) }}><Trash2 />삭제</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
function TemplateCard({ k }: { k: string }) {
  const t = TEMPLATES.find((x) => x.key === k)!
  const p = useMemo(() => fromTemplate(k, t.name), [k, t.name])
  return (
    <div className="pcard"><a href="#/" onClick={(e) => { e.preventDefault(); const q = fromTemplate(k, k === 'blank' ? '새 프로젝트' : t.name); addProject(q); go(link(q.id, 'stage')) }}>
      <StagePicture p={p} className="thumb" labels={false} /><div className="meta" style={{ paddingRight: 16 }}><b>{t.name}</b><small>{t.desc}</small></div></a></div>
  )
}
function NewSheet({ onClose }: { onClose: () => void }) {
  const projects = useStore((s) => s.projects)
  const mine = Object.values(projects).filter((p) => p.template)
  const [key, setKey] = useState('worship')
  const [name, setName] = useState('')
  const [venue, setVenue] = useState('')
  const [date, setDate] = useState(today())
  const shots = useMemo(() => TEMPLATES.map((t) => ({ t, p: fromTemplate(t.key, t.name) })), [])
  const make = () => {
    const src = mine.find((p) => p.id === key)
    const title = name.trim() || src?.name || TEMPLATES.find((t) => t.key === key)!.name
    const p = { ...(src ? { ...duplicateProject(src, title), base: null } : fromTemplate(key, title)), venue, date }
    addProject(p)
    onClose()
    go(link(p.id, 'stage'))
  }
  return (
    <Sheet title="새 프로젝트" wide onClose={onClose} foot={<Btn kind="pri" onClick={make}><FilePlus2 />만들기</Btn>}>
      <Field label="이름">{(i) => <Text id={i} data-focus value={name} placeholder="예: 1월 첫째 주 예배" onValue={setName} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && make()} />}</Field>
      <div className="two">
        <Field label="장소">{(i) => <Text id={i} value={venue} onValue={setVenue} />}</Field>
        <Field label="날짜">{(i) => <input id={i} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      </div>
      <div className="field"><span className="lab">시작 구성</span>
        <div className="pick">
          {mine.map((p) => <button type="button" key={p.id} aria-pressed={key === p.id} onClick={() => setKey(p.id)}><StagePicture p={p} labels={false} /><b>{p.name}</b><small>내 템플릿</small></button>)}
          {shots.map(({ t, p }) => <button type="button" key={t.key} aria-pressed={key === t.key} onClick={() => setKey(t.key)}><StagePicture p={p} labels={false} /><b>{t.name}</b><small>{t.desc}</small></button>)}
        </div>
      </div>
    </Sheet>
  )
}
