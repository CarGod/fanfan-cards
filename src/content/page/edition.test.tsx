// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { CONTENT_HOST_ID } from '@/shared/constants.ts'
import { createMemoryAdapter, setStorageAdapter } from '@/storage/area.ts'
import { saveSettings } from '@/storage/repositories/settingsRepo.ts'
import { App } from '../ui/App.tsx'
import { injectPageStyles, removePageStyles } from './styles.ts'

vi.mock('@/services/messaging.ts', () => ({
  sendMessage: vi.fn(async () => ({})),
}))

it('scopes the bookmark to translated text and holds seasonal styles back', () => {
  injectPageStyles()
  const css = document.getElementById('fanfan-page-translation-style')!.textContent
  expect(css).toContain('border-left: 1.5px solid var(--ara-line)')
  expect(css).toContain('rgba(212, 68, 24, 0.28)')
  expect(css).not.toContain('data-edition="christmas"')
  expect(css).toContain('.ara-translation:hover')
  expect(css).toContain('height: 4px')
  expect(css).toContain('radial-gradient(circle, var(--ara-spark)')
  expect(css).toContain('prefers-reduced-motion: reduce')
  expect(css).not.toContain('outline:')
  removePageStyles()
})

it('updates the shadow host live, preserving publisher data, and reports the real tab state', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const listeners = new Set<(command: unknown, sender: unknown, respond: (value: unknown) => void) => void>()
  vi.stubGlobal('chrome', { runtime: { id: 'test', onMessage: {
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
    await act(async () => { await saveSettings({ themeEdition: 'christmas' }) })
    expect(host.dataset.edition).toBe('christmas')
    expect(document.documentElement.dataset.edition).toBe('news')
    await act(async () => { await saveSettings({ themeEdition: 'default' }) })
    expect(host.dataset.edition).toBe('default')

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
