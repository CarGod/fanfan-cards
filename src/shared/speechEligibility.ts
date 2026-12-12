/**
 * Shared eligibility and URL rules for dictionary pronunciation audio.
 *
 * Kept pure so both the UI layer (`src/services/speech.ts`) and the MV3 worker
 * handler (`src/background/handlers/speech.ts`) agree on which texts qualify.
 */
const MAX_DICTIONARY_WORDS = 4
const MAX_DICTIONARY_CHARS = 64

export const DICTIONARY_AUDIO_BASE_URL = 'https://dict.youdao.com/dictvoice'

/**
 * Normalizes a word or short English phrase for dictionary pronunciation.
 * Returns `null` for empty strings, non-English text, or long sentences (> 4 words)
 * that should go straight to browser speech synthesis.
 */
export function normalizeDictionaryAudioText(text: string): string | null {
  let cleaned = text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”()[\]]+|["'“”()[\],;:!?]+$/g, '')
    .trim()

  // Strip a trailing sentence period on plain words/phrases ("ephemeral."),
  // while keeping dotted abbreviations like "U.S." or "e.g.".
  if (cleaned.endsWith('.') && cleaned.indexOf('.') === cleaned.length - 1) {
    cleaned = cleaned.slice(0, -1).trim()
  }

  if (!cleaned || cleaned.length > MAX_DICTIONARY_CHARS) return null
  if (!/[A-Za-z]/.test(cleaned)) return null
  if (!/^[A-Za-z0-9\s'.,-]+$/.test(cleaned)) return null

  const words = cleaned.split(' ').filter(Boolean)
  if (words.length === 0 || words.length > MAX_DICTIONARY_WORDS) return null
  return cleaned
}

export function isDictionaryAudioEligible(text: string): boolean {
  return normalizeDictionaryAudioText(text) !== null
}

/** Builds the Youdao American English (`type=2`) dictionary voice URL. */
export function buildDictionaryAudioUrl(text: string): string {
  return `${DICTIONARY_AUDIO_BASE_URL}?audio=${encodeURIComponent(text)}&type=2`
}
