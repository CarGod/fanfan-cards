// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { InPlaceText } from './inPlaceText.ts'
import { PageTranslator } from './pageTranslator.ts'
import { sendMessage } from '@/services/messaging.ts'

vi.mock('@/services/messaging.ts', () => ({ sendMessage: vi.fn() }))
const send = vi.mocked(sendMessage)
const settle = () => vi.advanceTimersByTimeAsync(650)
let page: PageTranslator
beforeEach(() => {
  vi.useFakeTimers()
  send.mockReset().mockImplementation(async (_type, payload) => ({
    translations: (payload as { texts: string[] }).texts.map(text => '译_' + text),
  }))
  page = new PageTranslator()
  page.setTranslationOnly(true)
})
afterEach(() => {
  page.stop()
  document.body.replaceChildren()
  vi.useRealTimers()
})

it('keeps controls, icons, text nodes, inline layout and listeners in place', async () => {
  document.body.innerHTML = `<main><h2 style="position:absolute; clip:rect(1px, 1px, 1px, 1px)">Keyboard shortcuts</h2>
    <div role="tablist" style="display:grid"><a role="tab" href="#account"><span>Account information</span><svg><title>Arrow icon</title></svg></a>
    <button> Help <em>Center</em> now </button><button hidden>Hidden action</button></div>
    <div contenteditable="true"><span>Unsent draft</span></div><p translate="no">Native label</p></main>`
  const html = document.body.innerHTML
  const nodes = [...document.body.querySelectorAll('*')]
  const label = document.querySelector('a span')!.firstChild!
  const button = document.querySelector('button')!
  const click = vi.fn()
  button.addEventListener('click', click)
  button.focus()
  page.toggle({ range: 'all' })
  await settle()

  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0]![1]).toMatchObject({ texts: ['Account information', 'Help', 'Center', 'now'] })
  expect([...document.body.querySelectorAll('*')].every((el, i) => el === nodes[i])).toBe(true)
  expect(label).toBe(document.querySelector('a span')!.firstChild)
  expect(label.textContent).toBe('译_Account information')
  expect(button.textContent).toBe(' 译_Help 译_Center 译_now ')
  expect(document.activeElement).toBe(button)
  button.click()
  expect(click).toHaveBeenCalledOnce()
  page.toggle()
  expect(document.body.innerHTML).toBe(html)
})

it('follows reused and replaced text and restores the newest site value', async () => {
  document.body.innerHTML = '<a href="#settings">Settings</a><button>Show less</button>'
  page.start()
  await settle()
  const link = document.querySelector('a')!
  const text = link.firstChild as Text
  text.data = 'Resources'
  document.querySelector('button')!.textContent = 'Show more'
  await settle()
  expect(text.data).toBe('译_Resources')
  expect(document.querySelector('button')!.textContent).toBe('译_Show more')
  text.data = 'Reused before restore'
  page.stop()
  expect(link.textContent).toBe('Reused before restore')
  expect(document.querySelector('button')!.textContent).toBe('Show more')
})

it('discards late replies when a site reuses a node or the reader restores the page', async () => {
  const pending: ((value: { translations: string[] }) => void)[] = []
  send.mockImplementation(() => new Promise(resolve => pending.push(resolve)))
  document.body.innerHTML = '<button>First label</button>'
  const text = document.querySelector('button')!.firstChild as Text
  page.start()
  await vi.advanceTimersByTimeAsync(1)
  text.data = 'Second label'
  pending[0]!({ translations: ['旧译文'] })
  await settle()
  expect(text.data).toBe('Second label')
  page.stop()
  page.start()
  await vi.advanceTimersByTimeAsync(1)
  pending[2]!({ translations: ['新译文'] })
  pending[1]!({ translations: ['另一个过期结果'] })
  await settle()
  expect(text.data).toBe('新译文')
  page.stop()
  expect(text.data).toBe('Second label')
})

it('supports changing display mode while page translation is active', async () => {
  document.body.innerHTML = '<p>Help Center</p>'
  page.setTranslationOnly(false)
  page.start()
  await settle()
  expect(document.querySelector('.ara-translation')?.textContent).toBe('译_Help Center')
  page.setTranslationOnly(true)
  await settle()
  expect(document.querySelector('p')!.textContent).toBe('译_Help Center')
  expect(document.querySelector('.ara-translation')).toBeNull()
  page.setTranslationOnly(false)
  await settle()
  expect(document.querySelector('p')!.textContent).toBe('Help Center')
  expect(document.querySelectorAll('.ara-translation')).toHaveLength(1)
  expect(send).toHaveBeenCalledOnce()
})

it('skips a label that becomes an editor while the translation is pending', async () => {
  let answer!: (value: { translations: string[] }) => void
  send.mockImplementation(() => new Promise(resolve => { answer = resolve }))
  document.body.innerHTML = '<section><span>Article title</span></section>'
  page.start()
  await vi.advanceTimersByTimeAsync(1)
  document.querySelector('section')!.setAttribute('contenteditable', 'true')
  answer({ translations: ['文章标题'] })
  await settle()
  expect(document.querySelector('span')!.textContent).toBe('Article title')
})

