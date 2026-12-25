// 모든 화면(배치도·입력·Patch·흐름도·문서)이 같은 ID를 참조하는 공통 데이터 모델.

export const SCHEMA_VERSION = 1

export type Group = 'drum' | 'bass' | 'guitar' | 'keys' | 'vocal' | 'speech' | 'track' | 'etc'
export type Phantom = 'on' | 'off' | 'check'
export type Side = 'L' | 'R'
export type Connector = 'XLR' | 'TRS' | 'RCA' | 'AES/EBU' | 'USB' | '네트워크'
export type Protocol = '미정' | 'Analog Multi' | 'AES50' | 'Dante' | 'SLink' | 'MADI' | 'AVB'

export interface Stage {
  width: number // m
  height: number // m
  unit: 'm' | 'ft'
  shape: 'rect' | 'curve' | 'thrust'
  grid: number // m
}

export interface StageItem {
  id: string
  type: string
  label: string
  person: string
  x: number // 중심점(m). 왼쪽 위가 0,0 이고 아래쪽이 객석
  y: number
  w: number
  h: number
  rot: number
  locked: boolean
}

/** box가 'local'이면 콘솔 본체 단자 */
export interface PortRef {
  box: string
  port: number | null
}

/** 한 행 = 콘솔 채널 하나 = 물리 입력 하나. Stereo는 같은 pair ID를 가진 L/R 두 행이다. */
export interface Channel {
  id: string
  name: string
  group: Group
  itemId: string | null
  mic: string
  connector: Connector
  phantom: Phantom
  pair: string | null
  side: Side | null
  src: PortRef
  dcas: number[]
  main: boolean
  stand: string
  notes: string
}

export type OutKind = 'main' | 'sub' | 'mix' | 'matrix'
export type OutUse = 'pa' | 'wedge' | 'side' | 'iem' | 'fill' | 'delay' | 'record' | 'stream' | 'etc'

export interface Output {
  id: string
  kind: OutKind
  use: OutUse
  name: string
  bus: number | null
  pair: string | null
  side: Side | null
  dest: PortRef
  itemId: string | null
  notes: string
}

export interface Stagebox {
  id: string
  name: string
  model: string
  ins: number
  outs: number
  protocol: Protocol
  itemId: string | null
}

export type CueKind = 'song' | 'talk' | 'break' | 'change'

/** Cue Sheet의 한 줄. 곡이 아닌 멘트·휴식·무대 전환도 순서에 들어간다. */
export interface Song {
  id: string
  kind: CueKind
  sec: number | null // 길이(초). 모르면 null
  title: string
  key: string
  bpm: number | null
  lead: string
  notes: string
  off: string[] // 이 곡에서 쓰지 않는 채널 ID
}

export interface Check {
  state: 'ok' | 'bad'
  note: string
  at: number
}

/** 복제할 때 남기는 원본 사본. 원본이 바뀌거나 지워져도 비교할 수 있다. */
export interface Baseline {
  name: string
  date: string
  channels: Channel[]
  outputs: Output[]
  items: StageItem[]
  boxes: Stagebox[]
}

export type PmKey = 'p16' | 'aviom' | 'me' | 'm48' | 'etc'
/** Personal Mixer(P16, Aviom 등)로 보내는 신호. slots의 값은 'ch:채널ID' 또는 'ou:출력ID' */
export interface Pm {
  system: PmKey | null
  size: number
  slots: (string | null)[]
  tap: number // X32의 신호 위치(TAPS 번호)
  via: 'net' | 'analog' // analog면 콘솔 XLR 출력을 쓴다
}

export interface Project {
  schema: number
  id: string
  name: string
  venue: string
  date: string
  memo: string
  template: boolean
  createdAt: number
  updatedAt: number
  stage: Stage
  items: StageItem[]
  channels: Channel[]
  outputs: Output[]
  boxes: Stagebox[]
  consoleId: string | null
  /** 출력 ID → 채널 ID → 크기(1 작게, 2 보통, 3 크게). Stereo는 L쪽 ID만 쓴다. */
  mix: Record<string, Record<string, number>>
  pm: Pm
  songs: Song[]
  /** 공연 시작 시각과 끝나야 하는 시각. 'HH:MM' 또는 빈 문자열 */
  startAt: string
  endAt: string
  checks: Record<string, Check>
  packed: Record<string, boolean>
  base: Baseline | null
  shareId: string | null
}

export type GearKind =
  | 'dynamic' | 'condenser' | 'ribbon' | 'wireless' | 'di-active' | 'di-passive'
  | 'speaker' | 'iem' | 'pmix' | 'stand' | 'cable' | 'etc'

export interface Gear {
  id: string
  name: string
  kind: GearKind
  qty: number | null // null = 아직 안 셈
  out: number // 대여·수리로 지금 못 쓰는 수량
  place: string
  note: string
}

export interface ConsoleEdit {
  v: string
  at: number
  history: { v: string; at: number }[]
}

export interface CustomConsole {
  id: string
  maker: string
  model: string
}

/** 프로젝트와 별개로 계정(또는 기기)에 하나만 있는 자료 */
export interface Library {
  schema: number
  updatedAt: number
  gear: Gear[]
  consoleEdits: Record<string, Record<string, ConsoleEdit>>
  consoles: CustomConsole[]
}
