import { Siren } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Btn, Toggle } from '../ui/common'
import { useInfo, useNum, useVal } from './client'
import { BLOCKS } from './params'
import { ROUTE, sourceName } from './project'
import { bypassRack, cardLabel, connectRack, rackBlocks, setAuto, useRack } from './rack'

/** 앱 어느 화면에서든 맨 위에 보인다. SuperRack을 거치는 동안만 나타난다. */
export function RackBar() {
  const { status, bus } = useInfo()
  const on = useNum(ROUTE)
  const r = useRack()
  const live = status !== 'off' && bus == null && (on === 1 || r.bypassed)
  useEffect(() => {
    if (!live || !on) return
    const f = (e: KeyboardEvent) => { if (e.key === 'F9') { e.preventDefault(); void bypassRack() } }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [live, on])
  if (!live || !rackBlocks().length) return null
  if (!on) return <div className="rackbar"><span className="grow"><b>SuperRack을 뺐습니다.</b> 원래 소리로 나가고 있습니다.</span><Btn disabled={r.busy || status !== 'on'} onClick={() => void connectRack(rackBlocks())}>SuperRack 다시 연결</Btn></div>
  return (
    <div className={`rackbar ${r.silent ? 'dead' : ''}`} role={r.silent ? 'alert' : undefined}>
      <span className="grow">{r.silent ? <><b>SuperRack에서 소리가 오지 않습니다.</b> 비상 버튼을 누르면 원래 소리로 나갑니다.</> : <><b>SuperRack 사용 중</b> <small>CH {rackBlocks().map((k) => BLOCKS[k]).join(', ')}</small></>}</span>
      <button type="button" className="sos" onClick={() => void bypassRack()}><Siren />비상: 원래 소리로 <kbd>F9</kbd></button>
    </div>
  )
}

export function RackView() {
  const { status } = useInfo()
  const on = useNum(ROUTE)
  const r = useRack()
  const [pick, setPick] = useState<number[]>(() => rackBlocks())
  useEffect(() => { setPick((p) => (p.length ? p : rackBlocks().length ? rackBlocks() : [0, 1])) }, [status])
  const same = rackBlocks().join() === pick.join()
  return (
    <div className="view"><div className="narrow stack">
      <div className="head" style={{ margin: 0 }}><h1>SuperRack</h1></div>
      <p>콘솔 확장 카드(X-USB, X-LIVE, X-WSG 등)에 연결한 컴퓨터의 SuperRack으로 채널을 보내고 다시 받습니다. 원래 경로는 그대로 남겨 두어서 언제든 한 번에 돌아올 수 있습니다.</p>
      <div className="field"><span className="lab">SuperRack을 거칠 채널</span>
        <div className="blocks">{BLOCKS.map((b, k) => <BlockBtn key={b} k={k} on={pick.includes(k)} live={!!on && rackBlocks().includes(k)} onClick={() => setPick(pick.includes(k) ? pick.filter((x) => x !== k) : [...pick, k].sort())} />)}</div>
        <small>드럼처럼 같이 울리는 채널은 한꺼번에 보내세요. 일부만 보내면 지연 차이로 소리가 얇아질 수 있습니다.</small></div>
      <div className="row">
        {on === 1 ? <>
          <button type="button" className="sos big" onClick={() => void bypassRack()}><Siren />비상: 원래 소리로</button>
          {!same && pick.length > 0 && <Btn disabled={r.busy} onClick={() => void connectRack(pick)}>고른 채널로 다시 연결</Btn>}
        </> : <Btn kind="pri" disabled={!pick.length || r.busy || status !== 'on'} onClick={() => void connectRack(pick)}>{r.busy ? '연결 중…' : 'SuperRack 연결'}</Btn>}
      </div>
      <Toggle on={r.auto} onValue={setAuto}>소리가 끊기면 자동으로 원래 소리로 돌리기</Toggle>
      <small>SuperRack을 거치는 모든 채널이 0.6초 넘게 완전히 무음이면 끊긴 것으로 봅니다. 켜기 전에 리허설에서 한 번 시험해 보세요.</small>
      <div className="note stack">
        <b>연결 순서</b>
        <ol><li>SuperRack의 오디오 장치를 콘솔 카드로 고르고 Sample Rate를 콘솔과 맞춥니다.</li><li>Rack 입력과 출력을 같은 번호로 연결합니다(1번 Rack은 입력 1, 출력 1).</li><li>스피커를 줄인 상태에서 위의 연결 버튼을 누르고 소리를 확인한 뒤 올립니다.</li></ol>
        <b>꼭 알아두세요</b>
        <ul><li>이 앱과 SuperRack을 <b>서로 다른 컴퓨터</b>에서 켜세요. 한 컴퓨터가 멈추면 비상 버튼도 같이 멈춥니다.</li><li>앱까지 멈췄다면 콘솔의 ROUTING 화면에서 입력 경로를 직접 되돌려야 합니다. 예배 전에 한 번 연습해 두세요.</li><li>Plugin 설정은 SuperRack에서 바꿉니다. SuperRack에는 공개된 원격 조작 방법이 없어 이 앱은 경로만 전환합니다.</li></ul>
      </div>
    </div></div>
  )
}
function BlockBtn({ k, on, live, onClick }: { k: number; on: boolean; live: boolean; onClick: () => void }) {
  useVal(`/config/routing/IN/${BLOCKS[k]}`)
  return <button type="button" className="blockbtn" aria-pressed={on} onClick={onClick}><b>CH {BLOCKS[k]}</b><small>{sourceName(k * 8 + 1).replace(/\d+$/, '')}→ {cardLabel(k)}</small>{live && <small>지금 거치는 중</small>}</button>
}
