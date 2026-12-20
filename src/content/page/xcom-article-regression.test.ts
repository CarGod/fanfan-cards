// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { slotFor } from './slot.ts'

const translate = vi.fn()
vi.mock('@/services/messaging.ts', () => ({
  sendMessage: (type: string, payload: { texts: string[]; hint?: string }) => translate(type, payload),
}))

const { PageTranslator } = await import('./pageTranslator.ts')

const PAGE_TITLE = '(1) AI 10X acceleration in 2027 | Elad Gil (@eladgil) on X'
const HEADING =
  'AI exponent. Communication & diffusion are linear, capability growth is exponential. 2 gaps are created'
const PARA =
  'AI capabilities are compounding on an exponent. Communication of AI is linear-ish and propagates via traditional media and word of mouth. Diffusion of AI is even slower. This creates the lag between the labs, the rest of AI companies, and the rest of the world. Two gaps are created:'
const ITEM_1 =
  'Understanding gap. The world is increasingly behind on its understanding of what AI can really do and what it means. The labs are 6 months ahead rest of Bay Area AI, which is 6 months ahead of rest of tech, which is a year + ahead of rest of world.'
const ITEM_2 =
  'Deployment gap. Deployment lags even further behind communication for the rest of the world. This means the revenue of today for major labs and lab adjacent token stream companies will look very small in 3-5 years as very little of the world has actually adopted AI'

const CLEAN: Record<string, string> = {
  [HEADING]: 'AI 指数级增长。传播与扩散是线性的，能力增长是指数级的。由此产生了 2 个差距',
  [PARA]: 'AI 能力正在呈指数级复利增长。AI 的传播近似线性，通过传统媒体和口碑扩散。AI 的普及甚至更慢。这造成了实验室、其余 AI 公司以及世界其他地区之间的滞后。由此产生了两个差距：',
  [ITEM_1]: '认知差距。世界越来越落后于对 AI 真正能做什么以及这意味着什么的理解。',
  [ITEM_2]: '部署差距。对于世界其他地区而言，部署甚至远远落后于传播。',
}

const settle = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms)
  await Promise.resolve()
}

beforeEach(() => {
  vi.useFakeTimers()
  translate.mockReset()
  document.title = PAGE_TITLE
  document.body.innerHTML = `
    <article>
      <h2 id="h">${HEADING}</h2>
      <p id="p">${PARA}</p>
      <ol>
        <li id="li1"><div><strong>Understanding gap.</strong> The world is increasingly behind on its understanding of what AI can really do and what it means. The labs are 6 months ahead rest of Bay Area AI, which is 6 months ahead of rest of tech, which is a year + ahead of rest of world.</div></li>
        <li id="li2"><div><strong>Deployment gap.</strong> Deployment lags even further behind communication for the rest of the world. This means the revenue of today for major labs and lab adjacent token stream companies will look very small in 3-5 years as very little of the world has actually adopted AI</div></li>
      </ol>
    </article>
  `
})

afterEach(() => {
  document.title = ''
  vi.useRealTimers()
})

describe('X.com long-form article regression (【页面】 leakage & index shift)', () => {
  it('never writes 【页面】 context headers into paragraph slots and recovers all items via hint-free retry', async () => {
    const polluted = '【页面】 (1) 2027 年 AI 实现 10 倍加速 | Elad Gil (@eladgil) 在 X 上'

    translate.mockImplementationOnce((_type: string, payload: { texts: string[]; hint?: string }) => {
      expect(payload.hint).toBe(PAGE_TITLE)
      return Promise.resolve({
        translations: [CLEAN[HEADING]!, polluted, polluted, ''],
      })
    })
    translate.mockImplementation((_type: string, payload: { texts: string[]; hint?: string }) => {
      // Retry batch must omit `hint` so page metadata cannot re-trigger the failure.
      expect(payload.hint).toBeUndefined()
      return Promise.resolve({
        translations: payload.texts.map((text) => CLEAN[text] ?? ''),
      })
    })

    const translator = new PageTranslator()
    translator.start({ range: 'all', targetLanguage: 'zh-CN' })
    await settle(200)

    expect(translate).toHaveBeenCalledTimes(2)
    expect(document.body.textContent).not.toContain('【页面】')
    expect(slotFor(document.getElementById('h')!)?.textContent).toBe(CLEAN[HEADING])
    expect(slotFor(document.getElementById('p')!)?.textContent).toBe(CLEAN[PARA])
    expect(slotFor(document.querySelector('#li1 > div')!)?.textContent).toBe(CLEAN[ITEM_1])
    expect(slotFor(document.querySelector('#li2 > div')!)?.textContent).toBe(CLEAN[ITEM_2])
    translator.stop()
  })

  it('rejects a mismatched translation array length instead of shifting translations onto wrong paragraphs', async () => {
    translate.mockImplementationOnce(() =>
      Promise.resolve({
        // Shifted/truncated response: 3 items for 4 units.
        translations: [CLEAN[PARA]!, CLEAN[ITEM_1]!, CLEAN[ITEM_2]!],
      }),
    )
    translate.mockImplementation((_type: string, payload: { texts: string[] }) =>
      Promise.resolve({
        translations: payload.texts.map((text) => CLEAN[text] ?? ''),
      }),
    )

    const translator = new PageTranslator()
    translator.start({ range: 'all', targetLanguage: 'zh-CN' })
    await settle(200)

    expect(translate).toHaveBeenCalledTimes(2)
    expect(slotFor(document.getElementById('h')!)?.textContent).toBe(CLEAN[HEADING])
    expect(slotFor(document.getElementById('p')!)?.textContent).toBe(CLEAN[PARA])
    expect(slotFor(document.querySelector('#li1 > div')!)?.textContent).toBe(CLEAN[ITEM_1])
    expect(slotFor(document.querySelector('#li2 > div')!)?.textContent).toBe(CLEAN[ITEM_2])
    translator.stop()
  })
})
