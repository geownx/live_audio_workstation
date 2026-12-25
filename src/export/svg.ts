const KEEP = ['fill', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'paint-order', 'font-size', 'font-weight', 'text-anchor', 'display']
const NS = 'http://www.w3.org/2000/svg'
/** 화면의 SVG를 색과 글자 크기까지 담은 독립 파일로 만든다. */
export function svgText(el: SVGSVGElement): string {
  const c = el.cloneNode(true) as SVGSVGElement
  const b = [c, ...c.querySelectorAll('*')]
  ;[el, ...el.querySelectorAll('*')].forEach((x, i) => {
    const s = getComputedStyle(x)
    b[i].removeAttribute('class')
    KEEP.forEach((k) => b[i].removeAttribute(k)) // 색 이름(var)이 남으면 못 여는 프로그램이 있다
    b[i].setAttribute('style', KEEP.map((k) => `${k}:${s.getPropertyValue(k)}`).join(';'))
  })
  const v = el.viewBox.baseVal
  c.setAttribute('xmlns', NS)
  c.setAttribute('width', String(Math.round(v.width)))
  c.setAttribute('height', String(Math.round(v.height)))
  c.style.fontFamily = "Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif"
  const bg = document.createElementNS(NS, 'rect')
  Object.entries({ x: v.x, y: v.y, width: v.width, height: v.height, fill: '#fff' }).forEach(([k, x]) => bg.setAttribute(k, String(x)))
  c.prepend(bg)
  return new XMLSerializer().serializeToString(c)
}
export async function pngFrom(svg: string, width: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    c.width = width
    c.height = Math.round((width * img.naturalHeight) / img.naturalWidth)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('그림을 만들지 못했습니다.'))), 'image/png'))
  } finally { URL.revokeObjectURL(url) }
}
