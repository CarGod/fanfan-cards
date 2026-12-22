import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildDictionaryAudioUrl,
  isDictionaryAudioEligible,
  normalizeDictionaryAudioText,
  pickEnglishVoice,
  resetSpeechStateForTests,
  speak,
  stopSpeaking,
  warmUpVoices,
} from './speech.ts'

function makeVoice(
  name: string,
  lang = 'en-US',
  options: { localService?: boolean; default?: boolean } = {},
): SpeechSynthesisVoice {
  return {
    name,
    lang,
    localService: options.localService ?? true,
    default: options.default ?? false,
    voiceURI: name,
  } as SpeechSynthesisVoice
}

class FakeUtterance {
  text: string
  lang = ''
  rate = 1
  volume = 1
  voice: SpeechSynthesisVoice | null = null
  constructor(text: string) {
    this.text = text
  }
}

async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve()
  }
}

describe('dictionary audio eligibility', () => {
  it('accepts English words, contractions, hyphenated words, and short phrases up to 4 words', () => {
    expect(isDictionaryAudioEligible('ephemeral')).toBe(true)
    expect(isDictionaryAudioEligible('well-known')).toBe(true)
    expect(isDictionaryAudioEligible("don't")).toBe(true)
    expect(normalizeDictionaryAudioText('don’t')).toBe("don't")
    expect(normalizeDictionaryAudioText('  "ephemeral."  ')).toBe('ephemeral')
    expect(normalizeDictionaryAudioText('U.S.')).toBe('U.S.')
    expect(isDictionaryAudioEligible('in the long run')).toBe(true)
    expect(buildDictionaryAudioUrl('take off')).toBe(
      'https://dict.youdao.com/dictvoice?audio=take%20off&type=2',
    )
  })

  it('rejects long sentences, non-English text, and empty strings', () => {
    expect(isDictionaryAudioEligible('')).toBe(false)
    expect(isDictionaryAudioEligible('   ')).toBe(false)
    expect(isDictionaryAudioEligible('12345')).toBe(false)
    expect(isDictionaryAudioEligible('你好世界')).toBe(false)
    expect(isDictionaryAudioEligible('Database migration can be dangerous if you skip the dry run.')).toBe(false)
    expect(isDictionaryAudioEligible('one two three four five')).toBe(false)
  })
})

describe('pickEnglishVoice', () => {
  it('prefers Google US English even when localService is false and macOS Albert comes first', () => {
    const voices = [
      makeVoice('Albert', 'en-US', { localService: true }),
      makeVoice('Bad News', 'en-US', { localService: true }),
      makeVoice('Fred', 'en-US', { localService: true }),
      makeVoice('Samantha', 'en-US', { localService: true }),
      makeVoice('Google US English', 'en-US', { localService: false }),
      makeVoice('Zarvox', 'en-US', { localService: true }),
    ]
    expect(pickEnglishVoice(voices)?.name).toBe('Google US English')
  })

  it('prefers Natural / Enhanced / Siri en-US voices over plain local voices when Google US English is absent', () => {
    const voices = [
      makeVoice('Albert', 'en-US', { localService: true }),
      makeVoice('Samantha', 'en-US', { localService: true }),
      makeVoice('Samantha (Enhanced)', 'en-US', { localService: true }),
      makeVoice('Microsoft David - English (United States)', 'en-US', { localService: true }),
    ]
    expect(pickEnglishVoice(voices)?.name).toBe('Samantha (Enhanced)')

    const windowsVoices = [
      makeVoice('Microsoft David - English (United States)', 'en-US', { localService: true }),
      makeVoice('Microsoft Aria Online (Natural) - English (United States)', 'en-US', { localService: false }),
    ]
    expect(pickEnglishVoice(windowsVoices)?.name).toBe(
      'Microsoft Aria Online (Natural) - English (United States)',
    )
  })

  it('picks high-quality whitelist voices like Samantha, Daniel, Karen, Moira, Alex while skipping novelty voices', () => {
    const macOffline = [
      makeVoice('Albert', 'en-US'),
      makeVoice('Bahh', 'en-US'),
      makeVoice('Bells', 'en-US'),
      makeVoice('Boing', 'en-US'),
      makeVoice('Bubbles', 'en-US'),
      makeVoice('Cellos', 'en-US'),
      makeVoice('Good News', 'en-US'),
      makeVoice('Jester', 'en-US'),
      makeVoice('Organ', 'en-US'),
      makeVoice('Ralph', 'en-US'),
      makeVoice('Superstar', 'en-US'),
      makeVoice('Trinoids', 'en-US'),
      makeVoice('Whisper', 'en-US'),
      makeVoice('Wobble', 'en-US'),
      makeVoice('Zarvox', 'en-US'),
      makeVoice('Daniel', 'en-GB'),
      makeVoice('Samantha', 'en-US'),
    ]
    expect(pickEnglishVoice(macOffline)?.name).toBe('Samantha')

    const nonUsOnly = [
      makeVoice('Albert', 'en-US'),
      makeVoice('Whisper', 'en-US'),
      makeVoice('Moira', 'en-IE'),
      makeVoice('Karen', 'en-AU'),
      makeVoice('Daniel', 'en-GB'),
    ]
    expect(pickEnglishVoice(nonUsOnly)?.name).toBe('Daniel')
  })

  it('never picks blocked novelty voices even if no other English voice exists', () => {
    const noveltyOnly = [
      makeVoice('Albert', 'en-US'),
      makeVoice('Fred', 'en-US'),
      makeVoice('Whisper', 'en-US'),
      makeVoice('Zarvox', 'en-US'),
      makeVoice('Tingting', 'zh-CN'),
    ]
    expect(pickEnglishVoice(noveltyOnly)).toBeNull()
  })
})

