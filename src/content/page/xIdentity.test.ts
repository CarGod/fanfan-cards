// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://x.com/home"}
import { afterEach, describe, expect, it } from 'vitest'
import { collectUnits, directText, findUnitAt } from './walker.ts'
import { isRedundantTranslation } from '@/shared/language.ts'

declare const jsdom: { reconfigure(options: { url: string }): void }

const options = { range: 'all' as const, isHidden: () => false, fontFamilyOf: () => 'system-ui' }
const texts = () => collectUnits(document.body, options).map(u => u.text)
afterEach(() => { document.body.innerHTML = ''; jsdom.reconfigure({ url: 'https://x.com/home' }) })

describe('X identity rules', () => {
  it('skips authors at any nesting depth, including when scanning a subtree or hovering', () => {
    document.body.innerHTML = `<article>
      <div data-testid="User-Name"><div><a href="/OfficialLoganK"><div><span id="name">Logan Kilpatrick</span></div></a></div></div>
      <div data-testid="tweetText"><span id="reply">congrats!</span></div>
    </article>`
    expect(texts()).toEqual(['congrats!'])
    const name = document.querySelector('#name')!
    expect(collectUnits(name.parentElement!, options)).toEqual([])
    expect(findUnitAt(name, options)).toBeNull()
    expect(findUnitAt(document.querySelector('#reply'), options)?.text).toBe('congrats!')
  })
  it('keeps bios and mentions while skipping sidebar profile names', () => {
    document.body.innerHTML = `<aside><div data-testid="UserCell">
      <a href="/thsottiaux"><div><span>Tibo</span></div></a>
      <div><span>Codex &amp; ChatGPT </span><a href="/OpenAI">@OpenAI</a></div>
    </div></aside><article><div data-testid="tweetText">Thanks <a href="/OfficialLoganK">@OfficialLoganK</a>!</div></article>`
    expect(texts()).toEqual(['Codex & ChatGPT @OpenAI', 'Thanks @OfficialLoganK!'])
  })
  it('filters nested inline identity links but preserves topic and external links', () => {
    document.body.innerHTML = `<div><span><a href="/BrianRoemmele"><b>Brian Roemmele</b></a></span></div>
      <div><a href="/search?q=AI">NICE TO SEE YOU</a></div>
      <p><a href="https://example.com/Logan">Logan wrote this article.</a></p>`
    expect(texts()).toEqual(['NICE TO SEE YOU', 'Logan wrote this article.'])
  })
  it('does not guess from capitalization, short length, or a sentence-like display name', () => {
    document.body.innerHTML = `<div data-testid="UserName"><h2>I love building products</h2></div>
      <div data-testid="tweetText">Logan Kilpatrick announced a product.</div>
      <div data-testid="tweetText">lmao</div><div data-testid="tweetText">NICE TO SEE YOU</div>`
    expect(texts()).toEqual(['Logan Kilpatrick announced a product.', 'lmao', 'NICE TO SEE YOU'])
    expect(findUnitAt(document.querySelector('h2'), options)).toBeNull()
  })
  it.each(['https://twitter.com/home', 'https://mobile.x.com/home'])('also supports %s', url => {
    jsdom.reconfigure({ url })
    document.body.innerHTML = '<div data-testid="User-Name"><span>Tibo</span></div><p>Hello world</p>'
    expect(texts()).toEqual(['Hello world'])
  })
  it.each(['https://example.com', 'https://x.com.example.com'])('leaves other sites unchanged: %s', url => {
    jsdom.reconfigure({ url })
    document.body.innerHTML = '<div data-testid="User-Name"><span>Tibo</span></div><p><a href="/Logan">Logan Kilpatrick</a></p>'
    expect(texts()).toEqual(['Tibo', 'Logan Kilpatrick'])
  })
  it('skips a live host avatar row without dropping the broadcast title', () => {
    document.body.innerHTML = `<div data-testid="sidebarColumn"><button>
      <div><div data-testid="UserAvatar-Container-unknown"></div><span><span id="host">Brian Roemmele</span></span></div>
      <div>LIVE! SCI-FI | SCI-FACT - MOVIE | RADIO 24/7</div>
    </button></div>`
    expect(texts()).toEqual(['LIVE! SCI-FI | SCI-FACT - MOVIE | RADIO 24/7'])
    expect(findUnitAt(document.querySelector('#host'), options)).toBeNull()
  })
  it('applies to newly inserted feed rows' , () => {
    document.body.innerHTML = '<div data-testid="tweetText">First post</div>'
    expect(texts()).toEqual(['First post'])
    document.body.insertAdjacentHTML('beforeend', '<div data-testid="User-Name"><span>WorldofAI</span></div><div data-testid="tweetText">Second post</div>')
    expect(texts()).toEqual(['First post', 'Second post'])
  })
  it('preserves a mention nested inside a prose inline wrapper', () => {
    document.body.innerHTML = '<div data-testid="tweetText"><span>Thanks <a href="/theo">@theo</a>!</span></div>'
    expect(directText(document.body.firstElementChild!)).toBe('Thanks @theo!')
  })

  it('skips X left-sidebar account switcher & typeahead users while keeping nav Profile label', () => {
    document.body.innerHTML = `<header role="banner">
      <nav role="navigation">
        <a href="/home"><span>Home</span></a>
        <a href="/grok"><span>Grok</span></a>
        <a href="/luffyliu" data-testid="AppTabBar_Profile_Link"><span>Profile</span></a>
      </nav>
      <button data-testid="SideNav_AccountSwitcher_Button">
        <span>Luffy Liu</span><span>@luffyliu</span>
      </button>
    </header>
    <div data-testid="TypeaheadUser"><span>Elad Gil</span><span>@eladgil</span></div>`
    expect(texts()).toEqual(['Home Grok Profile'])
  })
})

