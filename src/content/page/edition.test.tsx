// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { CONTENT_HOST_ID } from '@/shared/constants.ts'
import { createMemoryAdapter, setStorageAdapter } from '@/storage/area.ts'
import { saveSettings } from '@/storage/repositories/settingsRepo.ts'
import { App } from '../ui/App.tsx'
import { injectPageStyles, removePageStyles } from './styles.ts'

vi.mock('@/services/messaging.ts', () => ({
  sendMessage: vi.fn(async () => ({})),
}))

it('scopes winter pencil marks to translated text and the snowflake to hovered prose', () => {
  injectPageStyles()
  const css = document.getElementById('fanfan-page-translation-style')!.textContent
  expect(css).toContain('border-left: 1.5px solid var(--ara-line)')
  expect(css).toContain('rgba(212, 68, 24, 0.28)')
  expect(css).toContain(`html:has(> #${CONTENT_HOST_ID}[data-edition="christmas"])`)
  expect(css).toContain('rgba(31, 94, 73, 0.34)')
  expect(css).toContain('rgba(67, 181, 141, 0.36)')
  expect(css).toContain(':not([data-ara-inline], .ara-translation-pending)::before')
  expect(css).toContain('background: var(--ara-flake)')
  expect(css).not.toMatch(/snowfall|snow-drift|snowflakes-overlay/)
  expect(css).toContain('.ara-translation:hover')
  expect(css).toContain('height: 4px')
  expect(css).toContain('radial-gradient(circle, var(--ara-spark)')
  expect(css).toContain('prefers-reduced-motion: reduce')
  expect(css).not.toContain('outline:')
  removePageStyles()
})

it('shares the live page palette between in-place feedback and bilingual waiting tracks', () => {
  const host = document.createElement('div')
  host.id = CONTENT_HOST_ID
  document.documentElement.append(host)
  const source = document.createElement('p')
  source.dataset.araTranslating = '1'
  const slot = document.createElement('div')
  slot.className = 'ara-translation ara-translation-pending'
  document.body.append(source, slot)
  injectPageStyles()
  try {
    for (const [edition, tone, spark] of [
      ['default', 'light', '#e26a3b'],
      ['default', 'dark', '#ff986f'],
      ['christmas', 'light', '#e5a94e'],
      ['christmas', 'dark', '#ffd078'],
    ] as const) {
      host.dataset.edition = edition
      host.dataset.pageTone = tone
      for (const element of [source, slot]) {
        expect(getComputedStyle(element).getPropertyValue('--ara-spark')).toBe(spark)
      }
    }
  } finally {
    source.remove()
    slot.remove()
    host.remove()
    removePageStyles()
  }
})

it('keeps in-place feedback paint-only and gates movement and settling on motion preference', () => {
  injectPageStyles()
  try {
    const style = document.querySelector<HTMLStyleElement>('#fanfan-page-translation-style')!
    const layer = [...style.sheet!.cssRules].find(
      (rule): rule is CSSLayerBlockRule => rule instanceof CSSLayerBlockRule && rule.name === 'fanfan-translation',
    )!
    const [still, moving] = layer.cssRules
    expect(still?.cssText).toContain('[data-ara-translating="1"]')
    expect(still?.cssText).toContain('inset 0 -1px')
    expect(still?.cssText).not.toContain('animation:')
    expect(moving?.cssText).toContain('@media (prefers-reduced-motion: no-preference)')
    expect(moving?.cssText).toContain('animation: ara-translating')
    expect(moving?.cssText).toContain('[data-ara-translated-flash="1"]')
    expect(moving?.cssText).toContain('animation: ara-translated-flash 220ms')
    expect(layer.cssText).not.toMatch(/::|\b(?:display|position|opacity|margin|padding|width|height|transform):/)
  } finally {
    removePageStyles()
  }
})

it('keeps the corner above and beside the controls with no artwork on the reading body', () => {
  const shadowCSS = readFileSync('src/content/styles.css', 'utf8')
  const ornaments = shadowCSS.match(/\.ff-santa-hat,\s*\.ff-snow-cap,\s*\.ff-holly-corner \{([^}]+)\}/)?.[1]
  expect(ornaments).toContain('pointer-events: none')
  expect(ornaments).toContain('user-select: none')
  expect(shadowCSS).toContain('padding-right: calc(var(--holly-width) - var(--holly-overhang) + 5px)')
  expect(shadowCSS).toContain('padding-top: calc(var(--roof-height) + 4px)')
  expect(shadowCSS).not.toMatch(/snowfall|snow-drift|snowflakes-overlay/)
})

it('updates the shadow host live, preserving publisher data, and reports the real tab state', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const listeners = new Set<(command: unknown, sender: unknown, respond: (value: unknown) => void) => void>()
  const getURL = vi.fn((path: string) => `chrome-extension://test/${path}`)
  vi.stubGlobal('chrome', { runtime: { id: 'test', getURL, onMessage: {
    addListener: listeners.add.bind(listeners),
    removeListener: listeners.delete.bind(listeners),
  } } })
  setStorageAdapter(createMemoryAdapter())
  document.documentElement.dataset.edition = 'news'
  const host = document.createElement('div')
  host.id = CONTENT_HOST_ID
  document.documentElement.append(host)
  const video = document.createElement('video')
  document.body.append(video)
  const root = createRoot(host.attachShadow({ mode: 'open' }))
  try {
    await act(async () => root.render(<App host={host} />))
    expect(host.dataset.edition).toBe('default')
    expect(getURL).not.toHaveBeenCalled()
    await act(async () => { await saveSettings({ themeEdition: 'christmas' }) })
    expect(host.dataset.edition).toBe('christmas')
    expect(getURL).toHaveBeenCalledTimes(3)
    for (const [key, file] of Object.entries({
      hat: 'santa-hat-cap.png',
      holly: 'holly-pine-corner.png',
      'snow-edge': 'snow-cap-edge.svg',
    })) {
      expect(host.style.getPropertyValue(`--xmas-asset-${key}`)).toContain(`chrome-extension://test/christmas-assets/${file}`)
    }
    expect(document.documentElement.dataset.edition).toBe('news')
    await act(async () => { await saveSettings({ themeEdition: 'default' }) })
    expect(host.dataset.edition).toBe('default')

    expect(host.style.cssText).not.toContain('--xmas-asset')
    const respond = vi.fn()
    const issue = (type: string) => act(() => {
      for (const listener of listeners) listener({ type }, {}, respond)
    })
    issue('content/ping')
    expect(respond).toHaveBeenCalledWith({ hasVideo: true, hits: 0, translated: 0, translating: false })
    issue('content/toggle-page-translation')
    expect(respond).toHaveBeenLastCalledWith({ translating: true })
    issue('content/toggle-page-translation')
    expect(respond).toHaveBeenLastCalledWith({ translating: false })
  } finally {
    act(() => root.unmount())
    host.remove()
    video.remove()
    delete document.documentElement.dataset.edition
    removePageStyles()
    vi.unstubAllGlobals()
  }
})
