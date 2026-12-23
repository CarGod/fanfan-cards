// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryAdapter, setStorageAdapter } from '@/storage/area.ts'
import { getSettings, saveSettings } from '@/storage/repositories/settingsRepo.ts'
import { isChristmasSeason } from '@/shared/theme.ts'
import { setLanguage } from '@/i18n/index.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/configuration/state.ts', () => ({
  getConfigState: vi.fn(async () => ({ setupComplete: true, mode: 'browser' })),
}))

const { Popup } = await import('./Popup.tsx')

let container: HTMLDivElement
let root: Root

function setupChrome(options: {
  translating: boolean
  shortcut?: string | undefined
  pingFails?: boolean
  tabId?: number | null
  live?: boolean
}) {
  const host = 'naruto.my'
  const sessionKey = `ara:translateHost:${host}`
  const tab =
    options.tabId === null
      ? undefined
      : { id: options.tabId ?? 7, url: `https://${host}/guide` }

  ;(globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: {
      getManifest: () => ({ version: '3.0.1' }),
      openOptionsPage: vi.fn(async () => undefined),
      getURL: (path: string) => `chrome-extension://test/${path}`,
    },
    commands: {
      getAll: vi.fn(async () =>
        options.shortcut !== undefined ? [{ name: 'translate-page', shortcut: options.shortcut }] : [],
      ),
    },
    tabs: {
      query: vi.fn(async () => (tab ? [tab] : [])),
      sendMessage: vi.fn(async (_id: number, message: { type: string }) => {
        if (options.pingFails) throw new Error('Receiving end does not exist')
        if (options.live) return message.type === 'content/ping'
          ? { translating: true, translated: 4, hasVideo: true, hits: 3 }
          : { translating: false }
        return undefined
      }),
      create: vi.fn(async () => undefined),
      reload: vi.fn(async () => undefined),
    },
    storage: {
      session: {
        get: vi.fn(async () => ({ [sessionKey]: options.translating })),
      },
    },
  }
}

async function renderPopup() {
  await act(async () => {
    root.render(<Popup />)
  })
  // Flush async chrome.tabs.query + chrome.storage.session.get microtasks.
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  setLanguage('zh-CN')
  setStorageAdapter(createMemoryAdapter())
  document.documentElement.dataset.edition = 'default'
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  setStorageAdapter(null)
  vi.useRealTimers()
})

const button = (selector: string) => container.querySelector<HTMLButtonElement>(selector)!

