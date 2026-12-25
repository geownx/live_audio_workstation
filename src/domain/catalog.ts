import type { Connector, Gear, GearKind, Group, OutKind, OutUse, Phantom, PmKey, Protocol } from './types'

export const GROUPS: Record<Group, string> = {
  drum: '드럼', bass: '베이스', guitar: '기타', keys: '건반', vocal: '보컬', speech: '스피치', track: '재생', etc: '그 외',
}
export const GROUP_KEYS = Object.keys(GROUPS) as Group[]
export const CONNECTORS: Connector[] = ['XLR', 'TRS', 'RCA', 'AES/EBU', 'USB', '네트워크']
export const PROTOCOLS: Protocol[] = ['미정', 'Analog Multi', 'AES50', 'Dante', 'SLink', 'MADI', 'AVB']
export const PHANTOMS: Record<Phantom, string> = { on: '켬', off: '끔', check: '확인 필요' }
export const OUT_KINDS: Record<OutKind, string> = { main: 'Main', sub: 'Sub', mix: 'Mix', matrix: 'Matrix' }
export const OUT_USES: Record<OutUse, string> = {
  pa: 'Main 스피커', wedge: 'Wedge', side: 'Side Fill', iem: 'In-Ear', fill: 'Front Fill', delay: 'Delay 스피커', record: '녹음', stream: '방송', etc: '그 외',
}
export const GEAR_KINDS: Record<GearKind, string> = {
  dynamic: 'Dynamic 마이크', condenser: 'Condenser 마이크', ribbon: 'Ribbon 마이크', wireless: '무선 마이크',
  'di-active': 'Active DI', 'di-passive': 'Passive DI', speaker: '스피커', iem: 'In-Ear', pmix: 'Personal Mixer', stand: '스탠드', cable: '케이블', etc: '그 외',
}
export const MIC_KINDS: GearKind[] = ['dynamic', 'condenser', 'ribbon', 'wireless', 'di-active', 'di-passive']

/** Phantom Power 요구는 마이크 종류로만 판단한다. 모르면 '확인 필요'. */
export function phantomFor(kind: GearKind | undefined): Phantom {
  if (kind === 'condenser' || kind === 'di-active') return 'on'
  if (kind === 'dynamic' || kind === 'ribbon' || kind === 'wireless' || kind === 'di-passive') return 'off'
  return 'check'
}

const G = (name: string, kind: GearKind): Omit<Gear, 'id'> => ({ name, kind, qty: null, out: 0, place: '', note: '' })
/** 기본 목록에는 종류만 담는다. 수량은 사용자가 세어서 넣는다. */
export const DEFAULT_GEAR: Omit<Gear, 'id'>[] = [
  G('Shure SM58', 'dynamic'), G('Shure SM57', 'dynamic'), G('Shure Beta 58A', 'dynamic'), G('Shure Beta 52A', 'dynamic'),
  G('Shure Beta 91A', 'condenser'), G('Shure SM81', 'condenser'), G('Sennheiser e 604', 'dynamic'), G('Sennheiser e 906', 'dynamic'),
  G('AKG D112', 'dynamic'), G('AKG C414', 'condenser'), G('RØDE NT5', 'condenser'),
  G('무선 핸드 마이크', 'wireless'), G('무선 헤드셋 마이크', 'wireless'), G('구즈넥 Condenser', 'condenser'),
  G('Active DI', 'di-active'), G('Passive DI', 'di-passive'),
  G('T자 스탠드', 'stand'), G('짧은 스탠드', 'stand'), G('XLR 케이블', 'cable'),
  G('Behringer P16-M', 'pmix'), G('Behringer P16-D', 'pmix'), G('Behringer P16-I', 'pmix'), G('CAT5e 케이블', 'cable'),
  G('Aviom A360', 'pmix'), G('Aviom A320', 'pmix'), G('Aviom AN-16/i', 'pmix'), G('Allen & Heath ME-500', 'pmix'), G('Allen & Heath ME-1', 'pmix'), G('Allen & Heath ME-U', 'pmix'),
]

export interface ChannelSeed {
  name: string
  mic: string
  group: Group
  connector?: Connector
  stand?: string
  stereo?: boolean
}
export interface OutputSeed {
  name: string
  kind: OutKind
  use: OutUse
  stereo?: boolean
}
export interface ItemType {
  key: string
  name: string
  cat: (typeof ITEM_CATS)[number]
  w: number
  h: number
  group: Group
  ch?: ChannelSeed[]
  out?: OutputSeed[]
  box?: boolean
  pm?: PmKey // Personal Mixer
  find?: string // 찾기에서 같이 걸리는 말
  under?: boolean // 다른 장비 아래에 깔리는 것
}

