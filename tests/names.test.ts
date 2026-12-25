import { expect, it } from 'vitest'
// Windows와 Mac은 대소문자만 다른 파일 이름을 같은 파일로 본다
it('대소문자만 다른 파일 이름이 없다', () => {
  const all = Object.keys(import.meta.glob(['../src/**/*.{ts,tsx}', './*.ts'])).map((x) => x.replace(/\.tsx?$/, ''))
  const same = all.filter((x, i) => all.some((y, k) => k !== i && y.toLowerCase() === x.toLowerCase()))
  expect(all.length).toBeGreaterThan(40); expect(same).toEqual([])
})
