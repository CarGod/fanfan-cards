// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONTENT_HOST_ID } from '@/shared/constants.ts'
import { PageTranslator } from './pageTranslator.ts'
import { ORIGINAL_TEXT_ATTR } from './inPlaceText.ts'
import { sendMessage } from '@/services/messaging.ts'

vi.mock('@/services/messaging.ts', () => ({ sendMessage: vi.fn() }))
const send = vi.mocked(sendMessage)
const settle = () => vi.advanceTimersByTimeAsync(650)

const WIKI_PAGE = `
<div class="has-sidebar">
  <aside class="sidebar">
    <div class="sidebar-title"><span>Danh Mục</span></div>
    <nav aria-label="Directory">
      <ul>
        <li><a href="/"><span>Trang Chủ</span></a></li>
        <li><a href="/shop"><span title="Official Store">Cửa Hàng</span></a></li>
        <li><button type="button"><span>Hướng Dẫn</span></button></li>
        <li><a href="/thien-dia"><span>Thiên Địa</span></a></li>
      </ul>
    </nav>
    <div class="meta"><a rel="author" href="/author/admin">NarutoAdmin</a><span>· 2h</span><span>naruto.my</span></div>
  </aside>
  <main>
    <article>
      <h1>Thiên Địa</h1>
      <p>Capture the pillar and earn guild points.</p>
      <button type="button">Load more</button>
    </article>
  </main>
  <footer><span>All rights reserved worldwide</span></footer>
</div>`

let page: PageTranslator

beforeEach(() => {
  vi.useFakeTimers()
  send.mockReset().mockImplementation(async (_type, payload) => ({
    translations: (payload as { texts: string[] }).texts.map((text) => `译_${text}`),
  }))
  page = new PageTranslator()
})

afterEach(() => {
  page.stop()
  document.body.replaceChildren()
  vi.useRealTimers()
})