describe('Popup controls', () => {
  it('fits a 344px column with no scrolling or hidden root overflow', () => {
    const styles = readFileSync('src/popup/popup.css', 'utf8')
    const shell = styles.match(/\.popup\s*\{([^}]+)\}/)?.[1]
    expect(shell).toContain('width: 344px')
    expect(shell).not.toContain('overflow')
    expect(styles).toMatch(/\.ff-xmas-update-banner \{\s+height: 36px/)
    expect(styles).toMatch(/\.popup-hero\[data-active="true"\] \{\s+background: var\(--hero-active\)/)
  })

  it('keeps the inactive hero neutral with one solid review action', async () => {
    setupChrome({ translating: false, shortcut: '⌥A' })
    await renderPopup()
    const hero = button('.popup-translate')
    expect(hero.textContent).toContain('翻译整页')
    expect(hero.getAttribute('aria-pressed')).toBe('false')
    expect(hero.disabled).toBe(false)
    expect(container.querySelector('.popup-page-key kbd')?.textContent).toBe('⌥A')
    expect(container.querySelector('.popup-paragraph-key')?.textContent).toContain('悬停段落 +')
    expect(container.querySelector('.popup-paragraph-key kbd')?.textContent).toContain('`')
    expect(container.querySelector('.popup-hero[data-active=true], .popup-modes .btn, select')).toBeNull()
    expect(container.querySelectorAll('.popup-modes [role=tab]')).toHaveLength(2)
    expect(button('.popup-modes [role=tab]:first-child').getAttribute('aria-selected')).toBe('true')
    expect([...container.querySelectorAll('.btn-primary')]).toEqual([button('.popup-pulse .btn-primary')])
  })

  it('persists display mode changes while page translation is off and syncs with settings updates', async () => {
    setupChrome({ translating: false, shortcut: '⌥A' })
    await renderPopup()
    expect(container.querySelector('.popup-modes .btn')).toBeNull()
    await act(async () => button('.popup-modes [role=tab]:last-child').click())
    expect((await getSettings()).translationMode).toBe('translationOnly')
    expect(button('.popup-modes [role=tab]:last-child').getAttribute('aria-selected')).toBe('true')
    await act(async () => { await saveSettings({ translationMode: 'bilingual' }) })
    expect(button('.popup-modes [role=tab]:first-child').getAttribute('aria-selected')).toBe('true')
  })

  it('keeps the display mode toggle usable on unsupported pages without a restore button', async () => {
    setupChrome({ translating: false, tabId: null })
    await renderPopup()
    expect(button('.popup-translate').disabled).toBe(true)
    expect(container.querySelector('.popup-modes .btn')).toBeNull()
    await act(async () => button('.popup-modes [role=tab]:last-child').click())
    expect((await getSettings()).translationMode).toBe('translationOnly')
    expect(button('.popup-modes [role=tab]:last-child').getAttribute('aria-selected')).toBe('true')
  })

  it('keeps custom page and paragraph shortcuts visible during translation and after restore', async () => {
    setupChrome({ translating: true, live: true, shortcut: 'Ctrl+Shift+T' })
    await saveSettings({ paragraphTriggerKey: 'shift' })
    await renderPopup()
    const keys = () => Array.from(container.querySelectorAll('.popup-shortcuts kbd'), el => el.textContent)
    expect(keys()).toEqual(['Ctrl+Shift+T', 'Shift'])
    await act(async () => button('.popup-modes .btn').click())
    expect(keys()).toEqual(['Ctrl+Shift+T', 'Shift'])
    await act(async () => { await saveSettings({ paragraphTriggerKey: 'ctrl' }) })
    expect(keys()).toEqual(['Ctrl+Shift+T', 'Ctrl'])
    await act(async () => { await saveSettings({ paragraphTriggerKey: 'off' }) })
    expect(keys()).toEqual(['Ctrl+Shift+T'])
    expect(container.querySelector('.popup-paragraph-key')?.textContent).toBe('整段翻译 · 关闭')
  })

  it.each(['', undefined])('distinguishes an unassigned page command (%s) from the paragraph trigger', async shortcut => {
    setLanguage('en')
    setupChrome({ translating: false, shortcut })
    await saveSettings({ paragraphTriggerKey: 'alt', themeEdition: 'christmas' })
    await renderPopup()
    const page = button('.popup-page-key')
    expect(page.textContent).toContain('Not set')
    expect(page.textContent).toContain('Default Alt+A')
    expect(page.querySelector('kbd')).toBeNull()
    expect(container.querySelector('.popup-paragraph-key')?.textContent).toContain('Hover paragraph +')
    expect(container.querySelector('.popup-paragraph-key kbd')?.textContent).toBe('Alt')
    await act(async () => page.click())
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'chrome://extensions/shortcuts' })
  })

  it('uses compact labels for long bindings without losing the full browser shortcut', async () => {
    setLanguage('en')
    setupChrome({ translating: true, shortcut: 'Ctrl+Shift+PageDown' })
    await renderPopup()
    expect(button('.popup-page-key').title).toContain('Ctrl+Shift+PageDown')
    expect(container.querySelector('.popup-page-key kbd')?.textContent).toBe('Ctrl+Shift+PgDn')
  })

  it('still shows the paragraph trigger when the commands API fails', async () => {
    setupChrome({ translating: false })
    vi.mocked(chrome.commands.getAll).mockRejectedValueOnce(new Error('unavailable'))
    await renderPopup()
    expect(button('.popup-page-key').textContent).toContain('查看快捷键')
    expect(container.querySelector('.popup-paragraph-key kbd')?.textContent).toContain('反引号')
  })

  it('shows the live page status, supports translation mode changes and restores in place', async () => {
    setupChrome({ translating: false, live: true })
    await saveSettings({ fanfanMode: true })
    await renderPopup()
    expect(button('.popup-translate').getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('.popup-hero[data-active=true]')?.textContent).toContain('已译 4 段')
    expect(container.querySelector('.popup-group')?.textContent).toContain('翻译视频字幕')
    expect(container.querySelector('.popup-hits')?.textContent).toContain('本页 3 词')
    await act(async () => button('.popup-modes [role=tab]:last-child').click())
    expect((await getSettings()).translationMode).toBe('translationOnly')
    await act(async () => button('.popup-modes .btn').click())
    expect(button('.popup-translate').getAttribute('aria-pressed')).toBe('false')
    expect(container.querySelector('.popup-modes .btn')).toBeNull()
    expect(container.querySelectorAll('.popup-modes [role=tab]')).toHaveLength(2)
    expect(button('.popup-modes [role=tab]:last-child').getAttribute('aria-selected')).toBe('true')
  })

  it('disables translation without an injected script', async () => {
    setupChrome({ translating: true, pingFails: true })
    await renderPopup()
    expect(button('.popup-translate').disabled).toBe(true)
    expect(button('.popup-translate').getAttribute('aria-pressed')).toBe('false')
  })

  it('keeps a readable English provider label next to the active pill', async () => {
    setLanguage('en')
    setupChrome({ translating: true })
    await saveSettings({ themeEdition: 'christmas' })
    await renderPopup()
    expect(container.querySelector<HTMLElement>('.popup')?.lang).toBe('en')
    expect(container.querySelector('.popup-model')?.textContent).toBe('Google')
    expect(container.querySelector('.popup-model')?.getAttribute('title')).toContain('Google Translate')
  })

  it('persists an explicit choice outside the season and reflects changes from Options', async () => {
    vi.useFakeTimers({ now: new Date(2026, 6, 25) })
    await saveSettings({ fanfanPalette: 'mintForest' })
    setupChrome({ translating: false })
    await renderPopup()
    expect(container.querySelector('.popup-prompt[data-open=true]')).toBeNull()
    await act(async () => button('.ff-xmas-switch-pill').click())
    expect(document.documentElement.dataset.edition).toBe('christmas')
    expect(await getSettings()).toMatchObject({
      themeEdition: 'christmas', christmasPromptDismissed: true,
      fanfanPalette: 'winterPine', previousFanfanPalette: 'mintForest',
    })
    expect(button('.ff-xmas-switch-pill').textContent).toBe('圣诞已开')
    for (const decoration of ['.ff-snow-cap', '.ff-holly-corner', '.ff-fairy-lights', '.ff-snowfall-layer']) {
      expect(container.querySelector(decoration)?.closest('[aria-hidden=true]')).toBeTruthy()
    }
    await act(async () => button('.ff-xmas-switch-pill').click())
    expect(await getSettings()).toMatchObject({ themeEdition: 'default', christmasPromptDismissed: true, fanfanPalette: 'mintForest' })
    expect(container.querySelector('.popup-scenery, .ff-fairy-lights')).toBeNull()
    await act(async () => { await saveSettings({ themeEdition: 'christmas' }) })
    expect(button('.ff-xmas-switch-pill').getAttribute('aria-pressed')).toBe('true')
  })

  it.each([[11, 14, false], [11, 15, true], [11, 31, true], [0, 1, true], [0, 5, true], [0, 6, false]] as const)(
    'season window at local month index %i day %i', (month, day, expected) => {
      expect(isChristmasSeason(new Date(2026, month, day, 0))).toBe(expected)
      expect(isChristmasSeason(new Date(2026, month, day, 23, 59))).toBe(expected)
    },
  )
})
