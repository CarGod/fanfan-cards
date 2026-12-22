import { sendMessage } from '@/services/messaging.ts'
import {
  buildDictionaryAudioUrl,
  isDictionaryAudioEligible,
  normalizeDictionaryAudioText,
} from '@/shared/speechEligibility.ts'

export { buildDictionaryAudioUrl, isDictionaryAudioEligible, normalizeDictionaryAudioText }

/**
 * Pronunciation service:
 * 1. For English words & short phrases (<= 4 words), prefer real human US English
 *    dictionary audio fetched through the background worker (bypassing COEP and
 *    host-page CSP) and decoded via Web Audio API, bounded by a 2.5s timeout.
 * 2. When offline, timed out, unrecorded, or reading full sentences, fall back
 *    smoothly to `window.speechSynthesis` with a curated high-quality English
 *    voice picker that explicitly excludes macOS novelty/raspy voices.
 */

const DICTIONARY_AUDIO_TIMEOUT_MS = 2_500
const DEFAULT_SYNTHESIS_RATE = 0.95
const AUDIO_CONTEXT_RESUME_CAP_MS = 800
const CLIENT_CACHE_LIMIT = 40

/**
 * macOS novelty / raspy / joke system voices.
 *
 * `speechSynthesis.getVoices()` on macOS lists voices alphabetically, so naive
 * `en-US && localService` matching picks "Albert" first — a quiet, hoarse voice.
 */
const BLOCKED_VOICE_NAMES = new Set([
  'albert',
  'bad news',
  'bahh',
  'bells',
  'boing',
  'bubbles',
  'cellos',
  'fred',
  'good news',
  'jester',
  'junior',
  'kathy',
  'organ',
  'ralph',
  'superstar',
  'trinoids',
  'whisper',
  'wobble',
  'zarvox',
])

const PREFERRED_US_NAMES = ['samantha', 'alex', 'ava', 'allison', 'nicky', 'aaron']
const PREFERRED_EN_NAMES = ['daniel', 'karen', 'moira', 'tessa', 'rishi', 'serena', 'victoria']
const QUALITY_HINT_PATTERN = /\b(natural|enhanced|premium|siri)\b/i

interface DecodedCacheEntry {
  bytes: Uint8Array
  mimeType: string
}

const clientAudioCache = new Map<string, DecodedCacheEntry>()

let cachedVoice: SpeechSynthesisVoice | null | undefined
let playbackGeneration = 0
let playbackListener: ((playing: boolean) => void) | undefined

// A cancelled request can finish after a new card starts speaking.
function notifyPlayback(generation: number, playing: boolean) {
  if (generation !== playbackGeneration) return
  playbackListener?.(playing)
  if (!playing) playbackListener = undefined
}

let activeAudioStop: (() => void) | null = null
let sharedAudioContext: AudioContext | null = null

function canUseSynthesis(): boolean {
  return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'
}

