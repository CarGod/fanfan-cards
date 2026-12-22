// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { SubtitleOverlay } from './subtitleOverlay.ts'
import { alignedDisplayCues, groupCues, spreadTranslations } from './segment.ts'
import type { Cue } from './timedtext.ts'

const cues: Cue[] = [
  { startMs: 0, endMs: 1000, text: 'This is the best local model' },
  { startMs: 1000, endMs: 2000, text: 'that you can run today' },
  { startMs: 5000, endMs: 6000, text: 'weights stay on your machine' },
]

let overlay: SubtitleOverlay

beforeEach(() => {
  document.body.innerHTML = ''
  overlay = new SubtitleOverlay({ mode: 'bilingual', fontScale: 1, background: 0.7 })
  document.body.append(overlay.element)
})

const source = () => document.querySelector('.fanfan-subtitle-overlay-source') as HTMLElement
const translation = () =>
  document.querySelector('.fanfan-subtitle-overlay-translation') as HTMLElement

describe('字幕叠加层', () => {
  it('双语模式同时显示原文与译文', () => {
    overlay.render(cues, ['这是最好的本地模型'], 500)
    const capsule = overlay.element.querySelector('.fanfan-video-subtitle-capsule')
    expect(capsule?.children).toHaveLength(2)
    expect(source().parentElement).toBe(translation().parentElement)
    expect(source().textContent).toBe('This is the best local model')
    expect(translation().textContent).toBe('这是最好的本地模型')
    expect(source().style.display).toBe('')
  })

  it('仅译文模式把原文藏起来，但仍然保留在 DOM 里', () => {
    overlay.setOptions({ mode: 'translationOnly', fontScale: 1, background: 0.7 })
    overlay.render(cues, ['这是最好的本地模型'], 500)
    expect(source().style.display).toBe('none')
    expect(translation().textContent).toBe('这是最好的本地模型')
  })

  it('切换模式立刻生效，不用等到下一句', () => {
    overlay.render(cues, ['这是最好的本地模型'], 500)
    overlay.setOptions({ mode: 'translationOnly', fontScale: 1, background: 0.7 })
    overlay.render(cues, ['这是最好的本地模型'], 500)
    expect(source().style.display).toBe('none')
  })

  it('译文还没到时显示占位，而不是让整行消失', () => {
    // 字幕行忽有忽无比慢一点更难受。
    overlay.render(cues, [], 500)
    expect(source().textContent).toBe('This is the best local model')
    expect(translation().textContent).toBe('…')
  })

  it('译文迟到后能补上——refresh 让下一次 render 不被去重挡住', () => {
    overlay.render(cues, [], 500)
    overlay.refresh()
    overlay.render(cues, ['这是最好的本地模型'], 500)
    expect(translation().textContent).toBe('这是最好的本地模型')
  })

  it('落在没有字幕的空隙里整层隐藏', () => {
    overlay.render(cues, ['a', 'b', 'c'], 3000)
    expect(overlay.element.style.visibility).toBe('hidden')
  })

  it('不吃点击——播放器的控件在它下面', () => {
    expect(overlay.element.style.pointerEvents).toBe('none')
  })

  it('标了 notranslate，别的翻译扩展不会再翻我们的译文', () => {
    expect(overlay.element.getAttribute('translate')).toBe('no')
    expect(overlay.element.classList.contains('notranslate')).toBe(true)
  })

  it('字号跟着播放器宽度走，不跟着窗口走', () => {
    const sizeOf = (element: HTMLElement) => Number.parseFloat(element.style.fontSize)

    // 一个 1280 宽的播放器，译文大约 25px——对着 YouTube 自己的默认字号调的。
    overlay.setPlayerWidth(1280)
    const normal = sizeOf(translation())
    expect(normal).toBeGreaterThan(20)
    expect(normal).toBeLessThan(30)

    // 全屏，播放器变宽，字跟着变大。第一版用 vw，拉宽窗口就变大，
    // 而播放器根本没变——那是把字幕锚在了错误的参照物上。
    overlay.setPlayerWidth(1920)
    expect(sizeOf(translation())).toBeGreaterThan(normal)
  })

  it('倍率作用于两行，且译文始终大于原文', () => {
    const sizeOf = (element: HTMLElement) => Number.parseFloat(element.style.fontSize)
    overlay.setPlayerWidth(1280)
    const before = sizeOf(translation())

    overlay.setOptions({ mode: 'bilingual', fontScale: 0.8, background: 0.7 })
    expect(sizeOf(translation())).toBeLessThan(before)
    // 译文是读者真正要看的那一行，不能比原文小。
    expect(sizeOf(translation())).toBeGreaterThan(sizeOf(source()))
  })

  // 小屏上的迷你播放器和 4K 全屏是同一段代码，两头都不能失控。
  it('两头都收住：迷你播放器不会小到看不见，全屏不会大到糊满画面', () => {
    const sizeOf = (element: HTMLElement) => Number.parseFloat(element.style.fontSize)
    overlay.setPlayerWidth(300)
    expect(sizeOf(translation())).toBeGreaterThanOrEqual(13)
    overlay.setPlayerWidth(3840)
    expect(sizeOf(translation())).toBeLessThanOrEqual(46)
  })

  it('底衬不透明度可调，调到没有时改由描边扛住画面', () => {
    overlay.setOptions({ mode: 'bilingual', fontScale: 1, background: 0 })
    expect(overlay.element.style.getPropertyValue('--ff-subtitle-alpha')).toBe('0')
    expect(overlay.element.dataset['bare']).toBe('true')

    overlay.setOptions({ mode: 'bilingual', fontScale: 1, background: 0.7 })
    expect(overlay.element.dataset['bare']).toBe('false')
  })
})