export const ITEM_CATS = ['연주자', '악기', '마이크·DI', 'Monitor·스피커', '무대·기타'] as const
const T = '짧은 스탠드'
const B = 'T자 스탠드'
export const ITEM_TYPES: ItemType[] = [
  { key: 'vocal', name: '보컬', cat: '연주자', w: 0.7, h: 0.7, group: 'vocal', ch: [{ name: '보컬', mic: 'Shure SM58', group: 'vocal', stand: B }] },
  { key: 'egtr', name: '일렉기타', cat: '연주자', w: 0.9, h: 0.6, group: 'guitar', ch: [{ name: '일렉', mic: 'Passive DI', group: 'guitar', stereo: true }] },
  { key: 'agtr', name: '통기타', cat: '연주자', w: 0.9, h: 0.6, group: 'guitar', ch: [{ name: '통기타', mic: 'Active DI', group: 'guitar' }] },
  { key: 'bass', name: '베이스', cat: '연주자', w: 1, h: 0.6, group: 'bass', ch: [{ name: '베이스', mic: 'Active DI', group: 'bass' }] },
  { key: 'speaker', name: '강연자·사회자', cat: '연주자', w: 0.7, h: 0.7, group: 'speech', ch: [{ name: '스피치', mic: '무선 헤드셋 마이크', group: 'speech' }] },
  { key: 'actor', name: '배우', cat: '연주자', w: 0.7, h: 0.7, group: 'vocal', ch: [{ name: '배우', mic: '무선 헤드셋 마이크', group: 'vocal' }] },
  { key: 'brass', name: '관악기', cat: '연주자', w: 0.8, h: 0.7, group: 'etc', ch: [{ name: '관악기', mic: 'Shure SM57', group: 'etc', stand: B }] },
  {
    key: 'choir', name: '합창단', cat: '연주자', w: 3, h: 1, group: 'vocal',
    ch: [{ name: '합창', mic: 'RØDE NT5', group: 'vocal', stand: B, stereo: true }],
  },
  {
    key: 'drums', name: '드럼', cat: '악기', w: 2, h: 1.8, group: 'drum',
    ch: [
      { name: '킥', mic: 'Shure Beta 52A', group: 'drum', stand: T }, { name: '스네어', mic: 'Shure SM57', group: 'drum', stand: T },
      { name: '하이햇', mic: 'Shure SM81', group: 'drum', stand: T }, { name: '탐 1', mic: 'Sennheiser e 604', group: 'drum' },
      { name: '탐 2', mic: 'Sennheiser e 604', group: 'drum' }, { name: '플로어 탐', mic: 'Sennheiser e 604', group: 'drum' },
      { name: '오버헤드', mic: 'RØDE NT5', group: 'drum', stand: B, stereo: true },
    ],
  },
  { key: 'edrum', name: '전자드럼', cat: '악기', w: 1.5, h: 1.2, group: 'drum', ch: [{ name: '전자드럼', mic: 'Passive DI', group: 'drum', stereo: true }] },
  { key: 'cajon', name: '카혼', cat: '악기', w: 0.4, h: 0.4, group: 'drum', ch: [{ name: '카혼', mic: 'Shure Beta 91A', group: 'drum' }] },
  { key: 'keys', name: '신디', cat: '악기', w: 1.3, h: 0.4, group: 'keys', ch: [{ name: '신디', mic: 'Passive DI', group: 'keys', stereo: true }] },
  { key: 'piano', name: '그랜드 피아노', cat: '악기', w: 1.5, h: 1.8, group: 'keys', ch: [{ name: '피아노', mic: 'AKG C414', group: 'keys', stand: B, stereo: true }] },
  { key: 'gamp', name: '기타 앰프', cat: '악기', w: 0.65, h: 0.35, group: 'guitar', ch: [{ name: '기타 앰프', mic: 'Shure SM57', group: 'guitar', stand: T }] },
  { key: 'bamp', name: '베이스 앰프', cat: '악기', w: 0.65, h: 0.45, group: 'bass' },
  { key: 'pc', name: '노트북·MR', cat: '악기', w: 0.5, h: 0.4, group: 'track', ch: [{ name: 'MR', mic: 'Passive DI', group: 'track', stereo: true }] },
  { key: 'dj', name: 'DJ 장비', cat: '악기', w: 1.4, h: 0.6, group: 'track', ch: [{ name: 'DJ', mic: 'Passive DI', group: 'track', stereo: true }] },
  { key: 'mic', name: '마이크', cat: '마이크·DI', w: 0.5, h: 0.5, group: 'vocal', ch: [{ name: '마이크', mic: 'Shure SM58', group: 'vocal', stand: B }] },
  { key: 'di', name: 'DI 박스', cat: '마이크·DI', w: 0.3, h: 0.24, group: 'etc', ch: [{ name: 'DI', mic: 'Passive DI', group: 'etc' }] },
  { key: 'podium', name: '연단', cat: '마이크·DI', w: 0.8, h: 0.5, group: 'speech', ch: [{ name: '연단', mic: '구즈넥 Condenser', group: 'speech' }] },
  { key: 'wedge', name: 'Wedge Monitor', cat: 'Monitor·스피커', w: 0.6, h: 0.42, group: 'etc', out: [{ name: 'Wedge', kind: 'mix', use: 'wedge' }] },
  { key: 'iem', name: 'In-Ear', cat: 'Monitor·스피커', w: 0.32, h: 0.32, group: 'etc', out: [{ name: 'In-Ear', kind: 'mix', use: 'iem', stereo: true }] },
  { key: 'p16', name: 'P16-M', cat: 'Monitor·스피커', w: 0.32, h: 0.24, group: 'etc', pm: 'p16', find: 'behringer powerplay ultranet p16-hq personal mixer 개인 모니터 믹서' },
  { key: 'p16d', name: 'P16-D', cat: 'Monitor·스피커', w: 0.48, h: 0.2, group: 'etc', find: 'behringer powerplay ultranet 분배기 hub' },
  { key: 'aviom', name: 'Aviom', cat: 'Monitor·스피커', w: 0.32, h: 0.24, group: 'etc', pm: 'aviom', find: 'a360 a320 a-16ii 아비옴 에이비옴 personal mixer 개인 모니터 믹서' },
  { key: 'pmix', name: 'Personal Mixer', cat: 'Monitor·스피커', w: 0.32, h: 0.24, group: 'etc', pm: 'etc', find: 'me-1 me-500 allen heath roland m-48 hear back livemix mymix 개인 모니터 믹서' },
  { key: 'side', name: 'Side Fill', cat: 'Monitor·스피커', w: 0.7, h: 0.6, group: 'etc', out: [{ name: 'Side Fill', kind: 'mix', use: 'side' }] },
  { key: 'pa', name: 'Main 스피커', cat: 'Monitor·스피커', w: 0.7, h: 0.6, group: 'etc', out: [{ name: 'Main', kind: 'main', use: 'pa' }] },
  { key: 'sub', name: 'Subwoofer', cat: 'Monitor·스피커', w: 0.8, h: 0.7, group: 'etc', out: [{ name: 'Sub', kind: 'sub', use: 'pa' }] },
  { key: 'fill', name: 'Front Fill', cat: 'Monitor·스피커', w: 0.45, h: 0.35, group: 'etc', out: [{ name: 'Front Fill', kind: 'matrix', use: 'fill' }] },
  { key: 'delay', name: 'Delay 스피커', cat: 'Monitor·스피커', w: 0.7, h: 0.6, group: 'etc', out: [{ name: 'Delay', kind: 'matrix', use: 'delay' }] },
  { key: 'stagebox', name: 'Stagebox', cat: '무대·기타', w: 0.5, h: 0.35, group: 'etc', box: true },
  { key: 'foh', name: '콘솔', cat: '무대·기타', w: 0.9, h: 0.6, group: 'etc' },
  { key: 'riser', name: '단상', cat: '무대·기타', w: 2.4, h: 2, group: 'etc', under: true },
  { key: 'power', name: '전원', cat: '무대·기타', w: 0.3, h: 0.3, group: 'etc' },
  { key: 'note', name: '메모', cat: '무대·기타', w: 1, h: 0.4, group: 'etc' },
]
const typeMap = new Map(ITEM_TYPES.map((t) => [t.key, t]))
export const itemType = (key: string): ItemType => typeMap.get(key) ?? typeMap.get('note')!
