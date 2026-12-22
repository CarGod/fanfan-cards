// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '@/i18n/index.ts'
import { DEFAULT_SETTINGS, type Settings } from '@/types/settings.ts'
import { FanfanSection } from './FanfanSection.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

function Harness() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const update = async (patch: Partial<Settings>): Promise<void> => {
    setSettings((current) => ({ ...current, ...patch }))
  }
  return <FanfanSection settings={settings} update={update} />
}

beforeEach(() => {
  setLanguage('zh-CN')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<Harness />))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  setLanguage('zh-CN')
})

const buttonContaining = (text: string): HTMLButtonElement => {
  const button = [...container.querySelectorAll('button')].find((item) =>
    item.textContent?.includes(text),
  )
  if (!button) throw new Error(`Button not found: ${text}`)
  return button
}

const press = async (button: HTMLButtonElement, key: string): Promise<void> => {
  await act(async () => {
    button.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }))
  })
}

const paletteChoices = (): HTMLButtonElement[] => [
  ...container.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
]

const expectSingleTabStop = (selectedName: string): void => {
  const choices = paletteChoices()
  expect(choices.filter((choice) => choice.tabIndex === 0)).toEqual([
    buttonContaining(selectedName),
  ])
  expect(buttonContaining(selectedName).getAttribute('aria-checked')).toBe('true')
}

describe('翻翻模式独立设置区', () => {
  it('展示六套常规主题、圣诞限定主题、亮暗预览与四档标签', () => {
    const choices = paletteChoices()
    const group = container.querySelector('[role="radiogroup"]')
    expect(choices).toHaveLength(7)
    expect(group?.getAttribute('aria-label')).toBe('选择翻翻模式高亮主题')
    expect(choices.map((item) => item.querySelector('strong')?.textContent)).toEqual([
      '琥珀灯影',
      '松烟青玉',
      '群青书签',
      '赤陶批注',
      '苔原微风',
      '雾墨书斋',
      '冬夜松烛（圣诞限定）',
    ])
    expect(container.querySelectorAll('.fanfan-preview-row[data-backdrop="light"]')).toHaveLength(7)
    expect(container.querySelectorAll('.fanfan-preview-row[data-backdrop="dark"]')).toHaveLength(7)
    expect(container.querySelector('.fanfan-level-legend')?.textContent).toContain('陌生')
    expect(container.querySelector('.fanfan-level-legend')?.textContent).toContain('已掌握')
    expectSingleTabStop('琥珀灯影')
    expect(choices.slice(1).every((choice) => choice.tabIndex === -1)).toBe(true)
  })

  it('双列布局按视觉顺序响应方向键，循环切换并让焦点跟随', async () => {
    const warm = buttonContaining('琥珀灯影')
    warm.focus()

    await press(warm, 'ArrowRight')
    expectSingleTabStop('松烟青玉')
    expect(document.activeElement).toBe(buttonContaining('松烟青玉'))

    await press(buttonContaining('松烟青玉'), 'ArrowDown')
    expectSingleTabStop('赤陶批注')
    expect(document.activeElement).toBe(buttonContaining('赤陶批注'))

    await press(buttonContaining('赤陶批注'), 'ArrowLeft')
    expectSingleTabStop('群青书签')
    expect(document.activeElement).toBe(buttonContaining('群青书签'))

    await press(buttonContaining('群青书签'), 'ArrowUp')
    expectSingleTabStop('琥珀灯影')
    expect(document.activeElement).toBe(buttonContaining('琥珀灯影'))

    await press(buttonContaining('琥珀灯影'), 'ArrowLeft')
    expectSingleTabStop('冬夜松烛')
    expect(document.activeElement).toBe(buttonContaining('冬夜松烛'))
  })

  it('Home、End、空格和回车都保持 radio 选择语义', async () => {
    const warm = buttonContaining('琥珀灯影')
    warm.focus()

    await press(warm, 'End')
    expectSingleTabStop('冬夜松烛')
    expect(document.activeElement).toBe(buttonContaining('冬夜松烛'))

    await press(buttonContaining('冬夜松烛'), 'Home')
    expectSingleTabStop('琥珀灯影')
    expect(document.activeElement).toBe(buttonContaining('琥珀灯影'))

    const tundra = buttonContaining('苔原微风')
    tundra.focus()
    await press(tundra, ' ')
    expectSingleTabStop('苔原微风')

    const winter = buttonContaining('冬夜松烛')
    winter.focus()
    await press(winter, 'Enter')
    expectSingleTabStop('冬夜松烛')
  })

  it('窄屏单列布局中上下键移动到相邻主题并循环', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        media: '(max-width: 620px)',
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    )

    const warm = buttonContaining('琥珀灯影')
    warm.focus()
    await press(warm, 'ArrowDown')
    expectSingleTabStop('松烟青玉')
    expect(document.activeElement).toBe(buttonContaining('松烟青玉'))

    await press(buttonContaining('松烟青玉'), 'ArrowUp')
    expectSingleTabStop('琥珀灯影')

    await press(buttonContaining('琥珀灯影'), 'ArrowUp')
    expectSingleTabStop('冬夜松烛')
    expect(document.activeElement).toBe(buttonContaining('冬夜松烛'))
  })

  it('选择主题、总开关和已掌握开关会立即更新设置状态', async () => {
    await act(async () => buttonContaining('赤陶批注').click())
    expect(buttonContaining('赤陶批注').getAttribute('aria-checked')).toBe('true')
    expect(buttonContaining('琥珀灯影').getAttribute('aria-checked')).toBe('false')

    const mode = container.querySelector<HTMLButtonElement>('[aria-label="翻翻模式开关"]')!
    await act(async () => mode.click())
    expect(mode.getAttribute('aria-checked')).toBe('true')

    const mastered = container.querySelector<HTMLButtonElement>('[aria-label="标出已掌握的词"]')!
    await act(async () => mastered.click())
    expect(mastered.getAttribute('aria-checked')).toBe('false')
  })

  it('英文界面使用审美名称，不出现技术型命名', () => {
    act(() => setLanguage('en'))
    expect(container.textContent).toContain('Amber Lamplight')
    expect(container.textContent).toContain('Pine Jade')
    expect(container.textContent).toContain('Ultramarine Bookmark')
    expect(container.textContent).toContain('Terracotta Ink')
    expect(container.textContent).toContain('Tundra Breeze')
    expect(container.textContent).toContain('Misty Study')
    expect(container.textContent).toContain('Winter Pine & Candle')
    expect(container.textContent?.toLowerCase()).not.toContain('color-blind')
  })
})
