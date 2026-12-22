// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '@/i18n/index.ts'
import { createMemoryAdapter, setStorageAdapter } from '@/storage/area.ts'
import { editionPatch } from '@/shared/theme.ts'
import { Options } from './Options.tsx'
import { readFileSync } from 'node:fs'
import { downloadText } from '@/services/exportService.ts'
import { getSettings, watchSettings, saveSettings } from '@/storage/repositories/settingsRepo.ts'
import { storage } from '@/storage/area.ts'
import { updateConfigState } from '@/configuration/state.ts'
import { emptyDocument, type ConfigDocument } from '@/configuration/document.ts'
import { loadDirectory, readDirectory, writeDirectory, type ConfigDirectory } from '@/configuration/directory.ts'
vi.mock('@/configuration/directory.ts', async (original) => ({
  ...await original<typeof import('@/configuration/directory.ts')>(),
  loadDirectory: vi.fn(), readDirectory: vi.fn(), writeDirectory: vi.fn(),
}))
import { STORAGE_KEYS } from '@/shared/constants.ts'
vi.mock('@/services/exportService.ts', async (original) => ({
  ...await original<typeof import('@/services/exportService.ts')>(),
  downloadText: vi.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(async () => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  setLanguage('zh-CN')
  setStorageAdapter(createMemoryAdapter())
  await updateConfigState({ mode: 'manual', setupComplete: true })
  vi.stubGlobal('chrome', {
    commands: { getAll: async () => [] },
    i18n: { getUILanguage: () => 'zh-CN' },
  })
  history.replaceState(null, '', '#model')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<Options />)
    await Promise.resolve()
    await Promise.resolve()
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  delete document.documentElement.dataset.edition
  setStorageAdapter(null)
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
  setLanguage('zh-CN')
})

describe('设置导航', () => {
  it('翻翻高亮是独立一级入口，不再混在网页与划词页', () => {
    const tabs = [...container.querySelectorAll<HTMLButtonElement>('.settings-tab')]
    const labels = tabs.map((tab) => tab.textContent)
    expect(labels).toContain('网页与划词')
    expect(labels).toContain('翻翻高亮')
    expect(labels).toContain('数据与快捷键')
    expect(labels).not.toContain('配置恢复')
    expect(labels).not.toContain('GitHub 同步')
    expect(labels).not.toContain('GitHub 仓库')

    act(() => tabs.find((tab) => tab.textContent === '网页与划词')!.click())
    expect(container.querySelector('.fanfan-settings')).toBeNull()

    act(() => tabs.find((tab) => tab.textContent === '翻翻高亮')!.click())
    expect(location.hash).toBe('#fanfan')
    expect(container.querySelector('.fanfan-settings')).not.toBeNull()
  })
})

it('我的数据导出仅包含配置和密钥，不包含词卡、复习记录或缓存', async () => {
  await act(async () => {
    await saveSettings({ sync: { enabled: true, token: 'demo-github-token', owner: 'demo', repo: 'words', branch: 'main', autoSync: true, intervalMinutes: 30 } })
    await storage().set(STORAGE_KEYS.words, { marker: 'word-card-must-not-export' })
    await storage().set(STORAGE_KEYS.reviewLog, ['review-must-not-export'])
    await storage().set(STORAGE_KEYS.explainCache, { marker: 'cache-must-not-export' })
  })
  await act(async () => [...container.querySelectorAll<HTMLButtonElement>('.settings-tab')].find((tab) => tab.textContent === '数据与快捷键')!.click())
  expect(container.querySelector('.configuration-section')).not.toBeNull()
  const githubDetails = [...container.querySelectorAll('details')].find((item) => item.querySelector('summary')?.textContent === 'GitHub 配置')!
  expect(githubDetails.open).toBe(false)
  githubDetails.open = true
  expect(container.textContent).not.toContain('导出全部数据')
  await act(async () => {
    [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === '下载配置到本地')!.click()
  })
  const [filename, text] = vi.mocked(downloadText).mock.calls.at(-1)!
  expect(filename).toBe('fanfan-config.json')
  const doc = JSON.parse(text)
  expect(doc.format).toBe('fanfan-cards/configuration')
  expect(doc.fields['sync.token'].value).toBe('demo-github-token')
  expect(text).not.toContain('must-not-export')
  expect(doc).not.toHaveProperty('entries')
  expect(text.length).toBeLessThan(10000)
  expect(container.textContent).not.toContain('导入配置 JSON')
  expect(container.textContent).not.toContain('清空词卡')
  expect(container.querySelector('a[href="https://github.com/demo/words"]')).not.toBeNull()
  expect(container.textContent).not.toContain('删除仓库')
  expect(container.querySelector('a[href*="danger-zone"]')).toBeNull()
})

it('receives another device’s configuration while staying on AI settings and keeps pending local edits', async () => {
  let remote: ConfigDocument = emptyDocument()
  vi.mocked(loadDirectory).mockResolvedValue({ name: 'test-folder' } as ConfigDirectory)
  vi.mocked(readDirectory).mockImplementation(async () => structuredClone(remote))
  vi.mocked(writeDirectory).mockImplementation(async (_handle, doc) => { remote = structuredClone(doc) })
  await act(async () => {
    await updateConfigState({ mode: 'directory', status: 'saved' })
    await saveSettings({ theme: 'dark' })
  })
  const changed = vi.fn()
  const unwatch = watchSettings(changed)
  // Simulates iCloud delivering A's changed file to B, without any local storage event.
  remote = { ...emptyDocument(), fields: {
    provider: { value: 'openai', updatedAt: 200, revision: 'device-a' },
    'providers.openai.model': { value: 'remote-test-model', updatedAt: 200, revision: 'device-a' },
    theme: { value: 'light', updatedAt: 100, revision: 'old' },
  } }
  await act(async () => { await vi.advanceTimersByTimeAsync(15000) })
  expect(location.hash).toBe('#model')
  expect(container.querySelector<HTMLInputElement>('input[aria-label="自定义模型名称"]')?.value).toBe('remote-test-model')
  expect(changed).toHaveBeenCalledWith(expect.objectContaining({ provider: 'openai', theme: 'dark' }))
  expect((await getSettings()).theme).toBe('dark')
  expect(remote.fields.theme?.value).toBe('dark')
  expect(remote.fields['providers.openai.model']?.value).toBe('remote-test-model')
  unwatch()
})
it('pauses file polling when hidden and reads immediately when the AI tab becomes visible', async () => {
  let visible = false
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible ? 'visible' : 'hidden')
  vi.mocked(loadDirectory).mockResolvedValue({ name: 'test-folder' } as ConfigDirectory)
  vi.mocked(readDirectory).mockResolvedValue({ ...emptyDocument(), fields: {
    provider: { value: 'openai', updatedAt: 200, revision: 'device-a' },
    'providers.openai.model': { value: 'visible-test-model', updatedAt: 200, revision: 'device-a' },
  } })
  await act(async () => { await updateConfigState({ mode: 'directory', status: 'saved' }) })
  await act(async () => { await vi.advanceTimersByTimeAsync(30000) })
  expect(readDirectory).not.toHaveBeenCalled()
  await act(async () => {
    visible = true
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
  })
  expect(readDirectory).toHaveBeenCalledTimes(1)
  expect(container.querySelector<HTMLInputElement>('input[aria-label="自定义模型名称"]')?.value).toBe('visible-test-model')
})

