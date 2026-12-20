import { DEFAULT_SETTINGS } from '@/types/settings.ts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryAdapter, setStorageAdapter } from '@/storage/area.ts'
import { PROMPT_VERSION } from '@/ai/prompts.ts'
import { saveSettings } from '@/storage/repositories/settingsRepo.ts'
import {
  readTranslations,
  translationCacheSize,
  translationKey,
  writeTranslations,
} from '@/storage/repositories/translationCacheRepo.ts'
import { handleTranslateInput, handleTranslatePage } from './handlers/translate.ts'

beforeEach(() => setStorageAdapter(createMemoryAdapter()))
afterEach(() => {
  vi.unstubAllGlobals()
  setStorageAdapter(null)
})

function parseBatchSegments(user: string): Array<{ id: number; text: string }> {
  const firstLine = user.split('\n')[0] ?? ''
  const parsed = JSON.parse(firstLine) as { segments?: Array<{ id: number; text: string }> }
  return parsed.segments ?? []
}

/** Counts what actually reached a provider, which is what the cache is for. */
function stubProvider() {
  const sent: string[][] = []
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
    const user = body.messages[1]?.content ?? ''
    const segments = parseBatchSegments(user)
    const texts = segments.map((segment) => segment.text)
    sent.push(texts)
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                translations: segments.map((segment) => ({
                  id: segment.id,
                  text: `译:${segment.text}`,
                })),
              }),
            },
          },
        ],
      }),
      { status: 200 },
    )
  })
  return sent
}

async function useDeepSeek() {
  await saveSettings({
    provider: 'deepseek',
    providers: {
      ...DEFAULT_SETTINGS.providers,
      openai: { apiKey: '', model: '', baseUrl: '' },
      claude: { apiKey: '', model: '', baseUrl: '' },
      deepseek: { apiKey: 'k', model: 'test-model', baseUrl: 'https://api.example.com/v1' },
      gemini: { apiKey: '', model: '', baseUrl: '' },
      custom: { apiKey: '', model: '', baseUrl: '' },
    },
  })
}

