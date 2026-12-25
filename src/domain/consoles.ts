import type { Library } from './types'

// 규칙: 확인하지 못한 값은 0이나 추정치로 채우지 않고 v: null(미확인)로 둔다.
// official = 제조사 공식 도메인의 페이지·매뉴얼, copy = 공식 문서 사본이나 판매처 표기
export type SpecStatus = 'official' | 'copy' | 'user' | 'unknown'
export interface Spec {
  v: string | null
  s: SpecStatus
  note?: string
}
export const SPEC_STATUS: Record<SpecStatus, string> = {
  official: '공식', copy: '사본·판매처', user: '직접 수정', unknown: '미확인',
}

export const SPEC_FIELDS = [
  ['inputCh', '내부 입력 채널', '입력'],
  ['localIn', '본체 마이크 입력', '입력'],
  ['auxIn', '본체 라인·AUX 입력', '입력'],
  ['localOut', '본체 XLR 출력', '출력'],
  ['auxOut', '본체 라인·AUX 출력', '출력'],
  ['mix', 'Mix Bus', 'Bus'],
  ['matrix', 'Matrix', 'Bus'],
  ['main', 'Main Bus', 'Bus'],
  ['dca', 'DCA', '제어'],
  ['mute', 'Mute 그룹', '제어'],
  ['protocols', 'Digital 연결', '연결'],
  ['slot', '확장 Slot', '연결'],
] as const
export type SpecKey = (typeof SPEC_FIELDS)[number][0]

export interface ConsoleModel {
  id: string
  maker: string
  model: string
  status: string // 판매 상태
  specs: Record<SpecKey, Spec>
  sources: { title: string; url: string }[]
  checked: string
  custom?: boolean
}

const o = (v: string | number, note?: string): Spec => ({ v: String(v), s: 'official', note })
const c = (v: string | number, note?: string): Spec => ({ v: String(v), s: 'copy', note })
const none: Spec = { v: null, s: 'unknown' }
const CHECKED = '2026-12-25'

const x32 = (id: string, model: string, url: string, localIn: Spec, localOut: Spec): ConsoleModel => ({
  id, maker: 'Behringer', model, status: '미확인',
  specs: {
    inputCh: o(40, '입력 32 + AUX·FX Return 8'), localIn, auxIn: none, localOut, auxOut: none,
    mix: c(16, '공식 표기는 25Bus(Mix 16 + Matrix 6 + Main 3)'), matrix: c(6, '공식 표기는 25Bus'), main: c('L/R/C'),
    dca: c(8), mute: c(6), protocols: o('AES50', 'AES50 2포트'), slot: none,
  },
  sources: [{ title: `Behringer ${model} 제품 페이지`, url }], checked: CHECKED,
})

const tf = (id: string, model: string, ch: Spec, localIn: number): ConsoleModel => ({
  id, maker: 'Yamaha', model, status: '미확인',
  specs: {
    inputCh: ch, localIn: o(localIn, 'XLR/TRS Combo'), auxIn: o('2 Stereo', 'RCA'), localOut: o(16, 'XLR'), auxOut: none,
    mix: o('20', 'AUX: Mono 8 + Stereo 6'), matrix: none, main: o('Stereo 1 + Sub 1'), dca: o(8), mute: none,
    protocols: o('Dante', 'NY64-D 카드 필요 (64 입력 / 64 출력)'), slot: o(1, 'NY64-D'),
  },
  sources: [{ title: 'Yamaha TF 시리즈 사양', url: 'https://usa.yamaha.com/products/proaudio/mixers/tf/specs.html' }], checked: CHECKED,
})

const ql = (id: string, model: string, ch: string, localIn: number, localOut: number, dante: string): ConsoleModel => ({
  id, maker: 'Yamaha', model, status: '단종',
  specs: {
    inputCh: o(ch.split('+')[0].trim(), ch), localIn: o(localIn), auxIn: none, localOut: o(localOut, 'OMNI OUT'), auxOut: none,
    mix: o(16), matrix: o(8, '입력에서 Matrix로 바로 보내기 가능'), main: none, dca: o(16), mute: o(8),
    protocols: o('Dante', dante), slot: none,
  },
  sources: [
    { title: 'Yamaha QL 시리즈 사양', url: 'https://usa.yamaha.com/products/proaudio/mixers/ql_series/specs.html' },
    { title: 'Yamaha QL 시리즈 FAQ', url: 'https://usa.yamaha.com/products/proaudio/mixers/ql_series/faq.html' },
  ], checked: CHECKED,
})

