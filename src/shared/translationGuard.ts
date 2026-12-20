import { verbatimTokens } from './language.ts'

/**
 * Guards against prompt-context leakage and batch-degeneration output.
 *
 * Shared by the background handler (cache read/write + batch verification) and
 * the content-side slot writers (last line of defence before mutating the DOM).
 */

/**
 * Prompt/protocol headers that must never leak into a translation unless the
 * source text itself carried the same marker.
 */
const LEAKED_MARKER =
  /^\s*(?:【(?:页面|页面标题|上下文|参考上下文|参考页面主题|PAGE\s*TITLE|CONTEXT|共\s*\d+\s*段)[^】]*】|<\/?page_title>)/i

const LEAKED_TAG = /<\/?page_title>/i

/** Notification badge prefix common on X/social tabs, e.g. "(1) Title | Author on X". */
const COUNT_PREFIX = /^\((\d+)\)\s+/

function normaliseLoose(value: string): string {
  return value.replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase()
}

/** Distinct Latin words (len >= 2) or multi-digit numbers used to detect title leakage. */
function distinctIdentifierTokens(value: string): string[] {
  const matches = value.match(/[A-Za-z][A-Za-z0-9_'-]{1,}|\d{2,}/g) ?? []
  return [...new Set(matches.map((token) => token.toLowerCase()))]
}

/**
 * True when `source` is itself the page title (or a substantial part of it),
 * e.g. translating the article's `<h1>` headline. Such segments must never be
 * rejected by the page-title leakage check.
 */
function isSourcePartOfHint(source: string, hint: string): boolean {
  const normSource = normaliseLoose(source)
  const normHint = normaliseLoose(hint)
  if (!normSource || !normHint) return false
  if (normHint.includes(normSource) || normSource.includes(normHint)) return true

  const sourceTokens = distinctIdentifierTokens(source)
  if (sourceTokens.length === 0) return false
  const hintTokenSet = new Set(distinctIdentifierTokens(hint))
  const overlap = sourceTokens.filter((token) => hintTokenSet.has(token)).length
  return overlap / sourceTokens.length >= 0.6
}

/**
 * Returns true when `output` looks like leaked prompt markup or a translated
 * page title (`hint`) rather than a translation of `source`.
 */
export function isContaminatedTranslation(source: string, output: string, hint?: string): boolean {
  const trimmedSource = source.trim()
  const trimmedOutput = output.trim()
  if (!trimmedOutput) return false

  // 1. Prompt / protocol markers that never appeared in the source.
  if (LEAKED_MARKER.test(trimmedOutput) && !LEAKED_MARKER.test(trimmedSource)) return true
  if (LEAKED_TAG.test(trimmedOutput) && !LEAKED_TAG.test(trimmedSource)) return true

  // 2. Page-title leakage even when the model dropped the wrapper marker.
  const trimmedHint = hint?.trim() ?? ''
  if (!trimmedHint || isSourcePartOfHint(trimmedSource, trimmedHint)) return false

  const normHint = normaliseLoose(trimmedHint)
  const normOutput = normaliseLoose(trimmedOutput)
  if (normHint.length >= 8 && normOutput === normHint) return true

  // 2a. Verbatim tokens (@handles, #tags, URLs, emails) exclusive to `hint`.
  const lowerSource = trimmedSource.toLowerCase()
  const lowerOutput = trimmedOutput.toLowerCase()
  const hintOnlyVerbatim = verbatimTokens(trimmedHint).filter(
    (token) => !lowerSource.includes(token.toLowerCase()),
  )
  if (hintOnlyVerbatim.some((token) => lowerOutput.includes(token.toLowerCase()))) {
    return true
  }

  // Compute Latin/number tokens exclusive to `hint` (not present in `source`).
  const sourceTokenSet = new Set(distinctIdentifierTokens(trimmedSource))
  const hintOnlyTokens = distinctIdentifierTokens(trimmedHint).filter(
    (token) => !sourceTokenSet.has(token),
  )
  const outputTokenSet = new Set(distinctIdentifierTokens(trimmedOutput))
  const leakedTokens = hintOnlyTokens.filter((token) => outputTokenSet.has(token))

  // 2b. Identical tab notification counter prefix like "(1) " that came from the title.
  const hintCount = COUNT_PREFIX.exec(trimmedHint)?.[1]
  const outputCount = COUNT_PREFIX.exec(trimmedOutput)?.[1]
  const sourceCount = COUNT_PREFIX.exec(trimmedSource)?.[1]
  if (hintCount && outputCount === hintCount && sourceCount !== hintCount) {
    if (leakedTokens.length >= 1 || (trimmedHint.includes('|') && trimmedOutput.includes('|'))) {
      return true
    }
  }

  // 2c. Pipe-delimited page title structure ("Title | Author / Site") leaked into body prose.
  if (
    trimmedHint.includes('|') &&
    !trimmedSource.includes('|') &&
    trimmedOutput.includes('|') &&
    leakedTokens.length >= 2
  ) {
    return true
  }

  return false
}

/**
 * Detects batch-level degeneration where distinct prose segments receive the
 * exact same translation (for example, a model repeating the translated page
 * title or one paragraph across multiple slots).
 *
 * Short UI strings ("Next" / "Continue" -> "继续") are allowed to share a
 * translation; only substantial prose or longer identical outputs are flagged.
 */
export function findDuplicateCollisionIndices(
  sources: readonly string[],
  translations: ReadonlyArray<string | null>,
): Set<number> {
  const groups = new Map<string, number[]>()

  translations.forEach((translation, index) => {
    if (!translation) return
    const normTranslation = normaliseLoose(translation)
    if (!normTranslation) return
    const indices = groups.get(normTranslation)
    if (indices) indices.push(index)
    else groups.set(normTranslation, [index])
  })

  const collisions = new Set<number>()
  for (const [normTranslation, indices] of groups) {
    if (indices.length < 2) continue
    const distinctSources = new Set(indices.map((index) => normaliseLoose(sources[index] ?? '')))
    if (distinctSources.size < 2) continue

    const hasSubstantialSource = indices.some((index) => {
      const text = (sources[index] ?? '').trim()
      const words = text.match(/\p{L}+/gu)?.length ?? 0
      return text.length >= 25 || words >= 5
    })
    if (!hasSubstantialSource && normTranslation.length < 8) continue

    for (const index of indices) collisions.add(index)
  }

  return collisions
}