describe('page translation cache', () => {
  it('isolates explicit video targets from the global page target and caches each target', async () => {
    const sent = stubProvider()
    await useDeepSeek()
    const texts = ['Hello world']
    await handleTranslatePage({ texts })
    await handleTranslatePage({ texts, targetLanguage: 'ja' })
    await handleTranslatePage({ texts, targetLanguage: 'ja' })
    await handleTranslatePage({ texts })
    expect(sent).toHaveLength(2)
    // The provider/cache contract is exercised by two distinct requests and two cache hits.
    expect(await translationCacheSize()).toBe(2)
  })

  it('repairs a source-plus-translation provider response and stores only the translation', async () => {
    await useDeepSeek()
    const text = 'these LLMs, the way they’re designed, I much rather have a four like a Opus 4.5 quality model run'
    const translation = '这些大语言模型，我宁愿让一个类似 Opus 4.5 质量的模型运行在'
    const fetch = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: {
      content: JSON.stringify({ translations: [`${text} ${translation}`] }),
    } }] }), { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    expect((await handleTranslatePage({ texts: [text] })).translations).toEqual([translation])
    expect((await handleTranslatePage({ texts: [text] })).translations).toEqual([translation])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('repairs an existing contaminated cache hit without another provider call', async () => {
    const sent = stubProvider()
    await useDeepSeek()
    const text = 'these language models should preserve Opus 4.5 quality while running faster'
    const translation = '这些语言模型应该在更快运行的同时保持 Opus 4.5 的质量'
    const key = translationKey({ providerId: 'deepseek', model: 'test-model', promptVersion: PROMPT_VERSION, target: 'zh-CN', text })
    await writeTranslations([[key, `${translation}\n${text}`]])
    expect((await handleTranslatePage({ texts: [text] })).translations).toEqual([translation])
    expect(await readTranslations([key])).toEqual([translation])
    expect(sent).toEqual([])
  })

  it('translates every segment the first time', async () => {
    const sent = stubProvider()
    await useDeepSeek()

    const result = await handleTranslatePage({ texts: ['One', 'Two'] })
    expect(result.translations).toEqual(['译:One', '译:Two'])
    expect(sent).toEqual([['One', 'Two']])
  })

  // Toggling translation off and on, or scrolling back up, must not re-bill the
  // user for text that was already translated.
  it('sends nothing at all when every segment is already cached', async () => {
    const sent = stubProvider()
    await useDeepSeek()

    await handleTranslatePage({ texts: ['One', 'Two'] })
    const again = await handleTranslatePage({ texts: ['One', 'Two'] })

    expect(again.translations).toEqual(['译:One', '译:Two'])
    expect(sent).toHaveLength(1)
  })

  it('sends only the segments it has never seen, and keeps the order', async () => {
    const sent = stubProvider()
    await useDeepSeek()

    await handleTranslatePage({ texts: ['One'] })
    const mixed = await handleTranslatePage({ texts: ['One', 'Two', 'Three'] })

    expect(sent[1]).toEqual(['Two', 'Three'])
    expect(mixed.translations).toEqual(['译:One', '译:Two', '译:Three'])
  })

  it('retries an omitted batch member alone and never caches the hole', async () => {
    const sent: string[][] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const user = body.messages[1]?.content ?? ''
      const segments = parseBatchSegments(user)
      const texts = segments.map((segment) => segment.text)
      sent.push(texts)
      const translations =
        segments.length > 1
          ? segments.map((segment, index) => ({
              id: segment.id,
              text: index === 1 ? '' : `译:${segment.text}`,
            }))
          : [{ id: 1, text: `补:${texts[0]}` }]
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ translations }) } }] }),
        { status: 200 },
      )
    })
    await useDeepSeek()

    const result = await handleTranslatePage({ texts: ['One', 'Two', 'Three'] })
    const again = await handleTranslatePage({ texts: ['One', 'Two', 'Three'] })

    expect(result.translations).toEqual(['译:One', '补:Two', '译:Three'])
    expect(again.translations).toEqual(result.translations)
    expect(sent).toEqual([['One', 'Two', 'Three'], ['Two']])
  })

  it('rejects leaked 【页面】 title output and empty holes, then recovers via hint-free retries without caching junk', async () => {
    const hint = '(1) AI 10X acceleration in 2027 | Elad Gil (@eladgil) on X'
    const polluted = '【页面】 (1) 2027 年 AI 实现 10 倍加速 | Elad Gil (@eladgil) 在 X 上'
    const paraA =
      'AI capabilities are compounding on an exponent. Communication of AI is linear-ish and propagates via traditional media and word of mouth.'
    const itemB =
      '1. Understanding gap. The world is increasingly behind on its understanding of what AI can really do and what it means.'
    const itemC =
      '2. Deployment gap. Deployment lags even further behind communication for the rest of the world.'

    const paraATrans = 'AI 能力正在呈指数级复利增长。AI 的传播近似线性，通过传统媒体和口碑扩散。'
    const itemBTrans = '1. 认知差距。世界越来越落后于对 AI 真正能做什么以及这意味着什么的理解。'
    const itemCTrans = '2. 部署差距。对于世界其他地区而言，部署甚至远远落后于传播。'
    const expectedByText: Record<string, string> = {
      [paraA]: paraATrans,
      [itemB]: itemBTrans,
      [itemC]: itemCTrans,
    }

    const calls: Array<{ system: string; texts: string[] }> = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ role: string; content: string }> }
      const system = body.messages[0]?.content ?? ''
      const user = body.messages[1]?.content ?? ''
      const segments = parseBatchSegments(user)
      const texts = segments.map((segment) => segment.text)
      calls.push({ system, texts })

      // First call reproduces the exact X.com incident: polluted 【页面】 title on A & B, missing C.
      const translations =
        calls.length === 1
          ? [
              { id: 1, text: polluted },
              { id: 2, text: polluted },
              { id: 3, text: '' },
            ]
          : [{ id: 1, text: expectedByText[texts[0] ?? ''] ?? '' }]

      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ translations }) } }] }),
        { status: 200 },
      )
    })
    await useDeepSeek()

    const result = await handleTranslatePage({ texts: [paraA, itemB, itemC], hint })

    expect(result.translations).toEqual([paraATrans, itemBTrans, itemCTrans])
    // Initial batch carries the isolated hint in system; all retries drop the hint completely.
    expect(calls[0]?.system).toContain(hint)
    for (const retry of calls.slice(1)) {
      expect(retry.system).not.toContain(hint)
      expect(retry.texts).toHaveLength(1)
    }

    // Subsequent run hits the clean cache with zero extra calls.
    const cached = await handleTranslatePage({ texts: [paraA, itemB, itemC], hint })
    expect(cached.translations).toEqual(result.translations)
    expect(calls).toHaveLength(4)
  })

  it('rejects duplicate-collided or unprefixed title leakage and falls back to plain single-text translation when batch retry also fails', async () => {
    const hint = '(1) AI 10X acceleration in 2027 | Elad Gil (@eladgil) on X'
    const paraA =
      'AI capabilities are compounding on an exponent. Communication of AI is linear-ish and propagates via traditional media.'
    const itemB =
      '1. Understanding gap. The world is increasingly behind on its understanding of what AI can really do.'

    const paraATrans = '单句兜底：AI 能力正在呈指数级复利增长。'
    const itemBTrans = '单句兜底：1. 认知差距。世界越来越落后于对 AI 能力的理解。'
    const fallbackByText: Record<string, string> = {
      [paraA]: paraATrans,
      [itemB]: itemBTrans,
    }

    let requestCount = 0
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      requestCount += 1
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ role: string; content: string }> }
      const user = body.messages[1]?.content ?? ''

      // Plain single-text fallback uses 【TEXT】 instead of JSON segments.
      if (user.includes('【TEXT】')) {
        const text = user.split('【TEXT】\n')[1]?.split('\n\n')[0] ?? ''
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({ translation: fallbackByText[text] ?? '', note: '' }),
                },
              },
            ],
          }),
          { status: 200 },
        )
      }

      const segments = parseBatchSegments(user)
      // Batch returns identical unprefixed text for both distinct paragraphs;
      // single-item batch retry returns empty to verify second-tier fallback.
      const translations =
        segments.length > 1
          ? [
              { id: 1, text: '2027 年 AI 实现 10 倍加速' },
              { id: 2, text: '2027 年 AI 实现 10 倍加速' },
            ]
          : [{ id: 1, text: '' }]
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ translations }) } }] }),
        { status: 200 },
      )
    })
    await useDeepSeek()

    const result = await handleTranslatePage({ texts: [paraA, itemB], hint })
    expect(result.translations).toEqual([paraATrans, itemBTrans])
    expect(requestCount).toBe(5) // 1 batch + 2 single-batch retries + 2 single-text fallbacks
  })

  it('treats a stale 【页面】-contaminated cache entry as a miss and replaces it', async () => {
    const sent = stubProvider()
    await useDeepSeek()
    const text = 'AI capabilities are compounding on an exponent.'
    const key = translationKey({
      providerId: 'deepseek',
      model: 'test-model',
      promptVersion: PROMPT_VERSION,
      target: 'zh-CN',
      text,
    })
    await writeTranslations([
      [key, '【页面】 (1) 2027 年 AI 实现 10 倍加速 | Elad Gil (@eladgil) 在 X 上'],
    ])

    const result = await handleTranslatePage({ texts: [text] })
    expect(result.translations).toEqual([`译:${text}`])
    expect(await readTranslations([key])).toEqual([`译:${text}`])
    expect(sent).toEqual([[text]])
  })

  it('does not falsely reject translating the article headline itself', async () => {
    const sent = stubProvider()
    await useDeepSeek()
    const headline = 'AI 10X acceleration in 2027'
    const hint = '(1) AI 10X acceleration in 2027 | Elad Gil (@eladgil) on X'

    const result = await handleTranslatePage({ texts: [headline], hint })
    expect(result.translations).toEqual([`译:${headline}`])
    expect(sent).toEqual([[headline]])
  })

  it('deduplicates identical source texts within one batch and fills every position', async () => {
    const sent = stubProvider()
    await useDeepSeek()

    const result = await handleTranslatePage({ texts: ['Read more', 'Other text', 'Read more'] })
    expect(result.translations).toEqual(['译:Read more', '译:Other text', '译:Read more'])
    expect(sent).toEqual([['Read more', 'Other text']])
  })

  it('treats a cached source echo as a miss instead of a permanent blank', async () => {
    const sent = stubProvider()
    await useDeepSeek()
    const text = 'Where are the gift-card terms?'
    await writeTranslations([
      [
        translationKey({
          providerId: 'deepseek',
          model: 'test-model',
          promptVersion: PROMPT_VERSION,
          target: 'zh-CN',
          text,
        }),
        text,
      ],
    ])

    const result = await handleTranslatePage({ texts: [text] })

    expect(result.translations).toEqual([`译:${text}`])
    expect(sent).toEqual([[text]])
  })
})

