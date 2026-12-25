import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { CONSOLES, SPEC_FIELDS } from '../src/domain/consoles'
import { fromTemplate } from '../src/domain/templates'
import { tables, toCsv } from '../src/export/tables'
import { colName, toXlsx } from '../src/export/xlsx'

const p = fromTemplate('worship', '시험')
const t0 = tables(p)
describe('내보내기', () => {
  it('표는 프로젝트 내용과 같다', () => {
    const t = tables(p)
    expect(t.find((x) => x.key === 'in')!.rows).toHaveLength(p.channels.length)
    expect(t.every((x) => x.rows.every((r) => r.length === x.cols.length))).toBe(true)
    expect(t.find((x) => x.key === 'patch')!.rows).toHaveLength(p.channels.filter((c) => c.src.port != null).length + p.outputs.filter((o) => o.dest.port != null).length)
  })
  it('CSV는 엑셀에서 한글이 깨지지 않고 수식이 실행되지 않는다', () => {
    const c = toCsv({ cols: ['이름', '값'], rows: [['=1+1', -3], ['가,나 "다"', '-A'], ['줄\n바꿈', '-3']] })
    expect(c.charCodeAt(0)).toBe(0xfeff)
    expect(c.slice(1).split('\r\n')).toEqual(['이름,값', "'=1+1,-3", `"가,나 ""다""",'-A`, '"줄\n바꿈",-3'])
  })
  it('콘솔 사양표: 모르는 값은 미확인으로, 출처와 함께', () => {
    expect(t0.some((x) => x.key === 'console')).toBe(false)
    const con = CONSOLES[0], t = tables(p, con).find((x) => x.key === 'console')!
    expect(t.title).toBe(`${con.maker} ${con.model} 사양`); expect(t.rows).toHaveLength(SPEC_FIELDS.length + con.sources.length)
    const none = SPEC_FIELDS.filter(([k]) => con.specs[k].v == null).length
    expect(t.rows.filter((r) => r[1] === '미확인' && r[2] === '미확인')).toHaveLength(none); expect(t.rows.every((r) => r.length === 4)).toBe(true)
  })
  it('엑셀 파일은 표마다 시트를 만들고 특수문자를 지킨다', () => {
    const t = tables({ ...p, channels: p.channels.map((c, i) => (i ? c : { ...c, notes: '<a & "b">\u0001' })) })
    const z = unzipSync(toXlsx(t))
    expect(Object.keys(z).filter((k) => k.startsWith('xl/worksheets/'))).toHaveLength(t.length)
    const s = strFromU8(z['xl/worksheets/sheet1.xml'])
    expect(s).toContain('&lt;a &amp; &quot;b&quot;&gt;'); expect(s).not.toContain('\u0001'); expect(s).toContain('<v>1</v>')
    expect([0, 25, 26, 27, 701, 702].map(colName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA'])
  })
})