function canUseWebAudio(): boolean {
  return typeof AudioContext !== 'undefined' || typeof (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined'
}

function canUseHtmlAudio(): boolean {
  return typeof Audio !== 'undefined'
}

function canSendExtensionMessage(): boolean {
  return typeof chrome !== 'undefined' && typeof chrome.runtime?.sendMessage === 'function'
}

export function canSpeak(): boolean {
  return canUseSynthesis() || canUseWebAudio() || canUseHtmlAudio()
}

function normalizeVoiceName(name: string): string {
  return name.trim().toLowerCase()
}

function baseVoiceName(name: string): string {
  return name.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase()
}

function isBlockedVoice(voice: SpeechSynthesisVoice): boolean {
  const full = normalizeVoiceName(voice.name)
  const base = baseVoiceName(voice.name)
  return BLOCKED_VOICE_NAMES.has(full) || BLOCKED_VOICE_NAMES.has(base)
}

function isEnglishLang(lang: string): boolean {
  return /^en(?:[-_]|$)/i.test(lang.trim())
}

function isUsEnglishLang(lang: string): boolean {
  return /^en[-_]us$/i.test(lang.trim())
}

function voiceScore(voice: SpeechSynthesisVoice): number {
  const full = normalizeVoiceName(voice.name)
  const base = baseVoiceName(voice.name)
  const isUS = isUsEnglishLang(voice.lang)
  const hasQualityHint = QUALITY_HINT_PATTERN.test(voice.name)

  if (full === 'google us english' || base === 'google us english') return 1_000

  if (isUS && hasQualityHint) {
    const namedIndex = PREFERRED_US_NAMES.indexOf(base)
    return 900 - (namedIndex >= 0 ? namedIndex : 50)
  }

  const usIndex = PREFERRED_US_NAMES.indexOf(base)
  if (isUS && usIndex >= 0) return 800 - usIndex

  if (full.startsWith('google uk english')) return 720

  if (hasQualityHint) {
    const enIndex = PREFERRED_EN_NAMES.indexOf(base)
    return 680 - (enIndex >= 0 ? enIndex : 50)
  }

  const enIndex = PREFERRED_EN_NAMES.indexOf(base)
  if (enIndex >= 0) return 600 - enIndex

  if (usIndex >= 0) return 560 - usIndex

  if (isUS) return voice.default ? 420 : 400
  return voice.default ? 220 : 200
}

/**
 * Selects the best available English synthesis voice without requiring `localService`
 * and while strictly excluding macOS novelty/raspy voices.
 */
export function pickEnglishVoice(providedVoices?: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!providedVoices) {
    if (!canUseSynthesis()) return null
    if (cachedVoice !== undefined) return cachedVoice
    const liveVoices = speechSynthesis.getVoices()
    // Do not permanently cache `null` before Chrome finishes populating voices.
    if (liveVoices.length === 0) return null
    cachedVoice = pickEnglishVoice(liveVoices)
    return cachedVoice
  }

  const candidates = providedVoices.filter((voice) => isEnglishLang(voice.lang) && !isBlockedVoice(voice))
  if (candidates.length === 0) return null

  let best = candidates[0]!
  let bestScore = voiceScore(best)
  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i]!
    const score = voiceScore(candidate)
    if (score > bestScore) {
      best = candidate
      bestScore = score
    }
  }
  return best
}

function stopActiveOutputs(): void {
  const stop = activeAudioStop
  activeAudioStop = null
  if (stop) {
    try {
      stop()
    } catch {
      // Stopping an already-ended audio node is harmless.
    }
  }
  if (canUseSynthesis()) {
    try {
      speechSynthesis.cancel()
    } catch {
      // Ignore synthesis cancellation errors in restricted environments.
    }
  }
}

/** Cancels any active or pending pronunciation playback. */
export function stopSpeaking(): void {
  playbackGeneration += 1
  stopActiveOutputs()
  notifyPlayback(playbackGeneration, false)
}

function readClientCache(key: string): DecodedCacheEntry | null {
  const hit = clientAudioCache.get(key)
  if (!hit) return null
  clientAudioCache.delete(key)
  clientAudioCache.set(key, hit)
  return hit
}

function writeClientCache(key: string, entry: DecodedCacheEntry): void {
  if (clientAudioCache.has(key)) clientAudioCache.delete(key)
  clientAudioCache.set(key, entry)
  while (clientAudioCache.size > CLIENT_CACHE_LIMIT) {
    const oldest = clientAudioCache.keys().next().value
    if (oldest === undefined) break
    clientAudioCache.delete(oldest)
  }
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  if (timeoutMs <= 0) return Promise.reject(new Error('speech_timeout'))
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('speech_timeout')), timeoutMs)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