it('confirms an explicit provider selection only after it is saved', async () => {
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === '小米 MiMo')!
  await act(async () => button.click())
  expect((await getSettings()).provider).toBe('mimo')
  expect(container.querySelector('.toast-fixed')?.textContent).toContain('已切换至 小米 MiMo')
})

it('labels outages and temporary providers and can make the fallback permanent', async () => {
  await act(async () => {
    await saveSettings({ provider: 'deepseek' })
    await storage().set('ara:providerHealth', { id: 'test-outage', original: 'deepseek', fallback: 'mimo', model: 'deepseek-flash', recovered: false })
  })
  expect(container.textContent).toContain('故障中')
  expect(container.textContent).toContain('正在临时使用 小米 MiMo')
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === '设为默认')!
  await act(async () => button.click())
  expect((await getSettings()).provider).toBe('mimo')
  expect(await storage().get('ara:providerHealth')).toBeUndefined()
  expect(container.textContent).not.toContain('正在临时使用')
  expect(container.textContent).not.toContain('故障中')
  expect(container.querySelector('.toast-fixed')?.textContent).toContain('已切换至 小米 MiMo')
})

const navigateTo = async (name: string) => {
  const tab = [...container.querySelectorAll<HTMLButtonElement>('.settings-tab')].find(item => item.textContent === name)!
  await act(async () => tab.click())
}
const clickLabel = async (name: string) => {
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === name)!
  await act(async () => button.click())
}