export const CONSOLES: ConsoleModel[] = [
  {
    id: 'behringer-x32', maker: 'Behringer', model: 'X32', status: '미확인',
    specs: {
      inputCh: o(40, '입력 32 + AUX·FX Return 8'), localIn: o(32, 'XLR, 프로그래머블 Preamp'), auxIn: o(6, 'TRS'), localOut: o(16, 'XLR'), auxOut: o(6, 'TRS'),
      mix: o(16), matrix: o(6), main: o('L/R/C'), dca: c(8), mute: c(6), protocols: o('AES50', 'AES50 2포트, 합계 96 x 96'), slot: none,
    },
    sources: [
      { title: 'Behringer X32 제품 페이지', url: 'https://www.behringer.com/en/products/0603-ACE' },
      { title: 'Behringer X32 브로슈어 (Full Compass 게시)', url: 'https://www.fullcompass.com/common/files/14196-BehringerX32Brochure.pdf' },
    ], checked: CHECKED,
  },
  x32('behringer-x32-compact', 'X32 Compact', 'https://www.behringer.com/en/products/0603-AAB', o(16), o(8)),
  x32('behringer-x32-rack', 'X32 Rack', 'https://www.behringer.com/en/products/0604-AAA', o(16), o(8)),
  x32('behringer-x32-producer', 'X32 Producer', 'https://www.behringer.com/en/products/0603-ADP', o(16), none),
  {
    id: 'midas-m32', maker: 'Midas', model: 'M32', status: '미확인',
    specs: {
      inputCh: c(40), localIn: c(32, 'Midas PRO Preamp'), auxIn: none, localOut: c(16, 'XLR'), auxOut: none,
      mix: c(16), matrix: c(6), main: c('L/R/C'), dca: c(8), mute: c(6), protocols: c('AES50', 'AES50 2포트, 포트당 48 x 48'), slot: none,
    },
    sources: [{ title: 'Midas M32 데이터시트', url: 'https://global-uploads.webflow.com/5f4013c686a8c427bc62226e/5f4013c686a8c4841f62246e_Midas-M32-Data-Sheet.pdf' }],
    checked: CHECKED,
  },
  tf('yamaha-tf5', 'TF5', o(48, 'Mono 40 + Stereo 2 + Return 2'), 32),
  tf('yamaha-tf3', 'TF3', o(48, 'Mono 40 + Stereo 2 + Return 2'), 24),
  tf('yamaha-tf1', 'TF1', o(40, 'Mono 32 + Stereo 2 + Return 2'), 16),
  ql('yamaha-ql5', 'QL5', '64 + Stereo 8', 32, 16, 'Dante 64 입력 / 64 출력'),
  ql('yamaha-ql1', 'QL1', '32 + Stereo 8', 16, 8, 'Dante 32 입력 / 32 출력'),
  {
    id: 'ah-sq5', maker: 'Allen & Heath', model: 'SQ-5', status: '미확인',
    specs: {
      inputCh: o(48), localIn: o(16, 'XLR'), auxIn: o('TRS Stereo 2 + 3.5mm 1'), localOut: o(12, 'XLR'), auxOut: o(2, 'TRS'),
      mix: o('12 Stereo', 'AUX 또는 그룹'), matrix: o('3 Stereo', 'Mono로 쓰면 6'), main: o('L/R'), dca: o(8), mute: c(8),
      protocols: o('SLink', '연결 장비에 따라 dSnake·dx·gigaACE로 전환'), slot: none,
    },
    sources: [
      { title: 'Allen & Heath SQ-5 기술 데이터시트', url: 'https://www.allen-heath.com/content/uploads/2023/05/SQ-5-Technical-Datasheet_G.pdf' },
      { title: 'Allen & Heath SQ 레퍼런스 가이드 V1.6', url: 'https://www.allen-heath.com/content/uploads/2025/02/SQ_ReferenceGuide_V1_6_0_iss1.pdf' },
    ], checked: CHECKED,
  },
]

const blank = () => Object.fromEntries(SPEC_FIELDS.map(([k]) => [k, none])) as Record<SpecKey, Spec>

/** 기본 DB + 사용자가 추가한 콘솔 + 사용자가 고친 값 */
export function allConsoles(lib: Library): ConsoleModel[] {
  const list: ConsoleModel[] = [
    ...CONSOLES,
    ...lib.consoles.map((x) => ({ ...x, status: '직접 추가', specs: blank(), sources: [], checked: '', custom: true })),
  ]
  return list.map((m) => {
    const ed = lib.consoleEdits[m.id]
    if (!ed) return m
    const specs = { ...m.specs }
    for (const [k] of SPEC_FIELDS) if (ed[k]) specs[k] = { v: ed[k].v || null, s: ed[k].v ? 'user' : 'unknown' }
    return { ...m, specs }
  })
}
export const findConsole = (lib: Library, id: string | null) => (id ? allConsoles(lib).find((m) => m.id === id) ?? null : null)

/** 맨 앞 숫자만 한도로 쓴다. 숫자가 아니면 검사하지 않는다. '12 Stereo'는 Mono 24로 센다. */
export function limit(spec: Spec | undefined): number | null {
  const m = spec?.v?.match(/^(\d+)(\s*Stereo)?/)
  return m ? Number(m[1]) * (m[2] ? 2 : 1) : null
}
