import { josa } from '../domain/josa'
import { Plus, Settings2, Wand2 } from 'lucide-react'
import { useState } from 'react'
import { PROTOCOLS } from '../domain/catalog'
import { autoPatchIn, autoPatchOut, chName, makeBox, pad, patchChannel, patchOutput, removeBox } from '../domain/ops'
import type { Project, Stagebox } from '../domain/types'
import { edit, toast, undo } from '../store/store'
import { Btn, cx, Field, GroupTag, Num, Pick, Seg, Sheet, Text } from '../ui/common'
import { useLocalPorts } from '../ui/forms'

export function Patch({ p }: { p: Project }) {
  const [dir, setDir] = useState<'in' | 'out'>('in')
  const [cell, setCell] = useState<{ box: string; port: number } | null>(null)
  const [cfg, setCfg] = useState<string | null>(null)
  const local = useLocalPorts(p)
  const list = dir === 'in' ? p.channels.map((c, i) => ({ id: c.id, name: chName(c), g: c.group, r: c.src, tag: pad(i + 1) })) : p.outputs.map((o) => ({ id: o.id, name: chName(o), g: 'etc' as const, r: o.dest, tag: '' }))
  const free = list.filter((x) => x.r.port == null)
  const boxes = [...p.boxes.map((b) => ({ id: b.id, name: b.name, n: dir === 'in' ? b.ins : b.outs, info: [b.model, b.protocol === '미정' ? '연결 방식 미정' : b.protocol].filter(Boolean).join(' · ') })),
    { id: 'local', name: local.name ? `${local.name} 본체` : '콘솔 본체', n: dir === 'in' ? local.ins : local.outs, info: local.known ? '' : '콘솔 사양을 몰라 넉넉하게 표시했습니다' }]
  const set = (id: string, box: string, port: number | null) => edit((q) => (dir === 'in' ? patchChannel(q, id, { src: { box, port } }) : patchOutput(q, id, { dest: { box, port } })))
  const auto = (box: string, n: number) => { edit((q) => (dir === 'in' ? autoPatchIn(q, box, n) : autoPatchOut(q, box, n))); toast('빈 포트부터 순서대로 배정했습니다.', undo) }
  const conf = p.boxes.find((b) => b.id === cfg)
  const upd = (v: Partial<Stagebox>, key?: string) => edit((q) => ({ ...q, boxes: q.boxes.map((b) => (b.id === cfg ? { ...b, ...v } : b)) }), key && `${key}-${cfg}`)
  const here = cell ? list.filter((x) => x.r.box === cell.box && x.r.port === cell.port) : []
  return (
    <div className="view">
      <div className="head"><h1>Patch</h1>
        <Seg label="방향" value={dir} onValue={setDir} options={[['in', '입력'], ['out', '출력']]} />
        <Btn onClick={() => { const b = makeBox(p); edit((q) => ({ ...q, boxes: [...q.boxes, b] })); setCfg(b.id) }}><Plus />Stagebox</Btn>
      </div>
      {free.length > 0 && <div className="note stack" style={{ marginBottom: 20 }}><b>아직 배정하지 않은 {dir === 'in' ? '채널' : '출력'} {free.length}개</b><div className="row">{free.slice(0, 40).map((x) => <GroupTag key={x.id} g={x.g}>{x.tag} {x.name}</GroupTag>)}</div></div>}
      {boxes.map((b) => {
        const used = list.filter((x) => x.r.box === b.id && x.r.port != null)
        const over = used.filter((x) => x.r.port! > b.n)
        return (
          <section key={b.id}>
            <div className="boxhead"><h2>{b.name}</h2><small>{b.n}개 중 {new Set(used.map((x) => x.r.port)).size}개 사용{b.info && ` · ${b.info}`}</small><span className="grow" />
              {free.length > 0 && b.n > 0 && <Btn onClick={() => auto(b.id, b.n)}><Wand2 />자동 배정</Btn>}
              {b.id !== 'local' && <Btn onClick={() => setCfg(b.id)}><Settings2 />설정</Btn>}
            </div>
            <div className="ports">{Array.from({ length: b.n }, (_, i) => i + 1).map((port) => {
              const u = used.filter((x) => x.r.port === port)
              return <button type="button" key={port} className={cx('port', u.length > 0 && 'used', u.length > 1 && 'dup')} data-g={u[0]?.g} onClick={() => setCell({ box: b.id, port })}><span>{pad(port)}{u[0]?.tag && ` → CH ${u.map((x) => x.tag).join(', ')}`}</span><b>{u.length ? u.map((x) => x.name).join(', ') : ''}</b></button>
            })}</div>
            {over.length > 0 && <p className="err small" style={{ marginTop: 8 }}>없는 포트에 배정된 항목: {over.map((x) => `${x.name} (${x.r.port}번)`).join(', ')}</p>}
          </section>
        )
      })}
      {cell && (
        <Sheet title={`${boxes.find((b) => b.id === cell.box)?.name} ${pad(cell.port)}번`} onClose={() => setCell(null)} foot={here.length > 0 && <Btn onClick={() => { here.forEach((x) => set(x.id, cell.box, null)); setCell(null) }}>배정 해제</Btn>}>
          {!list.length && <p>{dir === 'in' ? '입력 채널' : '출력'}이 아직 없습니다.</p>}
          <div className="menu">{[...list].sort((a, b) => Number(a.r.port != null) - Number(b.r.port != null)).map((x) => (
            <button type="button" key={x.id} onClick={() => { here.filter((y) => y.id !== x.id).forEach((y) => set(y.id, cell.box, null)); set(x.id, cell.box, cell.port); setCell(null) }}>
              <GroupTag g={x.g}>{x.tag || '출력'}</GroupTag><span className="grow">{x.name}</span><small>{here.includes(x) ? '지금 이 포트' : x.r.port == null ? '미배정' : `${x.r.box === 'local' ? 'Local' : p.boxes.find((b) => b.id === x.r.box)?.name} ${pad(x.r.port)}`}</small>
            </button>))}</div>
        </Sheet>
      )}
      {conf && (
        <Sheet title="Stagebox 설정" onClose={() => setCfg(null)} foot={<><Btn onClick={() => { edit((q) => removeBox(q, conf.id)); setCfg(null); toast(`${josa(conf.name, '을/를')} 지웠습니다.`, undo) }}>삭제</Btn><Btn kind="pri" onClick={() => setCfg(null)}>완료</Btn></>}>
          <div className="two"><Field label="이름">{(i) => <Text id={i} value={conf.name} onValue={(name) => upd({ name }, 'bn')} />}</Field><Field label="모델">{(i) => <Text id={i} value={conf.model} placeholder="예: S16" onValue={(model) => upd({ model }, 'bm')} />}</Field></div>
          <div className="two"><Field label="입력 수">{(i) => <Num id={i} value={conf.ins} min={0} max={128} step={8} onValue={(v) => v != null && upd({ ins: Math.round(v) }, 'bi')} />}</Field><Field label="출력 수">{(i) => <Num id={i} value={conf.outs} min={0} max={128} step={8} onValue={(v) => v != null && upd({ outs: Math.round(v) }, 'bo')} />}</Field></div>
          <Field label="연결 방식" hint="Analog Multi는 콘솔 본체 입력을 그대로 씁니다.">{(i) => <Pick id={i} value={conf.protocol} options={PROTOCOLS} onValue={(protocol) => upd({ protocol })} />}</Field>
        </Sheet>
      )}
    </div>
  )
}
