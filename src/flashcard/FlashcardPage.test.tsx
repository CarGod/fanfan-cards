// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '@/i18n/index.ts'
import { submitReview } from '@/services/reviewService.ts'
import { FlashcardPage } from './FlashcardPage.tsx'
import { readFileSync } from 'node:fs'

const css = readFileSync('src/app/study.css', 'utf8')
const tokens = readFileSync('src/styles/design-token.css', 'utf8')

vi.mock('@/components/hooks.ts', () => ({
  useEntries: () => ({
    entries: ['pine', 'candle'].map((word, i) => ({
      word, id: word, meaning: 'meaning', aiExplanation: 'context', examples: [],
      review: { level: 0, reviewCount: 0, dueAt: i, streak: 0, lapses: 0 },
      source: { context: 'A pine tree.', url: 'https://example.org/' },
    })),
    loading: false,
  }),
  useSettings: () => ({ settings: { dailyReviewGoal: 20, reviewMode: 'curve', reviewIntensity: 'standard' } }),
}))

vi.mock('@/services/reviewService.ts', () => ({
  submitReview: vi.fn(async () => ({ record: {} })),
  undoReview: vi.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

function start() {
  act(() => root.render(<FlashcardPage onNavigate={() => {}} />))
  act(() => container.querySelector<HTMLButtonElement>('.btn-primary')!.click())
}

function press(key: string) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key }))
}

beforeEach(() => {
  setLanguage('zh-CN')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('flashcard studio', () => {
  it('keeps both faces mounted and hides the answer and grades until Space', async () => {
    start()
    const front = container.querySelector('.flash-face-front')!
    const back = container.querySelector('.flash-face-back')!
    expect(back.hasAttribute('inert')).toBe(true)
    expect(front.querySelector('mark')?.textContent).toBe('pine')
    expect(container.querySelectorAll('.grade-btn:disabled')).toHaveLength(4)
    act(() => press('1'))
    expect(submitReview).not.toHaveBeenCalled()
    act(() => press(' '))
    expect(container.querySelector('.flash-face-front')).toBe(front)
    expect(container.querySelector('.flash-face-back')).toBe(back)
    expect(front.hasAttribute('inert')).toBe(true)
    expect(back.hasAttribute('inert')).toBe(false)
    expect(back.querySelector('.ff-context-note')?.textContent).toBe('context')
    expect(container.querySelector('.flash-card-3d')?.getAttribute('data-flipped')).toBe('true')
    expect(container.querySelectorAll('.grade-btn kbd')).toHaveLength(4)
    expect(container.querySelector('.grade-btn small')?.textContent).toContain('10')
    await act(async () => {
      press('3')
      press('3')
    })
    expect(submitReview).toHaveBeenCalledTimes(1)
    expect(submitReview).toHaveBeenCalledWith('pine', 'good', expect.any(Number), 'standard')
    expect(container.querySelector('.flash-word')?.textContent).toBe('candle')
    expect(container.querySelector('.flash-card-3d')?.getAttribute('data-flipped')).toBe('false')
  })

  it('uses a static grid and a 380ms 3D turn, plus the reduced motion fallback', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    start()
    act(() => container.querySelector<HTMLElement>('.flash-card-3d')!.click())
    expect(container.querySelector('.flash-wrap')?.getAttribute('data-reduced')).toBe('true')
    expect(css).toContain('perspective: 1200px')
    expect(css).toContain('transform-style: preserve-3d')
    expect(css).toContain('backface-visibility: hidden')
    expect(css).toContain('min-height: 340px')
    expect(css).toContain('rotateY(180deg)')
    expect(css).toContain('transition: transform var(--motion-flip)')
    expect(tokens).toContain('--dur-flip: 380ms')
    expect(css).toContain('opacity 120ms')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
  })
})