function getAudioContext(): AudioContext | null {
  if (!canUseWebAudio()) return null
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') return sharedAudioContext
  const Ctor =
    typeof AudioContext !== 'undefined'
      ? AudioContext
      : (globalThis as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  sharedAudioContext = new Ctor()
  return sharedAudioContext
}

async function fetchDictionaryAudioBytes(
  normalized: string,
  remainingMs: () => number,
): Promise<DecodedCacheEntry | null> {
  const key = normalized.toLowerCase()
  const cached = readClientCache(key)
  if (cached) return cached

  const reply = await withTimeout(sendMessage('speech/audio', { text: normalized }), remainingMs())
  if (!reply || !reply.base64) return null

  const bytes = base64ToBytes(reply.base64)
  if (bytes.byteLength === 0) return null

  const entry: DecodedCacheEntry = { bytes, mimeType: reply.mimeType || 'audio/mpeg' }
  writeClientCache(key, entry)
  return entry
}

async function playWithWebAudio(
  bytes: Uint8Array,
  rate: number | undefined,
  generation: number,
  remainingMs: () => number,
): Promise<boolean> {
  const ctx = getAudioContext()
  if (!ctx) return false

  if (ctx.state === 'suspended') {
    await withTimeout(ctx.resume(), Math.min(remainingMs(), AUDIO_CONTEXT_RESUME_CAP_MS))
  }
  if (ctx.state !== 'running') return false
  if (generation !== playbackGeneration) return true

  // Copy into a fresh ArrayBuffer because `decodeAudioData` detaches its input.
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const audioBuffer = await withTimeout(ctx.decodeAudioData(copy.buffer), remainingMs())
  if (generation !== playbackGeneration) return true

  const source = ctx.createBufferSource()
  source.buffer = audioBuffer
  if (rate !== undefined && Number.isFinite(rate) && rate > 0) {
    source.playbackRate.value = Math.min(2, Math.max(0.5, rate))
  }

  const gain = ctx.createGain()
  gain.gain.value = 1.0
  source.connect(gain)
  gain.connect(ctx.destination)

  const stop = () => {
    source.onended = null
    try {
      source.stop()
    } catch {
      // Already stopped.
    }
    try {
      source.disconnect()
      gain.disconnect()
    } catch {
      // Already disconnected.
    }
  }

  activeAudioStop = stop
  source.onended = () => {
    notifyPlayback(generation, false)
    if (activeAudioStop === stop) activeAudioStop = null
    try {
      source.disconnect()
      gain.disconnect()
    } catch {
      // Ignore disconnect errors.
    }
  }
  source.start(0)
  notifyPlayback(generation, true)
  return true
}

async function playWithHtmlAudio(
  src: string,
  revokeOnCleanup: boolean,
  rate: number | undefined,
  generation: number,
  remainingMs: () => number,
): Promise<boolean> {
  if (!canUseHtmlAudio()) return false

  const audio = new Audio(src)
  audio.volume = 1.0
  if (rate !== undefined && Number.isFinite(rate) && rate > 0) {
    audio.playbackRate = Math.min(2, Math.max(0.5, rate))
  }

  let cleaned = false
  let playing = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    audio.onended = null
    audio.onerror = null
    try {
      audio.pause()
      audio.currentTime = 0
    } catch {
      // Ignore media element reset errors.
    }
    if (revokeOnCleanup && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(src)
    }
  }

  if (generation !== playbackGeneration) {
    cleanup()
    return true
  }

  activeAudioStop = cleanup
  audio.onended = () => {
    notifyPlayback(generation, false)
    if (activeAudioStop === cleanup) activeAudioStop = null
    cleanup()
  }
  audio.onerror = () => {
    if (playing) notifyPlayback(generation, false)
    if (activeAudioStop === cleanup) activeAudioStop = null
    cleanup()
  }

  try {
    await withTimeout(Promise.resolve(audio.play()), remainingMs())
    if (generation !== playbackGeneration) {
      cleanup()
      return true
    }
    playing = !cleaned
    if (playing) notifyPlayback(generation, true)
    return true
  } catch {
    if (activeAudioStop === cleanup) activeAudioStop = null
    cleanup()
    return false
  }
}