it('keeps advanced rules collapsed and reflects external edits without resetting a user-opened accordion', async () => {
  expect(container.querySelectorAll('.settings-tab')).toHaveLength(6)
  expect(container.querySelector('aside.settings-preview')?.textContent).toContain('Be water, my friend.')
  await navigateTo('网页与划词')
  const accordion = container.querySelector<HTMLDetailsElement>('details.ff-accordion')!
  expect(accordion.open).toBe(false)
  expect(accordion.querySelector('summary')?.textContent).toContain('默认值')
  act(() => accordion.querySelector('summary')!.click())
  expect(accordion.open).toBe(true)
  await act(async () => { await saveSettings({ pageTranslationConcurrency: 5, translationMode: 'translationOnly' }) })
  expect(accordion.open).toBe(true)
  expect(accordion.querySelector('summary')?.textContent).toContain('已修改 1 项')
  expect(container.querySelector('.preview-original')).toBeNull()
  expect(container.querySelector('.preview-translation')).not.toBeNull()
  await clickLabel('intuition')
  expect(container.querySelector('.preview-lookup')).toBeNull()
})

it('persists an edition in one change and reflects a popup switch without reloading the page', async () => {
  await navigateTo('网页与划词')
  const winter = container.querySelector<HTMLButtonElement>('[data-choice=christmas]')!
  const classic = container.querySelector<HTMLButtonElement>('[data-choice=default]')!
  expect(classic.getAttribute('aria-checked')).toBe('true')
  expect(classic.querySelector('.edition-classic-brand')).not.toBeNull()
  expect(winter.textContent).toContain('冬夜松烛（圣诞限定）')
  expect(winter.querySelectorAll('.edition-tree, .edition-hat-badge, .edition-snow-roof')).toHaveLength(3)
  expect(container.querySelector('.options-garland')).toBeNull()
  await act(async () => winter.click())
  expect(document.documentElement.dataset.edition).toBe('christmas')
  const saved = await getSettings()
  expect(saved).toMatchObject({ themeEdition: 'christmas', christmasPromptDismissed: true, fanfanPalette: 'winterPine', previousFanfanPalette: 'warmField' })
  expect(container.querySelectorAll('.options-head [aria-hidden=true]:is(.options-garland, .options-snow-stage)')).toHaveLength(2)
  expect(container.querySelector('.settings-preview :is(.options-garland, .options-snow-stage, .edition-tree)')).toBeNull()
  expect(winter.getAttribute('aria-checked')).toBe('true')
  expect(container.querySelector('aside')?.textContent).toContain('冬夜松烛')
  await act(async () => { await saveSettings(editionPatch(saved, 'default')) })
  expect(container.querySelector('.options-garland, .options-snow-stage')).toBeNull()
  expect(classic.getAttribute('aria-checked')).toBe('true')
  expect(container.querySelector('aside')?.textContent).toContain('琥珀灯影')
  await navigateTo('翻翻高亮')
  await clickLabel('点状下划线')
  expect((await getSettings()).fanfanHighlightStyle).toBe('underline')
  expect(container.querySelector('.preview-paper')?.getAttribute('data-style')).toBe('underline')
})