describe('sidebar & directory translation', () => {
  it('translates sidebar directories compactly in-place in bilingual mode without inserting slots, and restores losslessly', async () => {
    document.body.innerHTML = WIKI_PAGE
    const originalHtml = document.body.innerHTML
    const guideBtn = document.querySelector<HTMLButtonElement>('aside button')!
    const onClick = vi.fn()
    guideBtn.addEventListener('click', onClick)

    page.setTranslationOnly(false)
    page.start({ range: 'content', targetLanguage: 'zh-CN' })
    await settle()

    // Sidebar directory items are translated in-place with ZERO .ara-translation slots.
    const aside = document.querySelector('aside')!
    expect(aside.querySelectorAll('.ara-translation')).toHaveLength(0)
    expect(aside.textContent).toContain('译_Danh Mục')
    expect(aside.textContent).toContain('译_Trang Chủ')
    expect(aside.textContent).toContain('译_Cửa Hàng')
    expect(aside.textContent).toContain('译_Hướng Dẫn')
    expect(aside.textContent).toContain('译_Thiên Địa')

    // Original text is preserved via tooltip + data-ara-original without clobbering existing titles.
    const homeSpan = aside.querySelector('a[href="/"] span')!
    expect(homeSpan.getAttribute('title')).toBeNull()
    expect(homeSpan.getAttribute(ORIGINAL_TEXT_ATTR)).toBe('Trang Chủ')

    const shopSpan = aside.querySelector('a[href="/shop"] span')!
    expect(shopSpan.getAttribute('title')).toBeNull()
    expect(shopSpan.getAttribute(ORIGINAL_TEXT_ATTR)).toBe('Cửa Hàng')

    // Author name, time badge and domain inside sidebar are NOT mistranslated.
    expect(aside.querySelector('a[rel="author"]')!.textContent).toBe('NarutoAdmin')
    expect(aside.textContent).toContain('· 2h')
    expect(aside.textContent).toContain('naruto.my')

    // Main article prose still uses bilingual slots while compact buttons stay in-place.
    const article = document.querySelector('article')!
    expect(article.querySelectorAll('.ara-translation')).toHaveLength(2)
    expect(article.querySelector('p')!.textContent).toBe('Capture the pillar and earn guild points.')
    expect(article.querySelector('button')!.textContent).toBe('译_Load more')
    expect(article.querySelector('button')!.getAttribute('title')).toBeNull()

    // Footer boilerplate stays skipped in bilingual content range.
    expect(document.querySelector('footer')!.textContent).toBe('All rights reserved worldwide')

    // Event listeners survive compact translation.
    guideBtn.click()
    expect(onClick).toHaveBeenCalledOnce()

    // Turning translation off restores DOM, text, and attributes 100% cleanly.
    page.stop()
    expect(document.body.innerHTML).toBe(originalHtml)
  })

  it('reveals the original in the shadow root after 350ms or immediately on focus', async () => {
    document.body.innerHTML = WIKI_PAGE
    const host = document.createElement('div')
    host.id = CONTENT_HOST_ID
    const shadow = host.attachShadow({ mode: 'open' })
    document.body.append(host)
    page.start({ range: 'content', targetLanguage: 'zh-CN' })
    await settle()
    const link = document.querySelector<HTMLAnchorElement>('aside a')!
    const span = link.querySelector('span')!
    span.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(349)
    expect(shadow.textContent).toBe('')
    await vi.advanceTimersByTimeAsync(1)
    expect(shadow.querySelector('[role=tooltip]')?.textContent).toBe('Trang Chủ')
    span.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    expect(shadow.textContent).toBe('')
    link.focus()
    expect(shadow.textContent).toBe('Trang Chủ')
    page.stop()
    expect(shadow.textContent).toBe('')
    expect(document.querySelector('a[href="/shop"] span')?.getAttribute('title')).toBe('Official Store')
  })

  it('covers sidebar, main content, and footer comprehensively in translation-only mode and restores losslessly', async () => {
    document.body.innerHTML = WIKI_PAGE
    const originalHtml = document.body.innerHTML

    page.setTranslationOnly(true)
    page.start({ range: 'content', targetLanguage: 'zh-CN' })
    await settle()

    expect(document.querySelectorAll('.ara-translation')).toHaveLength(0)
    expect(document.querySelector('aside')!.textContent).toContain('译_Danh Mục')
    expect(document.querySelector('aside')!.textContent).toContain('译_Trang Chủ')
    expect(document.querySelector('article p')!.textContent).toBe(
      '译_Capture the pillar and earn guild points.',
    )
    expect(document.querySelector('footer')!.textContent).toBe('译_All rights reserved worldwide')
    // Protected metadata stays untouched in translation-only mode too.
    expect(document.querySelector('a[rel="author"]')!.textContent).toBe('NarutoAdmin')

    page.stop()
    expect(document.body.innerHTML).toBe(originalHtml)
  })

  it('picks up newly expanded sidebar items in bilingual mode and switches modes without losing state', async () => {
    document.body.innerHTML = WIKI_PAGE
    const originalHtml = document.body.innerHTML

    page.setTranslationOnly(false)
    page.start({ range: 'content', targetLanguage: 'zh-CN' })
    await settle()

    // Dynamically expand a submenu inside the sidebar.
    const li = document.createElement('li')
    li.innerHTML = '<a href="/farm"><span>Farm Vàng</span></a>'
    document.querySelector('aside nav ul')!.append(li)
    await settle()

    const farmSpan = document.querySelector('a[href="/farm"] span')!
    expect(farmSpan.textContent).toBe('译_Farm Vàng')
    expect(farmSpan.getAttribute('title')).toBeNull()
    expect(farmSpan.getAttribute(ORIGINAL_TEXT_ATTR)).toBe('Farm Vàng')
    expect(document.querySelectorAll('aside .ara-translation')).toHaveLength(0)

    // Switch to translation-only, then back to bilingual, then stop.
    page.setTranslationOnly(true)
    await settle()
    expect(farmSpan.textContent).toBe('译_Farm Vàng')
    expect(farmSpan.hasAttribute('title')).toBe(false)

    page.setTranslationOnly(false)
    await settle()
    expect(farmSpan.textContent).toBe('译_Farm Vàng')
    expect(farmSpan.getAttribute('title')).toBeNull()
    expect(farmSpan.getAttribute(ORIGINAL_TEXT_ATTR)).toBe('Farm Vàng')

    page.stop()
    li.remove()
    expect(document.body.innerHTML).toBe(originalHtml)
  })
})
