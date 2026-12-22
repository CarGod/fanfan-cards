// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://x.com/author/status/123"}
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { sendMessage } from '@/services/messaging.ts'
import { ORIGINAL_TEXT_ATTR } from './inPlaceText.ts'
import { PageTranslator } from './pageTranslator.ts'

vi.mock('@/services/messaging.ts', () => ({ sendMessage: vi.fn() }))
const send = vi.mocked(sendMessage)
const settle = () => vi.advanceTimersByTimeAsync(650)
const items = [
  ['Home', '/home', '首页'],
  ['Explore', '/explore', '探索'],
  ['Notifications', '/notifications', '通知'],
  ['Chat', '/i/chat', '聊天'],
  ['Calls', '/i/calls', '通话'],
  ['Grok', '/i/grok', 'Grok 助手'],
  ['Subscription', '/i/premium', '订阅'],
  ['Money', '/i/money', '钱包'],
  ['History', '/i/history', '历史记录'],
  ['Profile', '/reader', '个人资料'],
  ['More', '', '更多'],
] as const

// X supplies the accessible name on the control and hides the visible label
// from assistive technology. Post is outside <nav> and has no data-label.
const rail = `<div data-app-frame-nav><div class="sticky">
  <div data-rail-overflow><nav aria-label="Primary">${items.map(([label, href]) => `
    <${href ? `a href="${href}"` : 'button'} aria-label="${label}">
      <span>
        <span aria-hidden="true"><svg></svg><span>Badge</span></span>
        <span aria-hidden="true" class="flex"><span class="truncate" data-label="${label}">${label}</span></span>
      </span>
    </${href ? 'a' : 'button'}>`).join('')}
  </nav></div>
  <a href="/compose/post" aria-label="Post"><span aria-hidden="true"><svg></svg></span><span aria-hidden="true">Post</span></a>
  <button aria-label="Account menu" aria-haspopup="menu"><div class="x-avatar"></div><span dir="auto">Reader Name</span><span dir="ltr">@<!-- -->reader</span></button>
</div></div>`
const tweet = `<article>
  <div data-anchor-to-hovered-child><a href="/grok"><div dir="auto">Author Name</div></a><a href="/grok"><span dir="ltr">@<!-- -->grok</span></a></div>
  <div data-testid="tweetText"><span>Home</span></div>
</article>`

let page: PageTranslator
beforeEach(() => {
  vi.useFakeTimers()
  send.mockReset().mockImplementation(async (_type, payload) => ({
    translations: (payload as { texts: string[] }).texts.map(text => '译_' + text),
  }))
  page = new PageTranslator()
})
afterEach(() => {
  page.stop()
  document.body.replaceChildren()
  vi.useRealTimers()
})

it.each([true, false])('translates visible X labels in place and leaves identities alone (translationOnly=%s)', async only => {
  document.body.innerHTML = rail + tweet
  const original = document.body.innerHTML
  const labels = [...document.querySelectorAll('[data-label], a[aria-label="Post"] span:last-child')]
  page.setTranslationOnly(only)
  page.start({ targetLanguage: 'zh-CN' })
  await settle()

  expect(labels.map(el => el.textContent)).toEqual([...items.map(item => item[2]), '发帖'])
  expect(labels.map(el => el.getAttribute(ORIGINAL_TEXT_ATTR))).toEqual(
    only ? labels.map(() => null) : [...items.map(item => item[0]), 'Post'],
  )
  expect(document.querySelector('[data-app-frame-nav] .ara-translation')).toBeNull()
  expect(document.querySelector('[aria-label="Account menu"]')!.textContent).toBe('Reader Name@reader')
  expect(document.querySelector('[data-anchor-to-hovered-child]')!.textContent).toBe('Author Name@grok')
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0]![1]).toMatchObject({ texts: ['Home'] })
  expect(document.querySelector('article')!.textContent).toContain('译_Home')
  page.stop()
  expect(document.body.innerHTML).toBe(original)
})

it('respects other target languages, CSS-hidden labels, opt-outs and unrelated aria-hidden text', async () => {
  document.body.innerHTML = rail + '<span aria-hidden="true" data-label="Outside">Outside</span>'
  document.querySelector<HTMLElement>('[data-label="Home"]')!.style.display = 'none'
  document.querySelector('[data-label="Explore"]')!.setAttribute('translate', 'no')
  page.start({ targetLanguage: 'de' })
  await settle()
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0]![1]).toMatchObject({ texts: [...items.slice(2).map(item => item[0]), 'Post'] })
  expect(document.querySelector('[data-label="Profile"]')!.textContent).toBe('译_Profile')
})

it('keeps a localized account menu private and restores re-rendered captions after switching modes', async () => {
  document.body.innerHTML = rail.replace('Account menu', 'Menú de la cuenta')
  const original = document.body.innerHTML
  const onStateChange = vi.fn()
  page = new PageTranslator({ onStateChange })
  page.start({ targetLanguage: 'zh-TW' })
  expect(page.completedCount).toBe(12)
  expect(onStateChange).toHaveBeenLastCalledWith('running', { done: 12, pending: 0 })
  const home = document.querySelector('[data-label="Home"]')!
  expect(home.textContent).toBe('首頁')
  page.setTranslationOnly(true)
  home.textContent = 'Home'
  await settle()
  expect(home.textContent).toBe('首頁')
  expect(home.hasAttribute(ORIGINAL_TEXT_ATTR)).toBe(false)
  expect(send).not.toHaveBeenCalled()
  page.stop()
  expect(document.body.innerHTML).toBe(original)
})

it('discards a pending reply if X reuses its target as an account name', async () => {
  let respond!: (result: { translations: string[] }) => void
  send.mockImplementation(() => new Promise(resolve => { respond = resolve }))
  document.body.innerHTML = '<div data-app-frame-nav><button><span>New reader</span></button></div>'
  page.start({ targetLanguage: 'de' })
  document.querySelector('button')!.setAttribute('aria-label', 'Account menu')
  respond({ translations: ['Neuer Leser'] })
  await settle()
  expect(document.querySelector('span')!.textContent).toBe('New reader')
})
