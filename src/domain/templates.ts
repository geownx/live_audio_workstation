import { itemType } from './catalog'
import { addItem, applyDrafts, autoPatchIn, autoPatchOut, draftsFrom, newLibrary, newProject, numberBuses } from './ops'
import type { Project } from './types'

type Row = [type: string, x: number, y: number, label?: string, rot?: number, person?: string]
export interface Template { key: string; name: string; desc: string; rows: Row[]; w: number; h: number; box?: [number, number] }

export const TEMPLATES: Template[] = [
  {
    key: 'club', name: '라이브 클럽 밴드', desc: '드럼, 베이스, 기타 2, 신디, 보컬 3, Wedge, Subwoofer', w: 8, h: 5, box: [32, 16],
    rows: [
      ['riser', 4, 1.2, '드럼 단상'], ['drums', 4, 1.2], ['bamp', 2.3, 0.7], ['bass', 2.1, 1.9], ['gamp', 6, 0.7, '기타 앰프'], ['egtr', 6.1, 2.2], ['keys', 0.9, 2.4],
      ['vocal', 4, 3.3, '메인 보컬'], ['vocal', 2.5, 3.3, '코러스 1'], ['agtr', 5.5, 3.5], ['vocal', 6.6, 3.3, '코러스 2'], ['pc', 0.7, 1.3, 'MR'], ['stagebox', 7.4, 1.2],
      ['wedge', 4, 4.4, '메인 Wedge'], ['wedge', 2.4, 4.4, '왼쪽 Wedge'], ['wedge', 5.8, 4.4, '오른쪽 Wedge'], ['wedge', 5.7, 1.4, '드럼 Wedge'],
      ['pa', 0.5, 4.5, 'Main L'], ['pa', 7.5, 4.5, 'Main R'], ['sub', 1.4, 4.2, 'Sub'],
    ],
  },
  {
    key: 'concert', name: '콘서트', desc: '밴드, 관악기, 코러스 3, MR, In-Ear, Side Fill, Front Fill', w: 16, h: 10, box: [48, 24],
    rows: [
      ['riser', 8, 2, '드럼 단상'], ['drums', 8, 2], ['riser', 3.2, 2.4, '신디 단상'], ['keys', 3.2, 2.4], ['bamp', 5.6, 1.2], ['bass', 5.4, 3], ['gamp', 10.6, 1.2, '기타 앰프'], ['egtr', 10.8, 3], ['agtr', 12.4, 4.4],
      ['brass', 12.6, 2, '색소폰'], ['brass', 13.8, 2, '트럼펫'], ['vocal', 3.4, 5, '코러스 1'], ['vocal', 4.6, 5, '코러스 2'], ['vocal', 5.8, 5, '코러스 3'],
      ['vocal', 8, 7, '메인 보컬'], ['vocal', 10, 7, '게스트'], ['pc', 1, 1.2, 'MR'], ['stagebox', 15.2, 1.2],
      ['iem', 9.8, 2, '드럼 In-Ear'], ['iem', 1.6, 3, '신디 In-Ear'], ['iem', 6.7, 7, '보컬 In-Ear'], ['wedge', 8, 8.8, '메인 Wedge'], ['wedge', 4.6, 6.5, '코러스 Wedge'],
      ['side', 1, 6.4, 'Side Fill L'], ['side', 15, 6.4, 'Side Fill R'], ['fill', 6, 9.2, 'Front Fill'],
      ['pa', 0.7, 9.3, 'Main L'], ['pa', 15.3, 9.3, 'Main R'], ['sub', 2.4, 9.1, 'Sub'],
    ],
  },
  {
    key: 'musical', name: '뮤지컬·연극', desc: '무선 헤드셋 8, MR, 효과음, Side Fill', w: 12, h: 8, box: [32, 16],
    rows: [
      ...[[3, 3], [5, 2.4], [7, 2.4], [9, 3], [3.6, 5], [5.2, 5.4], [6.8, 5.4], [8.4, 5]].map(([x, y], i): Row => ['actor', x, y, `배우 ${i + 1}`]),
      ['pc', 0.8, 0.8, 'MR'], ['pc', 0.8, 2, '효과음'], ['stagebox', 11.3, 0.8], ['side', 0.8, 4.4, 'Side Fill L'], ['side', 11.2, 4.4, 'Side Fill R'],
      ['fill', 6, 7, 'Front Fill'], ['pa', 0.6, 7.3, 'Main L'], ['pa', 11.4, 7.3, 'Main R'], ['sub', 1.9, 7.1, 'Sub'],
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
    key: 'talk', name: '강연·행사', desc: '연단, 사회자, 무선 마이크, 영상 소리', w: 8, h: 4,
    rows: [['podium', 3.4, 1.8], ['speaker', 4.9, 2.2, '강연자'], ['speaker', 6.4, 2.2, '사회자'], ['pc', 1.2, 1.2, '영상 소리'], ['wedge', 4, 3.4], ['pa', 0.5, 3.5, 'Main L'], ['pa', 7.5, 3.5, 'Main R']],
  },
  {
    key: 'worship', name: '예배 밴드', desc: '드럼, 베이스, 일렉, 통기타, 신디, 보컬 3, Monitor', w: 11, h: 7, box: [32, 16],
    rows: [
      ['riser', 5.5, 1.5, '드럼 단상'], ['drums', 5.5, 1.5], ['bass', 3.4, 2.2], ['bamp', 3.2, 1.1], ['egtr', 8.3, 3.4], ['keys', 1.8, 3.6, undefined, 0], ['agtr', 4.1, 5],
      ['vocal', 5.5, 5.2, '인도자'], ['vocal', 7, 5.1, '싱어 1'], ['vocal', 8.2, 5.1, '싱어 2'], ['pc', 1, 2.2, 'MR'],
      ['stagebox', 10.3, 1.2], ['wedge', 5.5, 6.3, '인도자 Wedge'], ['wedge', 7.6, 6.3, '싱어 Wedge'], ['iem', 7.2, 1.2, '드럼 In-Ear'], ['iem', 9.2, 2.7, '일렉 In-Ear'],
      ['pa', 0.6, 6.4, 'Main L'], ['pa', 10.4, 6.4, 'Main R'],
    ],
  },
  { key: 'blank', name: '빈 무대', desc: '무대 크기만 정하고 처음부터', w: 10, h: 6, rows: [] },
]
const PAIRS: [string, string, string][] = [['Main L', 'Main R', 'Main'], ['Side Fill L', 'Side Fill R', 'Side Fill']]

export function fromTemplate(key: string, name: string): Project {
  const t = TEMPLATES.find((x) => x.key === key) ?? TEMPLATES.at(-1)!
  let p = newProject(name)
  p.stage = { ...p.stage, width: t.w, height: t.h }
  for (const [type, x, y, label, rot, person] of t.rows) {
    const r = addItem(p, type, x, y)
    p = { ...r.project, items: r.project.items.map((i) => (i.id === r.item.id ? { ...i, label: label ?? r.item.label, rot: rot ?? 0, person: person ?? '' } : i)) }
  }
  if (!t.rows.length) return p
  if (t.box) p = { ...p, boxes: p.boxes.map((b) => ({ ...b, ins: t.box![0], outs: t.box![1] })) }
  p = applyDrafts(p, draftsFrom(p), newLibrary().gear)
  // 좌우로 나눠 놓은 스피커는 Stereo 한 쌍으로 묶는다
  for (const [a, b, name] of PAIRS) {
    const l = p.outputs.find((o) => o.name === a), r = p.outputs.find((o) => o.name === b)
    if (l && r) p = { ...p, outputs: p.outputs.filter((o) => o !== r).flatMap((o) => (o === l ? [{ ...l, name, pair: name, side: 'L' as const }, { ...r, name, pair: name, side: 'R' as const }] : [o])) }
  }
  // Stereo는 홀수 Bus에서 시작하도록 앞에 둔다
  const rank = (o: Project['outputs'][number]) => ['main', 'sub', 'matrix', 'mix'].indexOf(o.kind) * 2 + (o.pair ? 0 : 1)
  p = numberBuses({ ...p, outputs: [...p.outputs].sort((a, b) => rank(a) - rank(b)).map((o) => ({ ...o, bus: null })) })
  const box = p.boxes[0]
  p = box ? autoPatchOut(autoPatchIn(p, box.id, box.ins), box.id, box.outs) : autoPatchOut(autoPatchIn(p, 'local', 16), 'local', 8)
  return p
}
export const isUnder = (type: string) => !!itemType(type).under
