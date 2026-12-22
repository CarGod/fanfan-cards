// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  batchUnits,
  collectUnits,
  materializeTranslationUnit,
  SEGMENT_SOURCE_CLASS,
  TRANSLATION_CLASS,
} from './walker.ts'

/**
 * jsdom does no layout, so the walker takes its layout inputs as injectable
 * functions. Everything below tests the part that actually decides what gets
 * sent to a model — which is where a mistake corrupts someone's page.
 */
function parse(html: string): Element {
  document.body.innerHTML = html
  return document.body
}

const noLayout = {
  isHidden: () => false,
  heightOf: () => 100,
  viewportHeight: 800,
  fontFamilyOf: () => 'system-ui',
  range: 'all' as const,
  targetLanguage: 'zh-CN',
}

function textsOf(html: string, options = {}) {
  return collectUnits(parse(html), { ...noLayout, ...options }).map((unit) => unit.text)
}

describe('collectUnits', () => {
  it('treats an element that directly holds text as one unit', () => {
    expect(textsOf('<p>Hello world</p>')).toEqual(['Hello world'])
  })

  it('folds inline children into their parent instead of splitting them', () => {
    expect(textsOf('<p>A <b>bold</b> and <a href="#">linked</a> sentence.</p>')).toEqual([
      'A bold and linked sentence.',
    ])
  })

  it('splits a container that holds both its own text and block children', () => {
    expect(textsOf('<div>Intro text<p>First</p><p>Second</p></div>')).toEqual([
      'Intro text',
      'First',
      'Second',
    ])
  })

  // Translating code samples corrupts them, and icon-font ligatures are glyph
  // names rather than words.
  it('never walks into code, pre, scripts or form controls', () => {
    expect(textsOf('<pre>const x = 1</pre><code>npm run build</code>')).toEqual([])
    expect(textsOf('<p>Real text</p><script>var a = "text"</script>')).toEqual(['Real text'])
    expect(textsOf('<textarea>draft</textarea><input value="x">')).toEqual([])
  })

  it('honours translate="no" and .notranslate, including on ancestors', () => {
    expect(textsOf('<p translate="no">Leave me</p>')).toEqual([])
    expect(textsOf('<div class="notranslate"><p>Inside</p></div>')).toEqual([])
  })

  // Our own output is marked notranslate; without this the translator would
  // translate its own translations on the next pass.
  it('never picks up its own output', () => {
    expect(textsOf(`<div class="${TRANSLATION_CLASS}">译文</div>`)).toEqual([])
  })

  it('skips hidden elements', () => {
    const hidden = (element: Element) => element.tagName === 'ASIDE'
    expect(textsOf('<p>Shown</p><aside>Hidden</aside>', { isHidden: hidden })).toEqual(['Shown'])
  })

  it('ignores fragments with no letters at all', () => {
    expect(textsOf('<p>—</p><p>3.14</p><p>Real</p>')).toEqual(['Real'])
  })

  /**
   * The failure mode this guards: a flat container holding an entire article
   * becomes one unit, so viewport gating has nothing to gate and the whole page
   * is queued at once (read-frog hit this on docs.docker.com).
   */
  it('descends into a container too tall to be one unit', () => {
    const html = '<div>Huge intro<p>One</p><p>Two</p></div>'
    const tall = { ...noLayout, heightOf: (el: Element) => (el.tagName === 'DIV' ? 9000 : 50) }
    expect(textsOf(html, tall)).toEqual(['One', 'Two'])
  })

  it('still emits a tall element that has no block children to descend into', () => {
    const tall = { ...noLayout, heightOf: () => 9000 }
    expect(textsOf('<p>One very long paragraph</p>', tall)).toEqual(['One very long paragraph'])
  })
})

describe('what is worth translating', () => {
  // The x.com failure in one test: a Chinese UI got a duplicate Chinese line
  // under every nav item, and every @handle was echoed back verbatim.
  it('skips text already in the reader’s language, and skips handles', () => {
    expect(textsOf('<p>主页</p><p>Home</p>')).toEqual(['Home'])
    expect(textsOf('<p>@BytePlusGlobal</p><p>Arena.ai</p><p>Real prose here</p>')).toEqual([
      'Real prose here',
    ])
  })

  it('skips ligature icon fonts, whose text nodes are glyph names', () => {
    const iconish = { fontFamilyOf: (el: Element) => (el.tagName === 'I' ? 'Material Icons' : 'ui') }
    expect(textsOf('<p>Real text</p><div><i>keyboard_return</i></div>', iconish)).toEqual([
      'Real text',
    ])
  })

  it('skips screen-reader-only text, which has nowhere visible to go', () => {
    expect(textsOf('<span class="sr-only">Skip to content</span><p>Body</p>')).toEqual(['Body'])
  })
})