describe('blog and forum identity protection', () => {
  it('protects blog/forum author names while keeping bios, navigation and article prose', () => {
    jsdom.reconfigure({ url: 'https://blog.example.com/posts/architecture' })
    document.body.innerHTML = `
      <aside><nav><a href="/guides">Guides</a> <a href="/user/settings">Settings</a></nav></aside>
      <div class="byline">
        <a rel="author" href="/author/jane-doe">Jane Doe</a>
        <span class="author-name">Alex Mercer</span>
        <a href="/@dan_abramov">Dan Abramov</a>
        <a href="/u/spez">spez</a>
        <a href="/user/alice_dev">Alice Dev</a>
        <a class="hnuser" href="/user?id=pg">pg</a>
        <a data-hovercard-type="user" href="/torvalds">torvalds</a>
        <span class="names"><span class="username">sam</span><span class="full-name">Sam Saffron</span></span>
      </div>
      <div itemprop="author">
        <span itemprop="name">Elad Gil</span>
        <p itemprop="description">Writes about startups and AI infrastructure.</p>
      </div>
      <span itemprop="author">Paul Graham</span>
      <article><p>Read this guide carefully before migrating.</p></article>`

    expect(texts()).toEqual([
      'Guides Settings',
      'Writes about startups and AI infrastructure.',
      'Read this guide carefully before migrating.',
    ])
  })
})

describe('numbered duplicate responses', () => {
  it.each(['Tibo', 'Logan Kilpatrick', 'Theo - t3.gg', 'WorldofAI'])('rejects an echoed batch number for %s', name => {
    expect(isRedundantTranslation(name, `[1] ${name}`)).toBe(true)
  })
  it('keeps meaningful translations and numbered source content', () => {
    expect(isRedundantTranslation('congrats!', '[1] 恭喜！')).toBe(false)
    expect(isRedundantTranslation('[1] Tibo', '[2] Tibo')).toBe(false)
  })
})
