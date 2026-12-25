import { expect, it } from 'vitest'
import { josa } from '../src/domain/josa'
it('조사는 읽는 소리에 맞춘다', () => {
  expect(['킥', '스네어', 'SM58', 'NT5', 'SB1', 'MR R', 'MR', 'Dante', 'Stagebox', "'예배 밴드'", 'CH 25-32', 'AES50', '드럼 In-Ear L'].map((w) => josa(w, '이/가').slice(w.length)))
    .toEqual(['이', '가', '이', '가', '이', '이', '이', '가', '가', '가', '가', '이', '이'])
})
