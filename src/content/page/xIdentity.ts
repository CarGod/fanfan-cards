import { X_HOST, isXNavigationLink } from './xNavigation.ts'

/** X identity labels are UI metadata, even when a display name is a sentence. */
const IDENTITY =
  '[data-testid="User-Name"], [data-testid="UserName"], ' +
  '[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="TypeaheadUser"], ' +
  '[data-app-frame-nav] button[aria-label="Account menu"], ' +
  '[data-app-frame-nav] button[aria-haspopup="menu"]:has(.x-avatar)'
// Live cards have no profile link: only the row directly holding an avatar is identity.
const LIVE_IDENTITY = '[data-testid="sidebarColumn"] button div:has(> [data-testid^="UserAvatar-Container-"])'
const PROSE = '[data-testid="tweetText"], [data-testid="UserDescription"], p, blockquote'
const RESERVED_ROUTES = new Set([
  'home', 'explore', 'notifications', 'messages', 'search', 'settings', 'compose',
  'i', 'login', 'logout', 'signup', 'tos', 'privacy', 'jobs', 'about', 'download',
  'bookmarks', 'lists', 'communities', 'premium', 'grok', 'verified',
])

export function isXIdentity(element: Element): boolean {
  const location = element.ownerDocument.location
  if (!location || !X_HOST.test(location.hostname)) return false
  if (element.closest(IDENTITY)) return true
  // Mentions are part of the sentence; never remove them from tweet/bio input.
  if (element.closest(PROSE)) return false
  // The left-nav Profile link points to `/<current_user>` but its label is UI nav, not a name.
  if (element.closest('[data-testid="AppTabBar_Profile_Link"]')) return false
  if (element.closest(LIVE_IDENTITY)) return true
  const link = element.closest('a[href]')
  if (!link || isXNavigationLink(link)) return false
  // Author rows can split @ and the name into separate Text nodes. Prefer
  // their explicit context over the route heuristic, even for e.g. /grok.
  const inAuthorRow = !!link.closest('article [data-anchor-to-hovered-child]')
  // Sidebar bios lack UserDescription; keep their inline @mentions too.
  if (/^@[a-zA-Z0-9_]{1,15}$/.test(link.textContent?.trim() ?? '')) return inAuthorRow
  try {
    const url = new URL(link.getAttribute('href')!, location.href)
    if (!X_HOST.test(url.hostname)) return false
    const match = /^\/([a-zA-Z0-9_]{1,15})\/?$/.exec(url.pathname)
    return !!match && (inAuthorRow || !RESERVED_ROUTES.has(match[1]!.toLowerCase()))
  } catch {
    return false
  }
}

/**
 * Author/username selectors shared across blogs, forums and code hosts.
 *
 * Deliberately high-precision: only unambiguous semantic markup (`rel="author"`,
 * schema.org `itemprop="author"` name, GitHub hovercards, HN/Reddit/Discourse/
 * WordPress/Medium/Substack author elements) and explicit user-profile paths
 * (`/@handle`, `/u/name`, `/user/name`, `/author/slug`).
 */
const AUTHOR_IDENTITY_SELECTOR = [
  'a[rel~="author"]',
  '[itemprop="author"] [itemprop="name"]',
  'a.hnuser',
  'a[data-hovercard-type="user"]',
  'a[data-hovercard-type="organization"]',
  'a[data-user-card]',
  '.names .username',
  '.names .full-name',
  '.user-details > a',
  '.author-name',
  '.byline-name',
  '.comment-author .fn',
  '.vcard .fn',
  '[data-testid="author-link"]',
  '[data-testid="authorName"]',
  '[data-testid="post_author_link"]',
  '[data-testid="comment_author_link"]',
  '[data-testid="user-display-name"]',
  '[data-testid="username"]',
  '[data-testid="profile-name"]',
].join(', ')

const RESERVED_PROFILE_SLUGS = new Set([
  'profile', 'settings', 'account', 'login', 'logout', 'signup', 'register',
  'new', 'edit', 'admin', 'me', 'dashboard', 'notifications', 'messages',
  'bookmarks', 'billing', 'security', 'preferences', 'all', 'list', 'index', 'search',
])

const GENERIC_PROFILE_LABELS = new Set([
  'profile', 'my profile', 'settings', 'account', 'sign in', 'log in', 'login',
  'sign up', 'register', 'authors', 'all authors', 'users', 'members', 'author',
  'view profile', 'edit profile',
])

const BLOCK_PROSE_CHILD = 'p, div, article, section, blockquote, ul, ol, h1, h2, h3, [itemprop="description"]'

function isLeafAuthorContainer(element: Element): boolean {
  const author = element.closest('[itemprop="author"]')
  if (!author) return false
  if (author.querySelector(BLOCK_PROSE_CHILD)) return false
  const text = author.textContent?.trim() ?? ''
  return text.length > 0 && text.length <= 60
}

function isProfileLink(element: Element): boolean {
  const link = element.closest('a[href]')
  if (!link) return false
  const text = link.textContent?.trim() ?? ''
  if (!text || text.length > 50 || /[.?!。？！]/.test(text)) return false
  if (text.split(/\s+/).length > 5) return false
  if (GENERIC_PROFILE_LABELS.has(text.toLowerCase())) return false
  const location = element.ownerDocument.location
  const base = location?.href || element.ownerDocument.baseURI || 'https://example.invalid/'
  try {
    const url = new URL(link.getAttribute('href')!, base)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    if (/^\/@[a-zA-Z0-9._-]{1,39}\/?$/.test(url.pathname)) return true
    const match = /^\/(?:u|user|users|author|authors)\/([a-zA-Z0-9._-]{1,39})\/?$/i.exec(url.pathname)
    return !!match && !RESERVED_PROFILE_SLUGS.has(match[1]!.toLowerCase())
  } catch {
    return false
  }
}

export function isBlogOrForumIdentity(element: Element): boolean {
  // Never strip an author link out of the middle of a prose sentence.
  if (element.closest(PROSE)) return false
  if (element.closest(AUTHOR_IDENTITY_SELECTOR)) return true
  if (isLeafAuthorContainer(element)) return true
  return isProfileLink(element)
}

export function isProtectedIdentity(element: Element): boolean {
  return isXIdentity(element) || isBlogOrForumIdentity(element)
}