/**
 * 「关掉再打开」走的路径和「换视频」不一样。
 *
 * 换视频会新建一个 SubtitleOverlay，去重用的 `lastIndex` 自然是干净的；
 * 而在同一支视频上关掉再打开，用的还是同一个实例——`lastIndex` 停在关掉那一刻的
 * 下标上，下一次 render 被去重挡回去，画面上就一个字都没有。
 *
 * 这也是为什么这一组用例要显式地「藏起来再 render 一次」：那正是
 * `teardownRun()` 对叠加层做的全部事情。
 */
describe('藏起来之后再显示', () => {
  it('只把 visibility 设成 hidden，同一条字幕上再 render 是不会回来的', () => {
    overlay.render(cues, ['这是最好的本地模型'], 500)
    overlay.element.style.visibility = 'hidden'

    overlay.render(cues, ['这是最好的本地模型'], 500)
    expect(overlay.element.style.visibility).toBe('hidden')
  })

  it('refresh() 之后同一条字幕能重新画出来', () => {
    overlay.render(cues, ['这是最好的本地模型'], 500)
    overlay.element.style.visibility = 'hidden'

    overlay.refresh()
    overlay.render(cues, ['这是最好的本地模型'], 500)
    expect(overlay.element.style.visibility).toBe('visible')
    expect(translation().textContent).toBe('这是最好的本地模型')
  })

  it('播放头跨到下一条时本来就会自己回来——所以症状是空白一会儿，不是永久空白', () => {
    overlay.render(cues, ['这是最好的本地模型', '你今天就能跑'], 500)
    overlay.element.style.visibility = 'hidden'

    overlay.render(cues, ['这是最好的本地模型', '你今天就能跑'], 1500)
    expect(overlay.element.style.visibility).toBe('visible')
  })
})


