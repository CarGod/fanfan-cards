/**
 * Language pair configuration.
 *
 * Source is what the user is reading (auto-detected by default, or pinned).
 * Target is what explanations are written in — fixed by the user, never
 * detected: it is the language they think in, and having it change per page
 * would make the product feel unreliable.
 */

import type { MessageKey } from '@/i18n/index.ts'

export interface SourceLanguage {
  code: string
  /**
   * 下拉框里显示的名字，存的是文案键。
   *
   * 存键而不是存字：这两张表是模块级常量，写死文案等于把语言冻在模块加载那一刻。
   * 取值在 `Options.tsx` 的渲染里做。
   */
  labelKey: MessageKey
  /** Prompt-facing name. */
  name: string
  /** A selection must contain this script to be worth looking up. */
  script: RegExp | null
}

export interface TargetLanguage {
  code: string
  /** 同 {@link SourceLanguage.labelKey}：存键，渲染时再取。 */
  labelKey: MessageKey
  name: string
  /**
   * Script of the user's own language. When it is non-Latin we can safely skip
   * selections written entirely in it — nobody looks up their native words.
   * Latin-script targets get `null`, because an English speaker reading German
   * is selecting Latin text and must still be served.
   */
  nativeScript: RegExp | null
}

const LATIN = /\p{Script=Latin}/u
const HAN = /\p{Script=Han}/u
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u
const HANGUL = /\p{Script=Hangul}/u
const CYRILLIC = /\p{Script=Cyrillic}/u

export const SOURCE_LANGUAGES: readonly SourceLanguage[] = [
  { code: 'auto', labelKey: 'language.source.auto', name: 'the language of the text', script: null },
  { code: 'en', labelKey: 'language.source.en', name: 'English', script: LATIN },
  { code: 'ja', labelKey: 'language.source.ja', name: 'Japanese', script: JAPANESE },
  { code: 'ko', labelKey: 'language.source.ko', name: 'Korean', script: HANGUL },
  { code: 'de', labelKey: 'language.source.de', name: 'German', script: LATIN },
  { code: 'fr', labelKey: 'language.source.fr', name: 'French', script: LATIN },
  { code: 'es', labelKey: 'language.source.es', name: 'Spanish', script: LATIN },
  { code: 'ru', labelKey: 'language.source.ru', name: 'Russian', script: CYRILLIC },
]

export const TARGET_LANGUAGES: readonly TargetLanguage[] = [
  { code: 'zh-CN', labelKey: 'language.target.zh_cn', name: '简体中文', nativeScript: HAN },
  { code: 'zh-TW', labelKey: 'language.target.zh_tw', name: '繁體中文', nativeScript: HAN },
  { code: 'en', labelKey: 'language.target.en', name: 'English', nativeScript: null },
  { code: 'ja', labelKey: 'language.target.ja', name: '日本語', nativeScript: JAPANESE },
  { code: 'ko', labelKey: 'language.target.ko', name: '한국어', nativeScript: HANGUL },
  { code: 'de', labelKey: 'language.target.de', name: 'Deutsch', nativeScript: null },
  { code: 'fr', labelKey: 'language.target.fr', name: 'Français', nativeScript: null },
  { code: 'es', labelKey: 'language.target.es', name: 'Español', nativeScript: null },
  { code: 'ru', labelKey: 'language.target.ru', name: 'Русский', nativeScript: CYRILLIC },
]

export const DEFAULT_SOURCE = 'auto'
export const DEFAULT_TARGET = 'zh-CN'

export function sourceLanguage(code: string): SourceLanguage {
  return SOURCE_LANGUAGES.find((item) => item.code === code) ?? SOURCE_LANGUAGES[0]!
}

export function targetLanguage(code: string): TargetLanguage {
  return TARGET_LANGUAGES.find((item) => item.code === code) ?? TARGET_LANGUAGES[0]!
}

/** True when explanations should be written in Chinese. */
export function isChineseTarget(code: string): boolean {
  return code.startsWith('zh')
}

/**
 * Should a selection trigger a lookup at all?
 *
 * Two jobs: keep the pill away from punctuation and numbers, and keep it away
 * from the user's own language. Getting the second one wrong is what makes
 * these extensions feel like spyware — a pill popping up every time you select
 * a phone number on a page written in your own language.
 */
