// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Dashboard } from '@/dashboard/Dashboard.tsx'
import { VocabularyPage } from '@/vocabulary/VocabularyPage.tsx'
import { setLanguage } from '@/i18n/index.ts'
import { dateKey } from '@/shared/utils.ts'

vi.mock('@/components/hooks.ts', () => ({
  useEntries: () => ({
    entries: [{
      id: '1', word: 'pine', normalized: 'pine', meaning: '松树', aiExplanation: '松木',
      source: { context: 'A pine tree.', url: 'https://example.org' },
      review: { level: 1, dueAt: 1, reviewCount: 1, lapses: 0 },
      origin: { model: 'local' }, notes: '', synonyms: [], examples: [],
    }],
    loading: false,
  }),
  useSettings: () => ({ settings: { dailyReviewGoal: 20 } }),
  useActivity: () => ({ [dateKey(Date.now())]: { date: dateKey(Date.now()), reviewed: 4, saved: 2 } }),
  useToast: () => [null, vi.fn()],
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  setLanguage('zh-CN')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

it('charts separate daily saves and reviews and computes the daily goal from actual activity', () => {
  act(() => root.render(<Dashboard onNavigate={() => {}} />))
  expect(host.querySelectorAll('.stat')).toHaveLength(4)
  expect(host.querySelectorAll('.bar-pair')).toHaveLength(14)
  expect(host.querySelector('.goal-stat .stat-value')?.textContent).toBe('20%')
  const bars = host.querySelectorAll<HTMLElement>('[data-today="true"] .bar')
  expect(Array.from(bars, (bar) => bar.style.height)).toEqual(['50%', '100%'])
  expect(host.querySelectorAll('.level-seg')).toHaveLength(4)
})

it('compensates for a disappearing scrollbar and restores scroll state on close', () => {
  const html = document.documentElement
  vi.spyOn(document.body, 'getBoundingClientRect').mockImplementation(() =>
    new DOMRect(0, 0, html.style.overflow === 'hidden' ? 1000 : 985, 800))
  // jsdom has no top layer. Only simulate the browser-managed dialog open state.
  const proto = HTMLDialogElement.prototype
  const showModal = proto.showModal
  const close = proto.close
  proto.showModal = function () { this.open = true }
  proto.close = function () { this.open = false }
  try {
    act(() => root.render(<VocabularyPage />))
    expect(host.querySelector('[role=tab]')?.textContent).toContain('全部 1')
    expect(host.querySelector('.word-meaning')?.textContent).toBe('松木')
    act(() => host.querySelector<HTMLButtonElement>('.word-open')!.click())
    expect(host.querySelector('dialog[open] mark')?.textContent).toBe('pine')
    expect(html.style.overflow).toBe('hidden')
    expect(html.style.getPropertyValue('--scrollbar-comp')).toBe('15px')
    act(() => host.querySelector('dialog')!.dispatchEvent(new Event('cancel')))
    expect(host.querySelector('dialog')).toBeNull()
    expect(html.style.overflow).toBe('')
    expect(html.style.getPropertyValue('--scrollbar-comp')).toBe('')
  } finally {
    act(() => root.render(null))
    proto.showModal = showModal
    proto.close = close
  }
})