describe('group-aligned bilingual captions', () => {
  const fragments: Cue[] = [
    { startMs: 0, endMs: 3500, text: "When it does dumb things on the back end, it's" },
    { startMs: 1000, endMs: 4500, text: 'really frustrating.' },
    { startMs: 2000, endMs: 3000, text: 'It is not better in many ways.' },
    { startMs: 7000, endMs: 8000, text: 'Now another topic.' },
  ]
  const groups = groupCues(fragments)
  const display = alignedDisplayCues(fragments, groups)
  const translated = spreadTranslations(fragments, groups, ['做蠢事真的很让人沮丧。', '很多地方没有更好。', '现在换个话题。'])

  it('shows the exact complete source sent for translation throughout a group', () => {
    for (const time of [0, 999, 1000, 1999]) {
      overlay.render(display, translated, time)
      expect(source().textContent).toBe(groups[0]!.text)
      expect(source().textContent).toContain('really frustrating.')
      expect(translation().textContent).toBe('做蠢事真的很让人沮丧。')
    }
  })

  it('advances both languages at the next group boundary despite overlapping ASR windows', () => {
    overlay.render(display, translated, 1999)
    overlay.render(display, translated, 2000)
    expect(source().textContent).toBe('It is not better in many ways.')
    expect(translation().textContent).toBe('很多地方没有更好。')
    expect(display[1]!.endMs).toBe(2000)
  })

  it('hides at exact end and in silence; seeking backwards restores the matching pair', () => {
    for (const time of [3000, 4500, 6999, 8000, 10000, -1]) {
      overlay.render(display, translated, time)
      expect(overlay.element.style.visibility).toBe('hidden')
    }
    overlay.render(display, translated, 7500)
    expect(source().textContent).toBe('Now another topic.')
    overlay.render(display, translated, 500)
    expect(source().textContent).toBe(groups[0]!.text)
    expect(translation().textContent).toBe('做蠢事真的很让人沮丧。')
  })

  it('preserves a short silence within one group and waits for its matching translation', () => {
    const raw = [
      { startMs: 0, endMs: 500, text: 'I really' },
      { startMs: 800, endMs: 1200, text: 'really mean it.' },
    ]
    const grouped = groupCues(raw)
    const paired = alignedDisplayCues(raw, grouped)
    overlay.render(paired, [], 100)
    expect(source().textContent).toBe('I really really mean it.')
    expect(translation().textContent).toBe('…')
    overlay.render(paired, [], 500)
    expect(overlay.element.style.visibility).toBe('hidden')
    overlay.render(paired, [], 800)
    overlay.refresh()
    overlay.render(paired, spreadTranslations(raw, grouped, ['我真的真的当真。']), 800)
    expect(source().textContent).toBe('I really really mean it.')
    expect(translation().textContent).toBe('我真的真的当真。')
  })
})


it('aligns the reported video’s real overlapping ASR windows without dropping source words', () => {
  // Verified json3 excerpt from cjhYw_mCEZ8. The translation is a test marker,
  // not a claimed transcript of the model output or a complete video sentence.
  const raw = [
    { startMs: 208120, endMs: 212680, text: 'summarizes it for me and does absolutely' },
    { startMs: 210320, endMs: 214600, text: "dumb things on the back end, it's" },
    { startMs: 212680, endMs: 216680, text: "extremely frustrating. There's a lot of" },
  ]
  const groups = groupCues(raw)
  const display = alignedDisplayCues(raw, groups)
  const translations = spreadTranslations(raw, groups, ['对应整组的测试译文'])
  expect(groups).toHaveLength(1)
  expect(display.map((cue) => cue.endMs)).toEqual([210320, 212680, 216680])
  for (const time of [208120, 210319, 210320, 212679, 212680, 216679]) {
    overlay.render(display, translations, time)
    expect(source().textContent).toBe(raw.map((cue) => cue.text).join(' '))
    expect(translation().textContent).toBe('对应整组的测试译文')
  }
  overlay.render(display, translations, 216680)
  expect(overlay.element.style.visibility).toBe('hidden')
})