export function isLookupCandidate(
  text: string,
  languages: { source: string; target: string },
): boolean {
  const letters = [...text].filter((char) => /\p{L}/u.test(char))
  if (letters.length === 0) return false

  const source = sourceLanguage(languages.source)
  if (source.script) return letters.some((char) => source.script!.test(char))

  // Auto-detect: anything goes, except text made up entirely of the user's own
  // (non-Latin) script.
  const guard = targetLanguage(languages.target).nativeScript
  if (guard && letters.every((char) => guard.test(char))) return false
  return true
}


/**
 * Is this fragment worth sending to a translator?
 *
 * Page translation lives or dies on this predicate. Every false positive costs
 * money, latency, and — worst — puts a redundant line of text under something
 * that never needed one. On a page like x.com, without these rules, a Chinese
 * UI gets "translated" into identical Chinese, every @handle is echoed back,
 * and the result reads as vandalism rather than help.
 */
const COMPACT_BADGE_UNIT =
  /^[+-]?\d[\d,]*(?:\.\d+)?\s*(?:ms|s|sec|secs|m|min|mins|h|hr|hrs|d|w|wk|wks|mo|mos|y|yr|yrs|k|b|t|kb|mb|gb|tb|px|em|rem|fps|hz|khz|mhz|ghz)\+?$/i
const COMPACT_CLOCK_TIME =
  /^\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm|utc|gmt(?:[+-]\d{1,2})?|est|edt|pst|pdt|cst|cdt|jst|cet|cest|bst|ist)?$/i
const COMPACT_VERSION = /^v\s*\d+(?:\.\d+)+(?:-[\w.-]+)?$/i

