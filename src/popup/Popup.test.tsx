// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@/types/settings.ts'
import { setLanguage } from '@/i18n/index.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/configuration/state.ts', () => ({
  getConfigState: vi.fn(async () => ({ setupComplete: true, mode: 'browser' })),
}))

vi.mock('@/components/hooks.ts', () => ({
  useEntries: () => ({ entries: [], loading: false }),
  useActivity: () => ({}),
  useSettings: () => ({ settings: DEFAULT_SETTINGS, update: vi.fn(async () => undefined) }),
}))

const { Popup } = await import('./Popup.tsx')

let container: HTMLDivElement
let root: Root

function setupChrome(options: {
  translating: boolean
  shortcut?: string
  pingFails?: boolean
  tabId?: number | null
}) {
  const host = 'naruto.my'
  const sessionKey = `ara:translateHost:${host}`
  const tab =
    options.tabId === null
      ? undefined
      : { id: options.tabId ?? 7, url: `https://${host}/guide` }

  ;(globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: {
      getManifest: () => ({ version: '2.6.7' }),
      openOptionsPage: vi.fn(async () => undefined),
      getURL: (path: string) => `chrome-extension://test/${path}`,
    },
    commands: {
      getAll: vi.fn(async () =>
        options.shortcut ? [{ name: 'translate-page', shortcut: options.shortcut }] : [],
      ),
    },
    tabs: {
      query: vi.fn(async () => (tab ? [tab] : [])),
      sendMessage: vi.fn(async () => {
        if (options.pingFails) throw new Error('Receiving end does not exist')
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
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('Popup 翻译整页按钮状态', () => {
  it('未开启整页翻译时与下方普通按钮保持一致（浅灰中性态，不高亮）', async () => {
    setupChrome({ translating: false, shortcut: '⌥A' })
    await renderPopup()

    const buttons = [...container.querySelectorAll<HTMLButtonElement>('.popup-actions button')]
    const [translateBtn, reviewBtn, vocabBtn, subtitleBtn] = buttons

    expect(translateBtn!.textContent).toContain('翻译整页')
    expect(translateBtn!.className).toBe('btn')
    expect(translateBtn!.classList.contains('btn-primary')).toBe(false)
    expect(translateBtn!.getAttribute('aria-pressed')).toBe('false')
    expect(translateBtn!.disabled).toBe(false)
    expect(translateBtn!.querySelector('.key-hint')?.textContent).toBe('⌥A')

    // 与下方普通按钮共享同一中性样式类
    expect(reviewBtn!.className).toBe('btn')
    expect(vocabBtn!.className).toBe('btn')
    expect(subtitleBtn!.className).toBe('btn')
  })

  it('已开启整页翻译时切换为品牌橙色高亮（btn-primary）且标记 aria-pressed=true', async () => {
    setupChrome({ translating: true, shortcut: '⌥A' })
    await renderPopup()

    const translateBtn = container.querySelector<HTMLButtonElement>('.popup-actions button')!
    expect(translateBtn.textContent).toContain('还原原文')
    expect(translateBtn.className).toBe('btn btn-primary')
    expect(translateBtn.getAttribute('aria-pressed')).toBe('true')
    expect(translateBtn.disabled).toBe(false)
  })

  it('页面尚未注入内容脚本（需要刷新）时按钮处于禁用态且不高亮', async () => {
    setupChrome({ translating: false, pingFails: true })
    await renderPopup()

    const translateBtn = container.querySelector<HTMLButtonElement>('.popup-actions button')!
    expect(translateBtn.className).toBe('btn')
    expect(translateBtn.disabled).toBe(true)
  })
})
