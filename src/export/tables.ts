import { packingList } from '../domain/checks'
import { SPEC_FIELDS, SPEC_STATUS, type ConsoleModel } from '../domain/consoles'
import { GROUPS, OUT_KINDS, OUT_USES, PHANTOMS } from '../domain/catalog'
import { chName, pad, portLabel } from '../domain/ops'
import { PM, pmSlots } from '../domain/pmix'
import { cueName, CUE_KINDS, lenText, starts } from '../domain/run'
import type { Project } from '../domain/types'

export type Cell = string | number
export type TableKey = 'in' | 'out' | 'mix' | 'pm' | 'patch' | 'songs' | 'pack' | 'console'
export interface Table { key: TableKey; title: string; cols: string[]; rows: Cell[][] }
export const LEVEL_NAMES = ['', '작게', '보통', '크게']
const head = <T extends { side: string | null }>(l: T[]) => l.filter((x) => x.side !== 'R')
const both = (x: { name: string }) => x.name || '이름 없음'

/** 화면, 인쇄, CSV, 엑셀이 모두 이 표를 쓴다. 그래서 문서마다 내용이 다를 수 없다. */
export function tables(p: Project, con: ConsoleModel | null = null): Table[] {
  const mixes = head(p.outputs.filter((o) => o.kind === 'mix'))
  const at = starts(p.songs, p.startAt)
  const list: Table[] = [
    { key: 'in', title: '입력 리스트', cols: ['번호', '이름', '종류', '마이크·DI', '48V', '포트', 'DCA', 'Main', '스탠드', '메모'],
      rows: p.channels.map((c, i) => [i + 1, chName(c), GROUPS[c.group], c.mic, PHANTOMS[c.phantom], portLabel(p, c.src), c.dcas.join(', '), c.main ? '보냄' : '안 보냄', c.stand, c.notes]) },
    { key: 'out', title: '출력 리스트', cols: ['이름', '용도', 'Bus', '포트', '메모'],
      rows: p.outputs.map((o) => [chName(o), OUT_USES[o.use], OUT_KINDS[o.kind] + (o.bus ? ` ${o.bus}` : ''), portLabel(p, o.dest), o.notes]) },
    { key: 'mix', title: 'Monitor Mix', cols: ['채널', ...mixes.map(both)],
      rows: mixes.length ? head(p.channels).map((c) => [both(c), ...mixes.map((o) => LEVEL_NAMES[p.mix[o.id]?.[c.id] ?? 0])]) : [] },
    { key: 'pm', title: p.pm.system ? `${PM[p.pm.system].name} 채널표` : '', cols: ['번호', '이름', '콘솔에서'],
      rows: p.pm.system && pmSlots(p).some(Boolean) ? pmSlots(p).map((s, k) => [k + 1, s?.name ?? '', s?.from ?? '']) : [] },
    { key: 'patch', title: 'Patch 표', cols: ['위치', '단자', '방향', '연결된 것'],
      rows: [...p.boxes.map((b) => [b.id, b.name] as const), ['local', '콘솔 본체'] as const].flatMap(([id, name]) => [
        ...p.channels.map((c, i) => ({ c, i })).filter(({ c }) => c.src.box === id && c.src.port != null).sort((a, b) => a.c.src.port! - b.c.src.port!).map(({ c, i }): Cell[] => [name, c.src.port!, '입력', `CH ${pad(i + 1)} ${chName(c)}`]),
        ...p.outputs.filter((o) => o.dest.box === id && o.dest.port != null).sort((a, b) => a.dest.port! - b.dest.port!).map((o): Cell[] => [name, o.dest.port!, '출력', chName(o)]),
      ]) },
    { key: 'songs', title: 'Cue Sheet', cols: ['순서', '시작 예정', '종류', '제목', '길이', '키', 'BPM', '담당', '안 쓰는 채널', '메모'],
      rows: p.songs.map((s, i) => [i + 1, at[i] ?? '', CUE_KINDS[s.kind], cueName(s), s.sec == null ? '' : lenText(s.sec), s.key, s.bpm ?? '', s.lead, head(p.channels).filter((c) => s.off.includes(c.id)).map(both).join(', '), s.notes]) },
    { key: 'console', title: con ? `${con.maker} ${con.model} 사양` : '', cols: ['항목', '값', '확인', '참고'],
      rows: con ? [...SPEC_FIELDS.map(([k, name]) => { const s = con.specs[k]; return [name, s.v ?? '미확인', SPEC_STATUS[s.v == null ? 'unknown' : s.s], s.note ?? ''] }), ...con.sources.map((s) => ['출처', s.title, con.checked, s.url])] : [] },
    { key: 'pack', title: '준비물', cols: ['종류', '이름', '수량', '챙김'], rows: packingList(p).map((r) => [r.group, r.name, r.n, p.packed[r.key] ? '✓' : '']) },
  ]
  return list.filter((t) => t.rows.length)
}

/** 엑셀에서 수식으로 실행될 수 있는 글자는 앞에 작은따옴표를 붙인다. */
const safe = (s: string) => (/^[=+@\t\r]/.test(s) || /^-\D/.test(s) ? `'${s}` : s)
export const toCsv = (t: Pick<Table, 'cols' | 'rows'>): string =>
  '\ufeff' + [t.cols, ...t.rows].map((r) => r.map((c) => { const s = typeof c === 'number' ? String(c) : safe(c); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }).join(',')).join('\r\n')
