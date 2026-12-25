import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { fromTemplate } from '../src/domain/templates'
import { tables, toCsv } from '../src/export/tables'
import { colName, toXlsx } from '../src/export/xlsx'

const p = fromTemplate('worship', '시험')
describe('내보내기', () => {
  it('표는 프로젝트 내용과 같다', () => {
    const t = tables(p)
    expect(t.find((x) => x.key === 'in')!.rows).toHaveLength(p.channels.length)
    expect(t.every((x) => x.rows.every((r) => r.length === x.cols.length))).toBe(true)
    expect(t.find((x) => x.key === 'patch')!.rows).toHaveLength(p.channels.filter((c) => c.src.port != null).length + p.outputs.filter((o) => o.dest.port != null).length)
  })
  it('CSV는 엑셀에서 한글이 깨지지 않고 수식이 실행되지 않는다', () => {
    const c = toCsv({ key: 'in', title: 't', cols: ['이름', '값'], rows: [['=1+1', -3], ['가,나 "다"', '-A'], ['줄\n바꿈', '-3']] })
    expect(c.charCodeAt(0)).toBe(0xfeff)
    expect(c.slice(1).split('\r\n')).toEqual(['이름,값', "'=1+1,-3", `"가,나 ""다""",'-A`, '"줄\n바꿈",-3'])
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
