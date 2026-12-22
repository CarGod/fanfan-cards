// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { createMemoryAdapter, setStorageAdapter } from '@/storage/area.ts'
import { getSettings } from '@/storage/repositories/settingsRepo.ts'
import { Popup } from './Popup.tsx'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  setStorageAdapter(null)
})

it.each(['.icon-btn', '.ff-xmas-banner-cta'])('never shows the invitation again after %s', async selector => {
  vi.useFakeTimers({ now: new Date(2026, 11, 15, 8) })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('chrome', { tabs: { query: async () => [] } })
  setStorageAdapter(createMemoryAdapter())
  const el = document.createElement('div')
  const root = createRoot(el)
  await act(async () => root.render(<Popup />))
  const banner = el.querySelector('.popup-prompt[data-open=true]')!
  expect(banner.querySelector('img')?.src).toContain('christmas-assets/christmas-tree-card.png')
  expect(el.querySelector('.popup-scenery')).toBeNull()
  await act(async () => banner.querySelector<HTMLButtonElement>(selector)!.click())
  expect(await getSettings()).toMatchObject({
    christmasPromptDismissed: true,
    fanfanPalette: selector === '.icon-btn' ? 'warmField' : 'winterPine',
    themeEdition: selector === '.icon-btn' ? 'default' : 'christmas',
  })
  await act(async () => root.render(null))
  await act(async () => root.render(<Popup />))
  expect(el.querySelector('.popup-prompt[data-open=true]')).toBeNull()
  act(() => root.unmount())
})
