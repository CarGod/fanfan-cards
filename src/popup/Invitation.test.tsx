// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { createMemoryAdapter, setStorageAdapter } from '@/storage/area.ts'
import { getSettings } from '@/storage/repositories/settingsRepo.ts'
import { Popup } from './Popup.tsx'

// Exercise invitation behaviour independently of the seasonal artwork rollout.
vi.mock('@/shared/theme.ts', async importOriginal => ({
  ...await importOriginal<typeof import('@/shared/theme.ts')>(),
  CHRISTMAS_VISUALS_ENABLED: true,
  isChristmasSeason: () => true,
}))

afterEach(() => {
  vi.unstubAllGlobals()
  setStorageAdapter(null)
})

it.each(['.icon-btn', '.ff-xmas-banner-cta'])('never shows the invitation again after %s', async selector => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('chrome', { tabs: { query: async () => [] } })
  setStorageAdapter(createMemoryAdapter())
  const el = document.createElement('div')
  const root = createRoot(el)
  await act(async () => root.render(<Popup />))
  const banner = el.querySelector('.popup-prompt[data-open=true]')!
  await act(async () => banner.querySelector<HTMLButtonElement>(selector)!.click())
  expect(await getSettings()).toMatchObject({
    christmasPromptDismissed: true,
    themeEdition: selector === '.icon-btn' ? 'default' : 'christmas',
  })
  await act(async () => root.render(null))
  await act(async () => root.render(<Popup />))
  expect(el.querySelector('.popup-prompt[data-open=true]')).toBeNull()
  act(() => root.unmount())
})
