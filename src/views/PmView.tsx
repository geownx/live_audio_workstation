import { Drum, Eraser, SlidersVertical, Wand2 } from 'lucide-react'
import { findConsole } from '../domain/consoles'
import { itemType } from '../domain/catalog'
import { pad } from '../domain/ops'
import { autoSlots, drumBus, DRUMS, isX32, PM, PM_KEYS, pmLeft, pmRoute, pmSlots, pmUsed, setSlot, TAPS } from '../domain/pmix'
import type { Pm, PmKey, Project } from '../domain/types'
import { edit, toast, undo, useStore } from '../store/store'
import { Btn, cx, Empty, Field, Pick, Seg } from '../ui/common'
import { go, link } from '../ui/route'
import { openPush } from '../x32/Console'

const put = (pm: Partial<Pm>) => edit((q) => ({ ...q, pm: { ...q.pm, ...pm } }))
const choose = (k: PmKey) => put({ system: k, size: PM[k].sizes.includes(16) ? 16 : PM[k].sizes[0] })
/** P16, Aviom처럼 연주자가 직접 섞는 Personal Mixer로 보낼 채널을 정한다 */
export function PmView({ p }: { p: Project }) {
  const con = findConsole(useStore((s) => s.lib), p.consoleId)
  const { system, size } = p.pm
  if (!system) return (
    <Empty title="어떤 Personal Mixer를 쓰시나요?"><p>연주자가 자기 소리를 직접 섞는 장비입니다. 고르면 보낼 채널을 정하고 채널표를 인쇄할 수 있습니다.</p>
      <div className="row" style={{ justifyContent: 'center' }}>{PM_KEYS.map((k) => <Btn key={k} kind={k === 'p16' ? 'pri' : undefined} onClick={() => choose(k)}>{PM[k].name}</Btn>)}</div></Empty>
  )
  const sys = PM[system], slots = pmSlots(p), used = pmUsed(p), left = pmLeft(p), route = pmRoute(system, con)
  const units = p.items.filter((i) => itemType(i.type).pm).length
  const drums = p.channels.filter((c) => c.group === 'drum').length
  const over = p.channels.length > size
  const fill = (q: Project | null, text: string) => { if (!q) return toast('비어 있는 Bus 한 쌍이 없어서 드럼을 묶을 수 없습니다.'); edit(() => q); toast(text, undo) }
  return (
    <div className="pm">
      <section className="stack">
        <div className="row">
          <Btn kind={used ? undefined : 'pri'} disabled={!p.channels.length} onClick={() => fill({ ...p, pm: { ...p.pm, slots: autoSlots(p) } }, over ? '중요한 채널부터 채웠습니다.' : '채널을 순서대로 채웠습니다.')}><Wand2 />자동으로 채우기</Btn>
          {drums > 2 && over && <Btn onClick={() => fill(drumBus(p), '드럼을 Stereo Bus 하나로 묶어 1·2번에 넣었습니다.')}><Drum />드럼 묶어서 채우기</Btn>}
          {used > 0 && <Btn onClick={() => { put({ slots: [] }); toast('모두 비웠습니다.', undo) }}><Eraser />비우기</Btn>}
        </div>
        {!p.channels.length && <p className="small">입력 채널을 먼저 만들면 여기서 고를 수 있습니다.</p>}
        <ol className="pmslots">{slots.map((s, k) => (
          <li key={k} className={cx(!s && 'none')} data-g={s?.group}>
            <b>{pad(k + 1)}</b>
            <select aria-label={`${sys.net} ${k + 1}번`} value={s?.key ?? ''} onChange={(e) => { const v = e.target.value || null; edit((q) => setSlot(q, k, v)) }}>
              <option value="">비움</option>
              <optgroup label="채널">{p.channels.map((c, n) => <option key={c.id} value={`ch:${c.id}`}>{pad(n + 1)} {c.name || '이름 없음'}{c.side ? ` ${c.side}` : ''}</option>)}</optgroup>
              {p.outputs.length > 0 && <optgroup label="Main·Bus·Matrix">{p.outputs.filter((o) => o.kind !== 'sub').map((o) => <option key={o.id} value={`ou:${o.id}`}>{o.name || '이름 없음'}{o.side ? ` ${o.side}` : ''} ({o.kind === 'main' ? 'Main' : `${o.kind === 'mix' ? 'Bus' : 'Matrix'} ${o.bus ?? '?'}`})</option>)}</optgroup>}
            </select>
          </li>))}</ol>
        {slots.some((s) => s?.name.startsWith(DRUMS)) && <p className="small">드럼끼리의 균형은 'Monitor Mix' 탭의 '{DRUMS}' 칸에서 맞춥니다. X32로 보내면 같이 들어갑니다.</p>}
        {used > 0 && left.length > 0 && <p className="warn small">안 들어간 채널: {left.join(', ')}</p>}
      </section>
      <aside className="stack">
        <Field label="장비">{(id) => <Pick id={id} value={system} options={Object.fromEntries(PM_KEYS.map((k) => [k, PM[k].name])) as Record<PmKey, string>} onValue={choose} />}</Field>
        {sys.sizes.length > 1 && <Field label="보내는 채널 수">{(id) => <select id={id} value={size} onChange={(e) => put({ size: Number(e.target.value) })}>{sys.sizes.map((n) => <option key={n} value={n}>{n}개</option>)}</select>}</Field>}
        <div><b>연결</b><p className="small">{route.text}</p></div>
        {con && !route.direct && ['p16', 'aviom', 'etc'].includes(system) && <div className="field"><span className="lab">콘솔에서 보내는 방법</span><Seg label="콘솔에서 보내는 방법" value={p.pm.via} onValue={(via) => put({ via })} options={[['net', 'Digital'], ['analog', 'Analog 출력']]} /></div>}
        <div><b>대수</b><p className="small">{units ? `배치도에 ${units}대가 있습니다.${sys.hub ? ` ${sys.hub.name}에 모두 꽂으려면 ${Math.ceil(units / sys.hub.ports)}대가 필요합니다.` : ''}` : `배치도에서 '${sys.unit}'을 연주자 옆에 놓으면 대수와 랜선 수를 셉니다.`}</p></div>
        {system === 'p16' && (!con || isX32(con)) && <>
          <Field label="X32 신호 위치">{(id) => <select id={id} value={p.pm.tap} onChange={(e) => put({ tap: Number(e.target.value) })}>{TAPS.map((t, n) => <option key={t} value={n}>{t}{n === 7 ? ' (추천)' : ''}</option>)}</select>}</Field>
          <p className="small">{p.pm.tap === 8 ? '콘솔 Fader를 움직이면 연주자 소리도 같이 바뀝니다. Monitor로는 보통 쓰지 않습니다.' : `콘솔 Fader를 움직여도 연주자 소리는 그대로입니다. ${p.pm.tap % 2 ? 'Mute하면 연주자에게도 안 들립니다.' : 'Mute해도 연주자에게는 계속 들립니다.'}`}</p>
          <Btn kind={used ? 'pri' : undefined} disabled={!used} onClick={() => { openPush('P16'); go(link(p.id, 'x32')) }}><SlidersVertical />X32로 보내기</Btn>
        </>}
        <ul className="small pmnotes">{sys.notes.map((n) => <li key={n}>{n}</li>)}<li>채널별 음량은 연주자가 자기 기기에서 조절합니다. 이 앱에서는 바꿀 수 없습니다.</li><li>채널표는 '문서'에서 인쇄합니다.</li></ul>
      </aside>
    </div>
  )
}
