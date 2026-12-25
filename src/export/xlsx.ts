import { strToU8, zipSync } from 'fflate'
import type { Table } from './tables'

const NS = 'http://schemas.openxmlformats.org'
const MAIN = `${NS}/spreadsheetml/2006/main`
const REL = `${NS}/officeDocument/2006/relationships`
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const esc = (s: string) =>
  [...s].filter((c) => c >= ' ' || c === '\n' || c === '\t').join('').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const colName = (n: number): string => (n < 26 ? '' : colName(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26))
/** 한글은 두 칸으로 센다 */
const width = (v: string | number) => [...String(v)].reduce((a, c) => a + (c > '\u2fff' ? 2 : 1), 0)

function sheet(t: Table): string {
  const cell = (v: string | number, r: number, c: number) => {
    const at = `r="${colName(c)}${r}"${r === 1 ? ' s="1"' : ''}`
    if (typeof v === 'number') return `<c ${at}><v>${v}</v></c>`
    return v ? `<c ${at} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>` : ''
  }
  const w = t.cols.map((c, i) => Math.min(44, Math.max(width(c), ...t.rows.map((r) => width(r[i] ?? ''))) + 3))
  const cols = w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')
  const rows = [t.cols, ...t.rows].map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i + 1, c)).join('')}</row>`).join('')
  const pane = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
  return `${X}<worksheet xmlns="${MAIN}">${pane}<cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`
}
const FONT = (b: string) => `<font>${b}<sz val="11"/><name val="맑은 고딕"/></font>`
const XF = (font: number) => `<xf numFmtId="0" fontId="${font}" fillId="0" borderId="0" xfId="0"${font ? ' applyFont="1"' : ''}/>`

/** 표마다 시트 하나인 엑셀 파일. 첫 줄은 굵게, 스크롤해도 고정된다. */
export function toXlsx(list: Table[]): Uint8Array<ArrayBuffer> {
  const each = (f: (n: number, t: Table) => string) => list.map((t, i) => f(i + 1, t)).join('')
  const f: Record<string, string> = {
    '[Content_Types].xml': `${X}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}</Types>`,
    '_rels/.rels': `${X}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${X}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${each((n, t) => `<sheet name="${esc(t.title)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${X}<Relationships xmlns="${NS}/package/2006/relationships">${each((n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${list.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${X}<styleSheet xmlns="${MAIN}"><fonts count="2">${FONT('')}${FONT('<b/>')}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2">${XF(0)}${XF(1)}</cellXfs></styleSheet>`,
  }
  list.forEach((t, i) => { f[`xl/worksheets/sheet${i + 1}.xml`] = sheet(t) })
  return zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)]))) as Uint8Array<ArrayBuffer>
}