it('preserves inline spaces and original source whitespace on restore', async () => {
  document.body.innerHTML = '<p>  An   ordinary\n    line.  </p><p style="white-space:pre-wrap">First line\n\nSecond line</p>'
  const original = document.body.innerHTML
  page.start()
  await settle()
  expect(send.mock.calls[0]![1]).toMatchObject({ texts: ['An ordinary line.', 'First line\n\nSecond line'] })
  expect(document.querySelector('p')!.textContent).toBe('  译_An ordinary line.  ')
  page.stop()
  expect(document.body.innerHTML).toBe(original)
})

const pending = '[data-ara-translating="1"]'
const flash = '[data-ara-translated-flash="1"]'
const feedback = '[data-ara-translating], [data-ara-translated-flash]'

it.each(['div data-testid="tweetText"', 'p', 'li', 'a'])(
  'shares one indicator across text nodes in <%s> until the last reply',
  (tag) => {
    document.body.innerHTML = `<${tag}>First phrase <em>Second phrase</em> Last phrase</${tag.split(' ')[0]}>`
    const host = document.body.firstElementChild!
    const text = new InPlaceText()
    const units = text.collect({})
    expect(units).toHaveLength(3)
    expect(document.querySelector(feedback)).toBeNull()
    for (const unit of units) text.beginTranslation(unit)
    expect([...document.querySelectorAll(pending)]).toEqual([host])
    expect(text.fill(units[1]!, '第二段')).toBe('filled')
    text.endTranslation(units[1]!)
    text.endTranslation(units[1]!) // duplicate cleanup cannot retire a sibling
    expect(text.fill(units[0]!, '')).toBe('rejected')
    text.endTranslation(units[0]!)
    expect(host.matches(pending)).toBe(true)
    expect(host.matches(flash)).toBe(false)
    text.endTranslation(units[2]!)
    expect(host.matches(pending)).toBe(false)
    expect(host.matches(flash)).toBe(true)

    const end = (animationName: string) =>
      Object.assign(new Event('animationend', { bubbles: true }), { animationName })
    host.firstElementChild!.dispatchEvent(end('ara-translated-flash'))
    host.dispatchEvent(end('site-animation'))
    expect(host.matches(flash)).toBe(true)
    host.dispatchEvent(end('ara-translated-flash'))
    expect(document.querySelector(feedback)).toBeNull()
    text.restore()
  },
)

it('expires a flash without an animation event and never flashes cached or rejected text', () => {
  document.body.innerHTML = '<p>In flight</p><p>Rejected</p><p>Local label</p>'
  const text = new InPlaceText()
  const units = text.collect({})
  text.beginTranslation(units[0]!)
  text.beginTranslation(units[1]!)
  text.fill(units[0]!, '完成')
  text.fill(units[1]!, '')
  text.fill(units[2]!, '本地')
  for (const unit of units) text.endTranslation(unit)
  expect([...document.querySelectorAll(feedback)]).toEqual([units[0]!.element])
  expect(units[0]!.element.matches(flash)).toBe(true)
  vi.advanceTimersByTime(300)
  expect(document.querySelector(feedback)).toBeNull()
})

it('releases replaced or detached hosts without letting late replies clear new work', () => {
  document.body.innerHTML = '<p>Old label</p>'
  const text = new InPlaceText()
  const old = text.collect({})[0]!
  text.beginTranslation(old)
  old.node.data = 'New label'
  const next = text.collect({})[0]!
  expect(old.element.matches(feedback)).toBe(false)
  text.beginTranslation(next)
  text.endTranslation(old)
  expect(next.element.matches(pending)).toBe(true)
  next.element.remove()
  text.collect({})
  expect(next.element.matches(feedback)).toBe(false)
})

it('clears pending and flashing hosts on pause, keeping completed translations for resume', () => {
  document.body.innerHTML = '<p>Complete text</p><p>Remaining text</p>'
  const text = new InPlaceText()
  const units = text.collect({})
  for (const unit of units) text.beginTranslation(unit)
  text.fill(units[0]!, '已完成')
  text.endTranslation(units[0]!)
  text.pause()
  expect(document.querySelector(feedback)).toBeNull()
  expect(units[0]!.node.data).toBe('已完成')
  const resumed = text.collect({})
  expect(resumed.map(unit => unit.text)).toEqual(['Remaining text'])
  text.beginTranslation(resumed[0]!)
  text.endTranslation(units[1]!)
  expect(resumed[0]!.element.matches(pending)).toBe(true)
  text.restore()
  expect(document.body.innerHTML).toBe('<p>Complete text</p><p>Remaining text</p>')
})

it('keeps only the pending hint when motion is reduced', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
  try {
    document.body.innerHTML = '<p>Translated without a flash</p>'
    const text = new InPlaceText()
    const unit = text.collect({})[0]!
    text.beginTranslation(unit)
    expect(unit.element.matches(pending)).toBe(true)
    text.fill(unit, '静态翻译')
    text.endTranslation(unit)
    expect(document.querySelector(feedback)).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})