describe('speak playback and fallback orchestration', () => {
  let spokenUtterances: FakeUtterance[]
  let cancelSpy: ReturnType<typeof vi.fn>
  let getVoicesMock: ReturnType<typeof vi.fn>
  let voicesChangedListeners: Array<() => void>
  let sendMessageMock: ReturnType<typeof vi.fn>
  let startedSources: Array<{ onended: (() => void) | null; stop: ReturnType<typeof vi.fn>; playbackRate: { value: number } }>

  beforeEach(() => {
    vi.useFakeTimers()
    spokenUtterances = []
    cancelSpy = vi.fn()
    voicesChangedListeners = []
    startedSources = []
    getVoicesMock = vi.fn(() => [
      makeVoice('Albert', 'en-US', { localService: true }),
      makeVoice('Google US English', 'en-US', { localService: false }),
      makeVoice('Samantha', 'en-US', { localService: true }),
    ])

    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    vi.stubGlobal('speechSynthesis', {
      getVoices: getVoicesMock,
      speak: vi.fn((utterance: FakeUtterance) => {
        spokenUtterances.push(utterance)
      }),
      cancel: cancelSpy,
      addEventListener: vi.fn((event: string, listener: () => void) => {
        if (event === 'voiceschanged') voicesChangedListeners.push(listener)
      }),
    })

    sendMessageMock = vi.fn(async () => ({
      ok: true,
      data: { base64: btoa('fake-mp3-audio-payload'), mimeType: 'audio/mpeg' },
    }))
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test-ext',
        sendMessage: sendMessageMock,
      },
    })

    class FakeAudioContext {
      state: AudioContextState = 'running'
      destination = {}
      resume = vi.fn(async () => {
        this.state = 'running'
      })
      close = vi.fn(async () => {
        this.state = 'closed'
      })
      decodeAudioData = vi.fn(async () => ({ duration: 1.1 }) as AudioBuffer)
      createGain = vi.fn(() => ({
        gain: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      }))
      createBufferSource = vi.fn(() => {
        const node = {
          buffer: null as AudioBuffer | null,
          playbackRate: { value: 1 },
          onended: null as (() => void) | null,
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        }
        startedSources.push(node)
        return node
      })
    }

    vi.stubGlobal('AudioContext', FakeAudioContext)
    resetSpeechStateForTests()
  })

  afterEach(() => {
    resetSpeechStateForTests()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('plays dictionary audio via background worker and Web Audio API for words without invoking synthesis', async () => {
    speak('ephemeral')
    await flushMicrotasks()

    expect(sendMessageMock).toHaveBeenCalledTimes(1)
    expect(sendMessageMock).toHaveBeenCalledWith({ type: 'speech/audio', payload: { text: 'ephemeral' } })
    expect(startedSources).toHaveLength(1)
    expect(startedSources[0]!.playbackRate.value).toBe(1)
    expect(spokenUtterances).toHaveLength(0)

    // Repeated lookup of the same word hits the client cache instead of re-fetching.
    speak('Ephemeral')
    await flushMicrotasks()
    expect(sendMessageMock).toHaveBeenCalledTimes(1)
    expect(startedSources).toHaveLength(2)
    expect(startedSources[0]!.stop).toHaveBeenCalledTimes(1)
  })

  it('resets the previous card’s waves and ignores a late playback event', async () => {
    const previous = vi.fn()
    const current = vi.fn()
    speak('pine', undefined, previous)
    await flushMicrotasks()
    const lateEnd = startedSources[0]!.onended!
    expect(previous).toHaveBeenLastCalledWith(true)
    speak('candle', undefined, current)
    await flushMicrotasks()
    expect(previous).toHaveBeenLastCalledWith(false)
    expect(current).toHaveBeenLastCalledWith(true)
    lateEnd()
    expect(current).toHaveBeenLastCalledWith(true)
    startedSources[1]!.onended!()
    expect(current).toHaveBeenLastCalledWith(false)
  })

  it('skips dictionary audio for long sentences and uses high-quality synthesis directly', () => {
    const sentence = 'Database migration can be dangerous if you skip the dry run.'
    speak(sentence)

    expect(sendMessageMock).not.toHaveBeenCalled()
    expect(spokenUtterances).toHaveLength(1)
    expect(spokenUtterances[0]!.text).toBe(sentence)
    expect(spokenUtterances[0]!.voice?.name).toBe('Google US English')
    expect(spokenUtterances[0]!.volume).toBe(1)
  })

  it('falls back to speechSynthesis when dictionary audio returns null', async () => {
    sendMessageMock.mockResolvedValueOnce({ ok: true, data: { base64: null } })

    speak('serendipity')
    await flushMicrotasks()

    expect(startedSources).toHaveLength(0)
    expect(spokenUtterances).toHaveLength(1)
    expect(spokenUtterances[0]!.text).toBe('serendipity')
    expect(spokenUtterances[0]!.voice?.name).toBe('Google US English')
  })

  it('falls back to speechSynthesis after 2.5s timeout and ignores late audio responses', async () => {
    let resolvePending: ((value: unknown) => void) | undefined
    sendMessageMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve
        }),
    )

    speak('resilient')
    await flushMicrotasks()
    expect(spokenUtterances).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(2_500)
    await flushMicrotasks()

    expect(spokenUtterances).toHaveLength(1)
    expect(spokenUtterances[0]!.text).toBe('resilient')
    expect(spokenUtterances[0]!.voice?.name).toBe('Google US English')

    // Late response after timeout must not start overlapping audio.
    resolvePending?.({ ok: true, data: { base64: btoa('late-audio'), mimeType: 'audio/mpeg' } })
    await flushMicrotasks()
    expect(startedSources).toHaveLength(0)
  })

  it('prevents overlapping audio when a second speak() supersedes an in-flight request', async () => {
    let resolveFirst: ((value: unknown) => void) | undefined
    let resolveSecond: ((value: unknown) => void) | undefined

    sendMessageMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          }),
      )

    speak('first')
    speak('second')

    // Even if the first response arrives first or fails, it must be completely ignored.
    resolveFirst?.({ ok: true, data: { base64: null } })
    await flushMicrotasks()
    expect(spokenUtterances).toHaveLength(0)
    expect(startedSources).toHaveLength(0)

    resolveSecond?.({ ok: true, data: { base64: btoa('second-audio'), mimeType: 'audio/mpeg' } })
    await flushMicrotasks()
    expect(startedSources).toHaveLength(1)
    expect(spokenUtterances).toHaveLength(0)

    stopSpeaking()
    expect(startedSources[0]!.stop).toHaveBeenCalledTimes(1)
  })

  it('falls back to HTMLAudioElement blob playback when AudioContext is unavailable', async () => {
    vi.stubGlobal('AudioContext', undefined)
    const playSpy = vi.fn(async () => undefined)
    const pauseSpy = vi.fn()
    const createdSrcs: string[] = []
    class FakeAudio {
      src: string
      volume = 0
      playbackRate = 1
      currentTime = 0
      onended: (() => void) | null = null
      onerror: (() => void) | null = null
      play = playSpy
      pause = pauseSpy
      constructor(src: string) {
        this.src = src
        createdSrcs.push(src)
      }
    }
    vi.stubGlobal('Audio', FakeAudio)
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:chrome-extension://test/1')
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)

    speak('lucid')
    await flushMicrotasks()

    expect(playSpy).toHaveBeenCalledTimes(1)
    expect(createdSrcs).toEqual(['blob:chrome-extension://test/1'])
    expect(spokenUtterances).toHaveLength(0)

    stopSpeaking()
    expect(pauseSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:chrome-extension://test/1')
    createObjectUrlSpy.mockRestore()
    revokeObjectUrlSpy.mockRestore()
  })

  it('re-resolves voices once voiceschanged fires instead of caching null prematurely', () => {
    getVoicesMock.mockReturnValue([])
    warmUpVoices()
    expect(pickEnglishVoice()).toBeNull()

    getVoicesMock.mockReturnValue([
      makeVoice('Albert', 'en-US'),
      makeVoice('Samantha', 'en-US'),
    ])
    voicesChangedListeners.forEach((fn) => fn())
    expect(pickEnglishVoice()?.name).toBe('Samantha')
  })
})
