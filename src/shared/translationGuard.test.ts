import { describe, expect, it } from 'vitest'
import {
  findDuplicateCollisionIndices,
  isContaminatedTranslation,
} from './translationGuard.ts'

const PAGE_HINT = '(1) AI 10X acceleration in 2027 | Elad Gil (@eladgil) on X'
const PARA_A =
  'AI capabilities are compounding on an exponent. Communication of AI is linear-ish and propagates via traditional media and word of mouth. Diffusion of AI is even slower. This creates the lag between the labs, the rest of AI companies, and the rest of the world. Two gaps are created:'
const ITEM_B =
  'Understanding gap. The world is increasingly behind on its understanding of what AI can really do and what it means. The labs are 6 months ahead rest of Bay Area AI, which is 6 months ahead of rest of tech, which is a year + ahead of rest of world.'

describe('isContaminatedTranslation', () => {
  it('rejects leaked 【页面】 header output with or without hint', () => {
    const polluted = '【页面】 (1) 2027 年 AI 实现 10 倍加速 | Elad Gil (@eladgil) 在 X 上'
    expect(isContaminatedTranslation(PARA_A, polluted, PAGE_HINT)).toBe(true)
    // Must also catch stale poisoned cache entries even when hint is absent.
    expect(isContaminatedTranslation(PARA_A, polluted)).toBe(true)
  })

  it('rejects other leaked prompt/protocol markers not present in source', () => {
    expect(isContaminatedTranslation(PARA_A, '【上下文】一些说明')).toBe(true)
    expect(isContaminatedTranslation(PARA_A, '【共 3 段，必须返回 3 条译文】译文')).toBe(true)
    expect(isContaminatedTranslation(PARA_A, '<page_title>标题</page_title>')).toBe(true)
  })

  it('allows marker-like text when the source itself contained it', () => {
    expect(isContaminatedTranslation('【页面】Settings guide', '【页面】设置指南')).toBe(false)
  })

  it('rejects translated page title leaked without 【页面】 prefix via exclusive @handle', () => {
    const pollutedNoPrefix = '(1) 2027 年 AI 实现 10 倍加速 | Elad Gil (@eladgil) 在 X 上'
    expect(isContaminatedTranslation(PARA_A, pollutedNoPrefix, PAGE_HINT)).toBe(true)
    expect(isContaminatedTranslation(ITEM_B, pollutedNoPrefix, PAGE_HINT)).toBe(true)
  })

  it('rejects pipe-delimited page title leaked into body prose even without @handle', () => {
    const hint = 'How Postgres Locks Work | Cybertec Blog'
    const source = 'A migration can lock a table for minutes if it rewrites the whole heap.'
    const polluted = 'Postgres 锁的工作原理 | Cybertec 博客'
    expect(isContaminatedTranslation(source, polluted, hint)).toBe(true)
  })

  it('does not reject translating the actual article headline matching the page title', () => {
    expect(
      isContaminatedTranslation(
        'AI 10X acceleration in 2027',
        '2027 年 AI 实现 10 倍加速',
        PAGE_HINT,
      ),
    ).toBe(false)
    expect(
      isContaminatedTranslation(
        'AI 10X acceleration in 2027 | Elad Gil (@eladgil)',
        '2027 年 AI 实现 10 倍加速 | Elad Gil (@eladgil)',
        PAGE_HINT,
      ),
    ).toBe(false)
  })

  it('does not reject normal body prose that legitimately mentions the author or year', () => {
    const source = 'In 2027, Elad Gil expects @eladgil readers to see 10x AI progress.'
    const ok = '到 2027 年，Elad Gil 预计 @eladgil 的读者将看到 10 倍的 AI 进展。'
    expect(isContaminatedTranslation(source, ok, PAGE_HINT)).toBe(false)
  })
})

describe('findDuplicateCollisionIndices', () => {
  it('flags distinct long paragraphs that received the exact same translation', () => {
    const collisions = findDuplicateCollisionIndices(
      [
        'AI exponent. Communication & diffusion are linear.',
        PARA_A,
        ITEM_B,
      ],
      [
        'AI 指数级增长。传播与扩散是线性的。',
        '2027 年 AI 实现 10 倍加速',
        '2027 年 AI 实现 10 倍加速',
      ],
    )
    expect([...collisions].sort()).toEqual([1, 2])
  })

  it('allows short distinct UI labels that legitimately share a translation', () => {
    const collisions = findDuplicateCollisionIndices(['Next', 'Continue'], ['继续', '继续'])
    expect(collisions.size).toBe(0)
  })

  it('allows identical source texts to share a translation', () => {
    const collisions = findDuplicateCollisionIndices(
      [PARA_A, PARA_A],
      ['AI 能力正呈指数级复利增长。', 'AI 能力正呈指数级复利增长。'],
    )
    expect(collisions.size).toBe(0)
  })
})