describe('translation range', () => {
  const html =
    '<nav><a href="#">Home</a> <a href="#">Explore</a></nav>' +
    '<aside><a href="#guide">Guide</a></aside>' +
    '<main><p>The actual article body.</p></main>' +
    '<footer>All rights reserved worldwide</footer>'

  it('keeps navigation and sidebars while skipping footer boilerplate in content range', () => {
    expect(textsOf(html, { range: 'content' })).toEqual([
      'Home Explore',
      'Guide',
      'The actual article body.',
    ])
  })

  it('separates compact navigation/sidebar/button chrome from bilingual prose when skipCompact is set', () => {
    const layout =
      '<div class="has-sidebar">' +
      '<aside class="sidebar"><a href="#">Trang Chủ</a></aside>' +
      '<div class="nav-menu"><a href="#">Cửa Hàng</a></div>' +
      '<main><article><header><h1>The headline itself</h1></header>' +
      '<aside class="callout"><p>Article callout prose.</p></aside>' +
      '<p>The actual article body.</p><button>Show more</button></article></main>' +
      '<footer>All rights reserved worldwide</footer>' +
      '</div>'
    expect(textsOf(layout, { range: 'content', skipCompact: true })).toEqual([
      'The headline itself',
      'Article callout prose.',
      'The actual article body.',
    ])
  })

  it('translates footer boilerplate too when range is all', () => {
    expect(textsOf(html, { range: 'all' })).toEqual([
      'Home Explore',
      'Guide',
      'The actual article body.',
      'All rights reserved worldwide',
    ])
  })

  // Sites do put the headline in a <header> inside the article; skipping that
  // would lose the one line the reader most wants (read-frog's #940).
  it('keeps chrome that lives inside the article', () => {
    const withHeader = '<article><header><h1>The headline itself</h1></header><p>Body</p></article>'
    expect(textsOf(withHeader, { range: 'content' })).toEqual(['The headline itself', 'Body'])
  })

  it('skips ARIA code blocks and interactive code editors', () => {
    const codeHtml =
      '<div role="code"><span>const value = 42</span></div>' +
      '<div class="monaco-editor"><span>function render() {}</span></div>' +
      '<div class="CodeMirror"><span>SELECT * FROM users</span></div>' +
      '<p>Readable prose</p>'
    expect(textsOf(codeHtml)).toEqual(['Readable prose'])
  })
})

describe('batchUnits', () => {
  const unit = (text: string) => ({ element: document.createElement('p'), text })

  it('bounds a batch by count', () => {
    const batches = batchUnits(Array.from({ length: 25 }, (_, i) => unit(`p${i}`)), { maxUnits: 10 })
    expect(batches.map((batch) => batch.length)).toEqual([10, 10, 5])
  })

  it('bounds a batch by characters', () => {
    const batches = batchUnits([unit('a'.repeat(80)), unit('b'.repeat(80))], { maxChars: 100 })
    expect(batches).toHaveLength(2)
  })

  // Dropping or truncating it would silently lose page content.
  it('gives an oversized paragraph its own batch rather than dropping it', () => {
    const batches = batchUnits([unit('x'.repeat(5000)), unit('short')], { maxChars: 100 })
    expect(batches[0]).toHaveLength(1)
    expect(batches[0]![0]!.text).toHaveLength(5000)
  })
})

describe('line structure', () => {
  // A single break is a line inside one paragraph (address, poem, social post),
  // while a blank line is a real visual paragraph boundary.
  it('keeps a single <br> as line structure instead of over-splitting it', () => {
    const html = '<div>BIG NEWS: launches AI<br>MORE INFO: here<br>Invited: @nero_eth</div>'
    expect(textsOf(html)).toEqual(['BIG NEWS: launches AI\nMORE INFO: here\nInvited: @nero_eth'])
  })

  it('splits visual paragraphs separated by <br><br>, including mixed inline nodes', () => {
    const html = `<p id="article">
      You can use <a href="#">gift card balances</a> for purchases. <b>Mobile purchases are excluded.</b>
      <!-- a template marker must not join or erase paragraphs --><br> \n <!-- gap --> <br>
      Note that you cannot choose how much balance to use for a specific purchase.
      <br><br>
      Trials and promotions may still require a payment method.<br>
      Check the amount before confirming.
    </p>`

    const units = collectUnits(parse(html), noLayout)
    expect(units.map((unit) => unit.text)).toEqual([
      'You can use gift card balances for purchases. Mobile purchases are excluded.',
      'Note that you cannot choose how much balance to use for a specific purchase.',
      'Trials and promotions may still require a payment method.\nCheck the amount before confirming.',
    ])
    expect(units.every((unit) => unit.pendingVisualSegment)).toBe(true)
  })

  it('materialises each visual paragraph as a reversible, independent source', () => {
    const root = parse('<p id="article">First paragraph.<br><br>Second paragraph.</p>')
    const units = collectUnits(root, noLayout).map(materializeTranslationUnit)

    expect(units.map((unit) => unit.element.className)).toEqual([
      SEGMENT_SOURCE_CLASS,
      SEGMENT_SOURCE_CLASS,
    ])
    expect(document.querySelectorAll(`.${SEGMENT_SOURCE_CLASS}`)).toHaveLength(2)
    expect(document.getElementById('article')?.textContent).toContain('First paragraph.')
    expect(document.getElementById('article')?.textContent).toContain('Second paragraph.')
  })

  it('still collapses ordinary runs of whitespace inside a line', () => {
    expect(textsOf('<p>  A   sentence\n  with   spacing.  </p>')).toEqual(['A sentence with spacing.'])
  })
})