async function playAudioBytes(
  entry: DecodedCacheEntry,
  rate: number | undefined,
  generation: number,
  remainingMs: () => number,
): Promise<boolean> {
  try {
    if (await playWithWebAudio(entry.bytes, rate, generation, remainingMs)) return true
  } catch {
    // Fall through to HTMLAudioElement with same-origin blob URL.
  }

  if (generation !== playbackGeneration) return true
  if (
    canUseHtmlAudio() &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const blobBytes = new Uint8Array(entry.bytes.byteLength)
    blobBytes.set(entry.bytes)
    const blobUrl = URL.createObjectURL(new Blob([blobBytes], { type: entry.mimeType }))
    return playWithHtmlAudio(blobUrl, true, rate, generation, remainingMs)
  }

  return false
}

function speakWithSynthesis(text: string, rate: number): void {
  if (!canUseSynthesis()) {
    notifyPlayback(playbackGeneration, false)
    return
  }
  speechSynthesis.cancel()

  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'en-US'
  utterance.rate = rate
  utterance.volume = 1
  const voice = pickEnglishVoice()
  if (voice) utterance.voice = voice
  const generation = playbackGeneration
  utterance.onstart = () => notifyPlayback(generation, true)
  utterance.onend = utterance.onerror = () => notifyPlayback(generation, false)
  speechSynthesis.speak(utterance)
}

async function playDictionaryAudioOrFallback(
  dictText: string,
  originalText: string,
  rate: number | undefined,
  generation: number,
): Promise<void> {
  const deadline = Date.now() + DICTIONARY_AUDIO_TIMEOUT_MS
  const remainingMs = () => deadline - Date.now()

  try {
    if (canSendExtensionMessage()) {
      const entry = await fetchDictionaryAudioBytes(dictText, remainingMs)
      if (generation !== playbackGeneration) return
      if (entry && (await playAudioBytes(entry, rate, generation, remainingMs))) {
        return
      }
    } else if (canUseHtmlAudio()) {
      const played = await playWithHtmlAudio(
        buildDictionaryAudioUrl(dictText),
        false,
        rate,
        generation,
        remainingMs,
      )
      if (generation !== playbackGeneration) return
      if (played) return
    }
  } catch {
    // Any fetch/decode/timeout error degrades cleanly to browser speech synthesis.
  }

  if (generation !== playbackGeneration) return
  stopActiveOutputs()
  speakWithSynthesis(originalText, rate ?? DEFAULT_SYNTHESIS_RATE)
}

export function speak(text: string, rate?: number, onPlayback?: (playing: boolean) => void): void {
  const trimmed = text.trim()
  if (!trimmed || !canSpeak()) return

  stopSpeaking()
  const generation = playbackGeneration

  playbackListener = onPlayback
  const dictText = normalizeDictionaryAudioText(trimmed)
  if (!dictText) {
    speakWithSynthesis(trimmed, rate ?? DEFAULT_SYNTHESIS_RATE)
    return
  }

  void playDictionaryAudioOrFallback(dictText, trimmed, rate, generation)
}

/** Voices load asynchronously in Chrome; re-resolve once they arrive. */
export function warmUpVoices(): void {
  if (!canUseSynthesis()) return
  const voices = speechSynthesis.getVoices()
  if (voices.length > 0) {
    cachedVoice = pickEnglishVoice(voices)
    return
  }
  speechSynthesis.addEventListener(
    'voiceschanged',
    () => {
      cachedVoice = undefined
      pickEnglishVoice()
    },
    { once: true },
  )
}

export function resetSpeechStateForTests(): void {
  stopSpeaking()
  cachedVoice = undefined
  clientAudioCache.clear()
  if (sharedAudioContext) {
    try {
      void sharedAudioContext.close()
    } catch {
      // Ignore close errors on mocked AudioContext.
    }
    sharedAudioContext = null
  }
}
