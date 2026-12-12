import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSpeechAudioCacheForTests, handleSpeechAudio } from './speech.ts'

function makeAudioBytes(size = 256): ArrayBuffer {
  const bytes = new Uint8Array(size)
  for (let i = 0; i < size; i += 1) bytes[i] = i % 256
  return bytes.buffer
}

describe('handleSpeechAudio background handler', () => {
  const sender = {} as chrome.runtime.MessageSender
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    clearSpeechAudioCacheForTests()
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    clearSpeechAudioCacheForTests()
    vi.unstubAllGlobals()
  })

  it('fetches Youdao US English MP3 with credentials omitted and caches repeated requests', async () => {
    const payload = makeAudioBytes(256)
    fetchMock.mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'audio/mpeg' }),
      arrayBuffer: async () => payload,
    })

    const first = await handleSpeechAudio({ text: '  Ephemeral. ' }, sender)
    expect(first.base64).toBeTruthy()
    if (first.base64) {
      expect(first.mimeType).toBe('audio/mpeg')
      expect(atob(first.base64).length).toBe(256)
    }
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://dict.youdao.com/dictvoice?audio=Ephemeral&type=2',
      expect.objectContaining({ method: 'GET', credentials: 'omit' }),
    )

    const second = await handleSpeechAudio({ text: 'ephemeral' }, sender)
    expect(second).toEqual(first)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns null without fetching for long sentences or non-English inputs', async () => {
    expect(
      await handleSpeechAudio({ text: 'This sentence is definitely longer than four words.' }, sender),
    ).toEqual({ base64: null })
    expect(await handleSpeechAudio({ text: '中文词语' }, sender)).toEqual({ base64: null })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns null cleanly on non-200 status, non-audio responses, or network failures', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      headers: new Headers({ 'content-type': 'application/json' }),
      arrayBuffer: async () => makeAudioBytes(120),
    })
    expect(await handleSpeechAudio({ text: 'xzqwpjklm' }, sender)).toEqual({ base64: null })

    fetchMock.mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'text/html' }),
      arrayBuffer: async () => makeAudioBytes(256),
    })
    expect(await handleSpeechAudio({ text: 'hello' }, sender)).toEqual({ base64: null })

    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await handleSpeechAudio({ text: 'world' }, sender)).toEqual({ base64: null })
  })
})
