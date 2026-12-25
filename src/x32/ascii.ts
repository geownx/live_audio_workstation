// X32 화면은 한글을 표시하지 못하고 이름은 12자까지다. 자주 쓰는 말은 영어로, 나머지는 로마자로 바꾼다.
const WORDS: [RegExp, string][] = ([
  ['킥', 'Kick'], ['스네어', 'Snare'], ['하이햇', 'HiHat'], ['하이햇', 'HiHat'], ['플로어탐', 'FloorTom'], ['플로어 탐', 'FloorTom'], ['탐', 'Tom'], ['오버헤드', 'OH'], ['드럼', 'Drum'], ['전자드럼', 'E.Drum'], ['카혼', 'Cajon'], ['퍼커션', 'Perc'],
  ['베이스', 'Bass'], ['일렉기타', 'E.Gtr'], ['일렉 기타', 'E.Gtr'], ['일렉', 'E.Gtr'], ['통기타', 'A.Gtr'], ['어쿠스틱', 'A.Gtr'], ['기타', 'Gtr'], ['건반', 'Keys'], ['신디', 'Synth'], ['피아노', 'Piano'], ['오르간', 'Organ'],
  ['인도자', 'Leader'], ['리드', 'Lead'], ['배우', 'Actor'], ['관악기', 'Horns'], ['색소폰', 'Sax'], ['트럼펫', 'Tpt'], ['트롬본', 'Tbn'], ['현악', 'Str'], ['바이올린', 'Violin'], ['첼로', 'Cello'], ['효과음', 'SFX'], ['연단', 'Podium'], ['강연자', 'Speaker'], ['사회자', 'MC'], ['게스트', 'Guest'], ['싱어', 'Vox'], ['보컬', 'Vox'], ['코러스', 'Chorus'], ['성가대', 'Choir'], ['합창단', 'Choir'], ['합창', 'Choir'], ['설교', 'Sermon'], ['강단', 'Pulpit'], ['강사', 'Speaker'], ['사회', 'MC'], ['무선', 'RF'], ['핸드', 'Hand'], ['마이크', 'Mic'],
  ['컴퓨터', 'PC'], ['노트북', 'PC'], ['영상', 'Video'], ['음원', 'Track'], ['클릭', 'Click'], ['메인', 'Main'], ['서브', 'Sub'], ['모니터', 'Mon'], ['웨지', 'Wedge'], ['인이어', 'IEM'], ['방송', 'Stream'], ['녹음', 'Rec'], ['예비', 'Spare'], ['무대', 'Stage'], ['왼쪽', 'L'], ['오른쪽', 'R'],
] as [string, string][]).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => [new RegExp(k, 'g'), ` ${v} `])
const CHO = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h']
const JUNG = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i']
const JONG = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't']
export function asciiName(name: string): string {
  let t = name
  for (const [r, v] of WORDS) t = t.replace(r, v)
  t = t.replace(/[가-힣]+/g, (w) => { const r = [...w].map((c) => { const n = c.charCodeAt(0) - 0xac00; return CHO[Math.floor(n / 588)] + JUNG[Math.floor((n % 588) / 28)] + JONG[n % 28] }).join(''); return r[0].toUpperCase() + r.slice(1) })
  t = t.replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim()
  if (t.length <= 12) return t
  // 끝의 번호와 L/R은 남기고 앞을 줄인다
  const tail = /( ?\d* ?[LR]?)$/.exec(t)![1]
  return tail && tail.length < 6 ? t.slice(0, 12 - tail.length).trimEnd() + tail : t.replace(/ /g, '').slice(0, 12)
}
