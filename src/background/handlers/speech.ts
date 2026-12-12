import type { Handler } from '@/services/messaging.ts'
import { buildDictionaryAudioUrl, normalizeDictionaryAudioText } from '@/shared/speechEligibility.ts'

const FETCH_TIMEOUT_MS = 2_300
const MIN_AUDIO_BYTES = 128
const MAX_AUDIO_BYTES = 512 * 1024
const CACHE_LIMIT = 50

interface CachedAudio {
  base64: string
  mimeType: string
}

const audioCache = new Map<string, CachedAudio>()

function readCache(key: string): CachedAudio | null {
  const hit = audioCache.get(key)
  if (!hit) return null
  // Refresh LRU order.
  audioCache.delete(key)
  audioCache.set(key, hit)
  return hit
}

function writeCache(key: string, value: CachedAudio): void {
  if (audioCache.has(key)) audioCache.delete(key)
  audioCache.set(key, value)
  while (audioCache.size > CACHE_LIMIT) {
    const oldest = audioCache.keys().next().value
    if (oldest === undefined) break
    audioCache.delete(oldest)
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x4000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

/**
 * Fetches standard US English pronunciation MP3 from Youdao in the background worker.
 *
 * Doing the fetch here avoids two Chrome MV3 blockers:
 * - Extension pages declare `COEP: require-corp` (for local ONNX ASR), which blocks
 *   cross-origin `<audio>` elements whose server omits `Cross-Origin-Resource-Policy`.
 * - Content scripts inherit the host page's `Content-Security-Policy` (`media-src`),
 *   which blocks third-party audio URLs on strict sites like GitHub or X.
 *
 * Failures return `{ base64: null }` instead of throwing so offline use or unrecorded
 * words never pollute `chrome://extensions` with red errors and fall back cleanly.
 */
export const handleSpeechAudio: Handler<'speech/audio'> = async ({ text }) => {
  const normalized = normalizeDictionaryAudioText(text)
  if (!normalized) return { base64: null }

  const cacheKey = normalized.toLowerCase()
  const cached = readCache(cacheKey)
  if (cached) return cached

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const response = await fetch(buildDictionaryAudioUrl(normalized), {
      method: 'GET',
      credentials: 'omit',
      signal: controller.signal,
    })
    if (!response.ok) return { base64: null }

    const mimeType = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    if (!mimeType.startsWith('audio/')) return { base64: null }

    const buffer = await response.arrayBuffer()
    if (buffer.byteLength < MIN_AUDIO_BYTES || buffer.byteLength > MAX_AUDIO_BYTES) {
      return { base64: null }
    }

    const entry: CachedAudio = {
      base64: bytesToBase64(new Uint8Array(buffer)),
      mimeType,
    }
    writeCache(cacheKey, entry)
    return entry
  } catch {
    return { base64: null }
  } finally {
    clearTimeout(timer)
  }
}

export function clearSpeechAudioCacheForTests(): void {
  audioCache.clear()
}
