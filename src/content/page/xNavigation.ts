export const X_HOST = /^(?:www\.|mobile\.)?(?:x\.com|twitter\.com)$/i

const isX = (element: Element) => X_HOST.test(element.ownerDocument.location?.hostname ?? '')

export function isXNavigationFrame(element: Element): boolean {
  return element.hasAttribute('data-app-frame-nav') && isX(element)
}

const NAV_CONTROL = '[data-app-frame-nav] nav > :is(a, button)[aria-label]'
const POST = '[data-app-frame-nav] a[href="/compose/post"][aria-label]'

/** X labels its controls with aria-label, so the visible caption is aria-hidden.
 * Only admit the caption wrapper, never the icon/badge beside it or a hidden rail. */
export function isXCaptionWrapper(element: Element): boolean {
  if (element.tagName !== 'SPAN' || !isX(element)) return false
  if (element.querySelector(':scope > span[data-label]') && element.closest(NAV_CONTROL)) return true
  return !!element.parentElement?.matches(POST) && !element.children.length && !!element.textContent?.trim()
}

/** The signed-in user's Profile tab itself links to /<handle>. */
export function isXNavigationLink(link: Element): boolean {
  return link.matches(NAV_CONTROL) && !!link.querySelector('span[data-label]')
}

// Ambiguous single words (Post, Money) and brands (Grok) need UI context.
// Keep these local to X's label nodes, never the shared page translation cache.
const labels = new Map<string, [string, string]>([
  ['Home', ['首页', '首頁']],
  ['Explore', ['探索', '探索']],
  ['Notifications', ['通知', '通知']],
  ['Chat', ['聊天', '聊天']],
  ['Calls', ['通话', '通話']],
  ['Grok', ['Grok 助手', 'Grok 助手']],
  ['Subscription', ['订阅', '訂閱']],
  ['Money', ['钱包', '錢包']],
  ['History', ['历史记录', '歷史紀錄']],
  ['Profile', ['个人资料', '個人資料']],
  ['More', ['更多', '更多']],
  ['Post', ['发帖', '發文']],
])

export function xNavigationTranslation(element: Element, text: string, target = 'zh-CN'): string | undefined {
  if (target !== 'zh-CN' && target !== 'zh-TW') return
  const pair = labels.get(text)
  if (!pair || !isX(element)) return
  if (text === 'Post' ? element.parentElement?.matches(POST)
    : element.getAttribute('data-label') === text && element.closest(NAV_CONTROL)) {
    return pair[target === 'zh-CN' ? 0 : 1]
  }
}
