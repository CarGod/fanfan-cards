// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendMessage } from '@/services/messaging.ts'
import { PageTranslator } from './pageTranslator.ts'

vi.mock('@/services/messaging.ts', () => ({ sendMessage: vi.fn() }))

const pending = '[data-ara-translating="1"]'
const flash = '[data-ara-translated-flash="1"]'
const prose = '<p>Discover the history of the railway.</p>'
const menu = '<nav><a href="/map">Explore the map</a></nav>'
const requests: { finish: (translation?: string) => void; fail: () => void }[] = []
let page: PageTranslator

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('chrome', { runtime: { id: 'test-extension' } })
  requests.length = 0
  vi.mocked(sendMessage).mockReset().mockImplementation((_type, payload) =>
    new Promise((resolve, reject) => {
      const { texts } = payload as { texts: string[] }
      requests.push({
        finish: (translation = '翻译完成') => resolve({ translations: texts.map(() => translation) }),
        fail: () => reject(new Error('network failure')),
      })
    }),
  )
  page = new PageTranslator()
})

afterEach(() => {
  page.stop()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('page translation feedback', () => {
  it('marks only the active batch, then clears the flash and starts the next batch', async () => {
    document.body.innerHTML = prose.repeat(13)
    page.setTranslationOnly(true)
    page.start({ concurrency: 1 })
    expect(requests).toHaveLength(1)
    expect(document.querySelectorAll(pending)).toHaveLength(12)
    expect(document.querySelector('p:last-child')!.matches(pending)).toBe(false)
    requests[0]!.finish()
    await vi.advanceTimersByTimeAsync(50)
    expect(document.querySelectorAll(flash)).toHaveLength(12)
    expect(document.querySelectorAll(pending)).toHaveLength(1)
    expect(document.querySelector('p:last-child')!.matches(pending)).toBe(true)
    await vi.advanceTimersByTimeAsync(500)
    expect(document.querySelector(flash)).toBeNull()
    requests[1]!.fail()
    await vi.advanceTimersByTimeAsync(0)
    expect(document.querySelector(`${pending}, ${flash}`)).toBeNull()
  })

  it('keeps one tweet indicator until both parallel batches finish in reverse order', async () => {
    document.body.innerHTML = `<div data-testid="tweetText">${'<span>Read the full story.</span>'.repeat(13)}</div>`
    const tweet = document.body.firstElementChild!
    page.setTranslationOnly(true)
    page.start({ concurrency: 2 })
    expect(requests).toHaveLength(2)
    expect(document.querySelectorAll(pending)).toHaveLength(1)
    requests[1]!.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(tweet.matches(pending)).toBe(true)
    expect(document.querySelector(flash)).toBeNull()
    requests[0]!.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(tweet.matches(pending)).toBe(false)
    expect(tweet.matches(flash)).toBe(true)
    page.stop()
    expect(document.querySelector(flash)).toBeNull()
  })

  it('settles compact menus alongside bilingual prose and preserves the original DOM on stop', async () => {
    document.body.innerHTML = menu + prose
    page.start()
    expect(document.querySelector(`a${pending}`)).toBeTruthy()
    expect(document.querySelector('nav .ara-translation')).toBeNull()
    expect(document.querySelector('p + .ara-translation-pending')).toBeTruthy()
    requests[0]!.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(document.querySelector(`a${flash}`)?.textContent).toBe('翻译完成')
    expect(document.querySelector('.ara-translation')?.textContent).toBe('翻译完成')
    expect(document.querySelector(`${pending}, .ara-translation-pending`)).toBeNull()
    page.stop()
    expect(document.body.innerHTML).toBe(menu + prose)
  })

  it('drops rejected results without flashing and only marks a retry when sent', async () => {
    document.body.innerHTML = prose
    page.setTranslationOnly(true)
    page.start()
    requests[0]!.finish('')
    await vi.advanceTimersByTimeAsync(0)
    expect(document.body.innerHTML).toBe(prose)
    await vi.advanceTimersByTimeAsync(50)
    expect(document.querySelector(pending)).toBeTruthy()
    requests[1]!.finish('')
    await vi.advanceTimersByTimeAsync(50)
    expect(requests).toHaveLength(2)
    expect(document.body.innerHTML).toBe(prose)
  })

  it('releases the source mark if the site removes a pending bilingual slot', async () => {
    document.body.innerHTML = prose
    page.start()
    document.querySelector('.ara-translation-pending')!.remove()
    requests[0]!.finish()
    await vi.advanceTimersByTimeAsync(50)
    expect(requests).toHaveLength(2)
    document.querySelector('.ara-translation-pending')!.remove()
    requests[1]!.finish()
    await vi.advanceTimersByTimeAsync(50)
    expect(document.body.innerHTML).toBe(prose)
  })

  it('ignores late replies after switching modes or restoring the page', async () => {
    document.body.innerHTML = menu + prose
    page.setTranslationOnly(true)
    page.start()
    expect(document.querySelector(`p${pending}`)).toBeTruthy()
    page.setTranslationOnly(false)
    requests[0]!.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(document.querySelector(`p${pending}`)).toBeNull()
    expect(document.querySelector(`a${pending}`)).toBeTruthy()
    expect(document.querySelector(flash)).toBeNull()
    page.stop()
    expect(document.body.innerHTML).toBe(menu + prose)
    requests[1]!.finish()
    await vi.advanceTimersByTimeAsync(50)
    expect(document.body.innerHTML).toBe(menu + prose)
  })

  it('pauses pending prose and compact requests without losing completed slots or blocking a restart', async () => {
    document.body.innerHTML = prose.repeat(13) + menu
    page.start({ concurrency: 2 })
    requests[0]!.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(document.querySelector('.ara-translation-pending')).toBeTruthy()
    expect(document.querySelector(pending)).toBeTruthy()
    page.pause()
    expect(document.querySelector(`${pending}, ${flash}, .ara-translation-pending`)).toBeNull()
    expect(document.querySelectorAll('.ara-translation')).toHaveLength(12)
    page.start()
    requests[1]!.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(document.querySelector(`a${pending}`)).toBeTruthy()
    requests[2]!.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(document.querySelector('a')?.textContent).toBe('翻译完成')
    expect(document.querySelectorAll('.ara-translation')).toHaveLength(13)
  })
})