describe('input translation', () => {
  function stubSingleTranslation() {
    const prompts: Array<{ system: string; user: string }> = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ role: string; content: string }>
      }
      prompts.push({
        system: body.messages.find((message) => message.role === 'system')?.content ?? '',
        user: body.messages.find((message) => message.role === 'user')?.content ?? '',
      })
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({ translation: 'translated text', note: '' }),
              },
            },
          ],
        }),
        { status: 200 },
      )
    })
    return prompts
  }

  it('uses English by default even when page translation targets another language', async () => {
    const prompts = stubSingleTranslation()
    await useDeepSeek()
    await saveSettings({ targetLanguage: 'ja' })

    const result = await handleTranslateInput({ text: '你好，世界' })

    expect(result).toEqual({ translation: 'translated text', targetLanguage: 'en' })
    expect(prompts[0]?.system).toContain('into English')
  })

  it('follows the page target only when the user explicitly selects follow', async () => {
    const prompts = stubSingleTranslation()
    await useDeepSeek()
    await saveSettings({
      targetLanguage: 'ja',
      inputTranslationTargetLanguage: 'follow',
    })

    const result = await handleTranslateInput({ text: 'Hello' })

    expect(result.targetLanguage).toBe('ja')
    expect(prompts[0]?.system).toContain('into 日本語')
  })

  it('can override the page target with its own persisted language', async () => {
    const prompts = stubSingleTranslation()
    await useDeepSeek()
    await saveSettings({
      targetLanguage: 'en',
      inputTranslationTargetLanguage: 'ja',
    })

    const result = await handleTranslateInput({ text: 'Hello' })

    expect(result.targetLanguage).toBe('ja')
    expect(prompts[0]?.system).toContain('into 日本語')
  })

  it('reuses a cached input translation without billing the provider again', async () => {
    const prompts = stubSingleTranslation()
    await useDeepSeek()

    await handleTranslateInput({ text: 'Hello' })
    const second = await handleTranslateInput({ text: 'Hello' })

    expect(second.translation).toBe('translated text')
    expect(prompts).toHaveLength(1)
  })

  it('does not replace a draft with the offline provider placeholder', async () => {
    await saveSettings({ provider: 'mock' })
    await expect(handleTranslateInput({ text: 'Hello world' })).rejects.toMatchObject({
      code: 'no_api_key',
    })
  })

  // 不配 Key 的默认后端是谷歌翻译接口：草稿要真的被翻译，而不是被拒绝。
  it('translates a draft through the free translator when no key is configured', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(String(url))
      return new Response(JSON.stringify({ sentences: [{ trans: '你好世界', orig: 'Hello world' }], src: 'en' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })
    const result = await handleTranslateInput({ text: 'Hello world' })
    expect(result.translation).toBe('你好世界')
    expect(urls[0]).toContain('translate.googleapis.com/translate_a/single')
    expect(urls[0]).toContain('tl=en')
  })
})

describe('translationCacheRepo', () => {
  const key = (text: string) =>
    translationKey({ providerId: 'p', model: 'm', promptVersion: 'v', target: 'zh-CN', text })

  it('reads back what it wrote, and misses cleanly', async () => {
    await writeTranslations([[key('a'), '译a']])
    expect(await readTranslations([key('a'), key('b')])).toEqual(['译a', null])
  })

  it('never caches an empty translation', async () => {
    await writeTranslations([[key('a'), '  ']])
    expect(await translationCacheSize()).toBe(0)
  })

  it('keys on the text itself, so edited text is simply a different entry', async () => {
    await writeTranslations([[key('hello'), '你好']])
    expect(await readTranslations([key('hello!')])).toEqual([null])
  })
})