it('previews subtitle mode, opacity and scale from storage and keeps custom dropdowns on every pane', async () => {
  await navigateTo('视频字幕')
  const captions = container.querySelector<HTMLElement>('.preview-captions')!
  expect(captions.querySelector('span')).not.toBeNull()
  await act(async () => { await saveSettings({ videoSubtitleMode: 'translationOnly', videoSubtitleBackground: 0, videoSubtitleFontScale: 1.25 }) })
  expect(captions.querySelector('span')).toBeNull()
  expect(captions.dataset.clear).toBe('true')
  expect(captions.style.fontSize).toBe('21.25px')
  expect(container.querySelector('select')).toBeNull()
  await navigateTo('模型服务')
  await clickLabel('小米 MiMo')
  expect(container.querySelector('select')).toBeNull()
  expect(container.querySelector<HTMLDetailsElement>('details.ff-accordion')?.open).toBe(false)
})

it('calls the configured model only on demand and clears the returned meaning on a provider change', async () => {
  const send = vi.fn(async (_message: { type: string }) => ({
    ok: true, data: { explanation: { word: 'water', contextMeaning: '适应环境的能力' } },
  }))
  vi.stubGlobal('chrome', { ...chrome, runtime: { sendMessage: send } })
  expect(send).not.toHaveBeenCalled()
  await clickLabel('测试连接')
  expect(send).toHaveBeenCalledWith({
    type: 'provider/test',
    payload: expect.objectContaining({ text: 'water', context: 'Be water, my friend.', pageTitle: 'Bruce Lee' }),
  })
  expect(container.querySelector('.settings-preview .ff-context-note')?.textContent).toContain('适应环境的能力')
  await clickLabel('小米 MiMo')
  expect(container.textContent).not.toContain('适应环境的能力')
  expect(send.mock.calls.filter(([message]) => message.type === 'provider/test')).toHaveLength(1)
})

it('switches the edition with the keyboard and restores the user’s custom highlight palette', async () => {
  await navigateTo('网页与划词')
  await act(async () => { await saveSettings({ fanfanPalette: 'mintForest' }) })
  const winter = container.querySelector<HTMLButtonElement>('[data-choice=christmas]')!
  const classic = container.querySelector<HTMLButtonElement>('[data-choice=default]')!
  classic.focus()
  await act(async () => {
    classic.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  })
  expect(document.activeElement).toBe(winter)
  expect(winter.tabIndex).toBe(0)
  expect(classic.tabIndex).toBe(-1)
  expect(await getSettings()).toMatchObject({ fanfanPalette: 'winterPine', previousFanfanPalette: 'mintForest' })
  await act(async () => {
    winter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
  })
  expect(document.activeElement).toBe(classic)
  expect(document.documentElement.dataset.edition).toBe('default')
  expect(await getSettings()).toMatchObject({ fanfanPalette: 'mintForest', christmasPromptDismissed: true })
  expect(container.querySelector('.preview-paper')?.parentElement?.textContent).toContain('松烟青玉')
})

it('keeps decorative layers click-through and freezes both header animations for reduced motion', async () => {
  const optionsCss = readFileSync('src/options/options.css', 'utf8')
  const style = document.createElement('style')
  style.textContent = optionsCss
  document.head.append(style)
  try {
    await navigateTo('网页与划词')
    await act(async () => container.querySelector<HTMLButtonElement>('[data-choice=christmas]')!.click())
    const decorations = container.querySelectorAll('.edition-hat-badge, .edition-tree, .edition-snow-roof, .options-garland, .options-snow-stage')
    expect(decorations).toHaveLength(5)
    for (const decoration of decorations) {
      const computed = getComputedStyle(decoration)
      expect(computed.pointerEvents, decoration.className).toBe('none')
      expect(computed.userSelect).toBe('none')
    }
    expect(optionsCss).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.options-snow-stage::before, \.options-garland \{ animation: none/)
  } finally {
    style.remove()
  }
})
