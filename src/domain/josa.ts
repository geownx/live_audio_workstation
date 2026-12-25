/** 이름 뒤에 맞는 조사를 붙인다. 숫자와 영어도 읽는 소리를 따른다. josa('SM58', '은/는') → 'SM58은' */
export function josa(word: string, pair: '이/가' | '을/를' | '은/는'): string {
  const [a, b] = pair.split('/')
  const w = word.replace(/[\s'")\]]+$/, '')
  const c = w.at(-1) ?? ''
  const code = c.charCodeAt(0)
  let closed = false
  if (code >= 0xac00 && code <= 0xd7a3) closed = (code - 0xac00) % 28 > 0
  else if (/\d/.test(c)) closed = '013678'.includes(c)
  else if (/(^|[^A-Za-z])[A-Z]$|[A-Z]{2}$/.test(w)) closed = 'LMNR'.includes(c)
  else closed = /(ng|[klmnpb])$/i.test(w)
  return word + (closed ? a : b)
}
