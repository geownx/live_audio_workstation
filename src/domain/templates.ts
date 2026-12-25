import { itemType } from './catalog'
import { addItem, applyDrafts, autoPatchIn, autoPatchOut, draftsFrom, newLibrary, newProject } from './ops'
import type { Project } from './types'

type Row = [type: string, x: number, y: number, label?: string, rot?: number, person?: string]
export interface Template { key: string; name: string; desc: string; rows: Row[]; w: number; h: number; box?: [number, number] }

export const TEMPLATES: Template[] = [
  {
    key: 'worship', name: '예배 밴드', desc: '드럼, 베이스, 일렉, 통기타, 신디, 보컬 3, Monitor', w: 11, h: 7, box: [32, 16],
    rows: [
      ['riser', 5.5, 1.5, '드럼 단상'], ['drums', 5.5, 1.5], ['bass', 3.4, 2.2], ['bamp', 3.2, 1.1], ['egtr', 8.3, 3.4], ['keys', 1.8, 3.6, undefined, 0], ['agtr', 4.1, 5],
      ['vocal', 5.5, 5.2, '인도자'], ['vocal', 7, 5.1, '싱어 1'], ['vocal', 8.2, 5.1, '싱어 2'], ['pc', 1, 2.2, 'MR'],
      ['stagebox', 10.3, 1.2], ['wedge', 5.5, 6.3, '인도자 Wedge'], ['wedge', 7.6, 6.3, '싱어 Wedge'], ['iem', 7.2, 1.2, '드럼 In-Ear'], ['iem', 9.2, 2.7, '일렉 In-Ear'],
      ['pa', 0.6, 6.4, 'Main L'], ['pa', 10.4, 6.4, 'Main R'],
    ],
  },
  {
    key: 'acoustic', name: '어쿠스틱', desc: '통기타, 신디, 카혼, 보컬 2', w: 7, h: 4.5, box: [16, 8],
    rows: [
      ['agtr', 2.4, 2.6], ['keys', 1.2, 1.6], ['cajon', 5.2, 1.7], ['vocal', 3.6, 2.9, '보컬 1'], ['vocal', 4.8, 2.9, '보컬 2'],
      ['wedge', 3, 3.8, 'Wedge 1'], ['wedge', 4.6, 3.8, 'Wedge 2'], ['stagebox', 6.4, 0.7], ['pa', 0.5, 4, 'Main L'], ['pa', 6.5, 4, 'Main R'],
    ],
  },
  {
    key: 'talk', name: '강연·설교', desc: '강대상, 무선 마이크, 영상 소리', w: 8, h: 4,
    rows: [['podium', 4, 2], ['speaker', 5.4, 2.4, '강연자'], ['pc', 1.2, 1.2, '영상 소리'], ['wedge', 4, 3.4], ['pa', 0.5, 3.5, 'Main L'], ['pa', 7.5, 3.5, 'Main R']],
  },
  { key: 'blank', name: '빈 무대', desc: '무대 크기만 정하고 처음부터', w: 10, h: 6, rows: [] },
]

export function fromTemplate(key: string, name: string): Project {
  const t = TEMPLATES.find((x) => x.key === key) ?? TEMPLATES[3]
  let p = newProject(name)
  p.stage = { ...p.stage, width: t.w, height: t.h }
  for (const [type, x, y, label, rot, person] of t.rows) {
    const r = addItem(p, type, x, y)
    p = { ...r.project, items: r.project.items.map((i) => (i.id === r.item.id ? { ...i, label: label ?? r.item.label, rot: rot ?? 0, person: person ?? '' } : i)) }
  }
  if (!t.rows.length) return p
  if (t.box) p = { ...p, boxes: p.boxes.map((b) => ({ ...b, ins: t.box![0], outs: t.box![1] })) }
  p = applyDrafts(p, draftsFrom(p), newLibrary().gear)
  // Main 스피커 두 대는 Stereo 한 쌍으로 묶는다
  const [l, r] = ['Main L', 'Main R'].map((n) => p.outputs.find((o) => o.name === n))
  if (l && r) {
    const main = [{ ...l, name: 'Main', pair: 'main', side: 'L' as const }, { ...r, name: 'Main', pair: 'main', side: 'R' as const }]
    p = { ...p, outputs: [...main, ...p.outputs.filter((o) => o !== l && o !== r)] }
  }
  const box = p.boxes[0]
  p = box ? autoPatchOut(autoPatchIn(p, box.id, box.ins), box.id, box.outs) : autoPatchOut(autoPatchIn(p, 'local', 16), 'local', 8)
  return p
}
export const isUnder = (type: string) => !!itemType(type).under