export function shouldTranslateText(text: string, targetCode: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length === 0) return false

  const letters = [...trimmed].filter((char) => /\p{L}/u.test(char))
  if (letters.length === 0) return false

  // Strip surrounding separators/brackets (e.g. "· 2h", "(@eladgil)", "• example.com")
  // when checking whether the whole fragment is a non-prose token or badge.
  const core = trimmed.replace(/^[\s·•|—–/()[\]{}<>]+|[\s·•|—–/()[\]{}<>]+$/g, '')
  if (!core || !/\p{L}/u.test(core)) return false

  // Handles, emails, URLs, domains, subreddits and single-token technical IDs
  // are never prose. Plain single words like "Home" stay translatable because
  // nav items genuinely need it.
  if (!/\s/.test(core)) {
    if (/^(?:https?:\/\/|mailto:|ftp:\/\/)/i.test(core)) return false
    if (/^@[\w.-]+(?:@[\w.-]+)?$/i.test(core)) return false
    if (/^[ur]\/[\w-]+$/i.test(core)) return false
    if (/^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/i.test(core)) return false
    if (/^(?:www\.)?(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?$/i.test(core)) return false
    if (/[@#/\\.:0-9_]/.test(core) && core.length < 40) return false
  }
  if (/^(?:https?:\/\/|mailto:|ftp:\/\/)/i.test(core)) return false
  if (COMPACT_BADGE_UNIT.test(core) || COMPACT_CLOCK_TIME.test(core) || COMPACT_VERSION.test(core)) {
    return false
  }

  // Text already in the reader's own script needs no translation. Only applies
  // to non-Latin targets: for a Latin-script target we cannot tell "English" from
  // "German" by script alone, so we translate and let the model decide.
  const guard = targetLanguage(targetCode).nativeScript
  if (guard) {
    const inTarget = letters.filter((char) => guard.test(char)).length
    if (inTarget / letters.length > 0.6) return false
  }

  return true
}

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u

/**
 * 这些文字是不是读者要学的那门语言（设置里的「源语言」）。
 *
 * 双语字幕只在字幕是这门语言时才开：读者设了英语，一支中文字幕的视频不该被叠上一层
 * 一模一样的中文。按文字系统判断，不信网站的语言标签——B 站的 AI 字幕一律标「中文」，
 * `<track srclang>` 经常是空的或者错的。「自动」按英语算，这个产品是学英语的。
 *
 * 门槛是六成的字母属于那个文字系统：中文字幕里夹几个 AI、GPT 不算英文，
 * 英文字幕里夹一个人名不算中文。日文和中文共用汉字，得真有假名才算日文。
 */
export function isInSourceLanguage(texts: readonly string[], sourceCode: string): boolean {
  const source = sourceLanguage(sourceCode === 'auto' ? 'en' : sourceCode)
  const script = source.script
  if (!script) return true
  let letters = 0
  let hits = 0
  let kana = 0
  for (const text of texts) {
    for (const char of text) {
      if (!/\p{L}/u.test(char)) continue
      letters += 1
      if (script.test(char)) hits += 1
      if (KANA.test(char)) kana += 1
    }
  }
  if (letters === 0) return false
  if (hits / letters < 0.6) return false
  if (source.code === 'ja' && kana / letters < 0.05) return false
  return true
}

/**
 * True when a translation says nothing the original did not.
 *
 * The last line of defence: whatever the heuristics miss, a model handing back
 * the input unchanged must not become a duplicated line on the page.
 */
export function isRedundantTranslation(source: string, translation: string): boolean {
  const normalise = (value: string) => value.replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase()
  const a = normalise(source)
  // Providers sometimes echo a batch item number: "[1] Tibo". Only ignore
  // that prefix for duplicate detection; keep genuine numbered source content.
  const candidate = /^\s*\[\d+\]/.test(source)
    ? translation
    : translation.replace(/^\s*\[\d+\]\s*/, '')
  const b = normalise(candidate)
  return b.length === 0 || a === b
}


/**
 * Things a translation must carry over verbatim.
 *
 * @handles, hashtags, URLs and emails are content, not decoration: a tweet
 * whose ten @mentions vanished has lost the point of the post. Models drop them
 * because "there is nothing to translate", and no amount of prompting makes
 * that reliable — read-frog reached the same conclusion about its own markup
 * and started asserting integrity on the way back instead of asking nicely.
 */
const VERBATIM_TOKEN = /(?:https?:\/\/\S+|(?:^|[\s(（])@[A-Za-z0-9_]{2,}|(?:^|[\s(（])#[^\s#]{2,}|[\w.+-]+@[\w-]+\.[\w.]+)/gu

export function verbatimTokens(text: string): string[] {
  return [...text.matchAll(VERBATIM_TOKEN)].map((match) => match[0].trim()).filter(Boolean)
}

/**
 * Puts back whatever the model silently dropped.
 *
 * Appending is not elegant, but the alternative — a translation that quietly
 * omits every person the post mentioned — is a lie about the content. Anything
 * still present is left exactly where the model put it.
 */
export function repairOmissions(source: string, translation: string): string {
  if (!translation.trim()) return translation

  const missing = verbatimTokens(source).filter((token) => !translation.includes(token))
  if (missing.length === 0) return translation

  return `${translation.trimEnd()}\n${[...new Set(missing)].join(' ')}`
}

/**
 * 让译文的行结构和原文对上。
 *
 * 提示词里已经写了「输入几行、译文就几行」，但那是**请求时好好说**——
 * 和 @用户名 那件事一模一样，说了不算数。原文里的换行不是排版装饰：地址、诗、
 * 歌词、推文里分行的那几句，塌成一整段之后读者要重新去猜哪里断句，
 * 而他本来是靠这些行看懂结构的。
 *
 * 这里只做**可靠**的修复，修不了就返回 `null`，让调用方去逐行重译——
 * 那条路的结构是拼出来的，模型没有插手的余地。
 *
 * 返回 `null` 的判断标准是「我没法确定哪句对哪行」。硬猜出来的断句比塌成一段更糟：
 * 塌了读者知道自己在读一整段，断错了他会以为那就是原文的结构。
 */
export function conformLineShape(source: string, translation: string): string | null {
  const sourceLines = source.split('\n')
  const filled = sourceLines.filter((line) => line.trim())
  const translated = translation.split('\n').filter((line) => line.trim())

  // 原文本来就是一行：译文里多出来的换行是模型自己加的，合掉。
  if (filled.length <= 1) {
    return translated.join(' ').trim()
  }

  // 行数对不上，只靠这一份译文没法知道哪句属于哪行。
  if (translated.length !== filled.length) return null

  return rejoinOnSkeleton(source, translated)
}

/**
 * 按**原文的骨架**把逐行译文拼回去。
 *
 * 不直接用译文自己的换行：空行要落在原文空行的位置上，模型少给或多给一个空行，
 * 都不该让译文和原文错开一行——错开一行的对照，比不分行更难读。
 *
 * 每行译文里自带的换行会被压平。不压的话「按行拼接」这个保证就漏了：
 * 一行译回来两行，结构又对不上，而那时已经没有下一轮兜底了。
 */
export function rejoinOnSkeleton(source: string, lines: readonly string[]): string {
  let cursor = 0
  return source
    .split('\n')
    .map((line) =>
      line.trim() ? (lines[cursor++] ?? '').replace(/\s*\n\s*/g, ' ').trim() : '',
    )
    .join('\n')
}
