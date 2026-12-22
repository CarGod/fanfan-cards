import { useEffect, useMemo, useState, useRef } from 'react'
import { aiErrorMessage, type AIErrorCode, type WordExplanation } from '@/types/ai.ts'
import { cefrHint, partOfSpeechLabel, type VocabularyEntry } from '@/types/vocabulary.ts'
import { speak } from '@/services/speech.ts'
import { BookmarkIcon, CloseIcon, SpeakerIcon } from '@/components/icons.tsx'
import { useI18n } from '@/i18n/react.ts'
import { SenseList } from '@/components/index.tsx'
import { highlightInSentence } from '@/app/Excerpt.tsx'
import { safeHostname, truncate } from '@/shared/utils.ts'

export interface ExplainMeta {
  providerId: string
  model: string
  offline: boolean
  /** 是不是模型给的语境解释；翻译接口和离线词典都是 false。 */
  contextual: boolean
  cached: boolean
  downgradeReason?: string | undefined
}

interface Props {
  sourceUrl?: string
  selection: string
  sentence: string
  explanation: WordExplanation
  meta: ExplainMeta
  savedEntry: VocabularyEntry | null
  saving: boolean
  /** Example / sentence translation / synonyms are still being fetched. */
  enriching: boolean
  showEnglishDefinition: boolean
  autoSpeak: boolean
  onSave: () => void
  onRemove: () => void
  onClose: () => void
}

/** The same top edge stays in place across loading, success and saved states. */
export function CardRoof() {
  return (
    <>
      <span className="ff-snow-cap" aria-hidden="true" />
      <span className="ff-holly-corner" aria-hidden="true" />
    </>
  )
}

export function WordCard({
  sourceUrl,
  selection,
  sentence,
  explanation,
  meta,
  savedEntry,
  saving,
  enriching,
  showEnglishDefinition,
  autoSpeak,
  onSave,
  onRemove,
  onClose,
}: Props) {
  const { t } = useI18n()
  const highlighted = useMemo(() => highlightInSentence(sentence, selection), [sentence, selection])

  /*
   * A sentence gets a shorter card.
   *
   * Examples, synonyms and a lemma answer "how else is this used", which is a
   * question about a word or a phrase. For a whole sentence they are filler —
   * and the header's 原形 line was printing the entire sentence back at you.
   */
  const isSentence = explanation.kind === 'sentence'

  return (
    <div className="card" role="dialog" aria-label={t('card.aria.dialog', { word: explanation.word })}>
      <CardRoof />
      <header className="card-head">
        <div className="headline">
          <div className="word-row">
            <span className="word">{explanation.word}</span>
            {explanation.cefr && !isSentence ? (
              <span
                className="cefr"
                data-band={explanation.cefr[0]}
                title={`CEFR ${explanation.cefr} · ${cefrHint(explanation.cefr)}`}
              >
                {explanation.cefr}
              </span>
            ) : null}
          </div>
          <div className="meta-row">
            <SpeakButton
              text={explanation.lemma || explanation.word}
              title={t('card.action.speak_word')}
              phonetic={isSentence ? '' : explanation.phonetic}
              autoSpeak={autoSpeak}
            />
            {/* 词性走界面语言：头上写 verb、正文写「动词」，是同一个字段的两种说法。 */}
            {explanation.partOfSpeech ? (
              <span className="pos">{partOfSpeechLabel(explanation.partOfSpeech)}</span>
            ) : null}
            {!isSentence &&
            explanation.lemma &&
            explanation.lemma !== explanation.word.toLowerCase() ? (
              <span className="pos">{t('card.meta.lemma', { lemma: explanation.lemma })}</span>
            ) : null}
            {/*
              「离线」跟着词性走，不再待在卡片底部。
              模型名字对读在半句话中间的人是噪音，但「这条解释来自离线词典」不是——
              它决定了这句话能信到什么程度，所以要和词性、音标待在一起。
            */}
            {meta.offline ? (
              <span className="provider-tag">{t('card.tag.offline')}</span>
            ) : !meta.contextual ? (
              <span className="provider-tag">{t('card.tag.free')}</span>
            ) : null}
          </div>
        </div>
        <button
          className="icon-btn"
          data-level={savedEntry?.review?.level}
          data-saved={!!savedEntry}
          disabled={saving}
          title={savedEntry ? t('card.action.unsave_title') : t('card.action.save_title')}
          aria-label={savedEntry ? t('card.action.unsave_title') : t('card.action.save_title')}
          aria-pressed={!!savedEntry}
          onClick={savedEntry ? onRemove : onSave}
        >
          <BookmarkIcon size={16} filled={!!savedEntry} />
        </button>
        <button
          className="icon-btn"
          title={t('card.action.close_title')}
          aria-label={t('card.action.close')}
          onClick={onClose}
        >
          <CloseIcon size={16} />
        </button>
      </header>

      <div className="card-body">
        {explanation.contextMeaning && <ContextNote text={explanation.contextMeaning} />}
        {meta.downgradeReason ? <div className="notice">{meta.downgradeReason}</div> : null}

        {/*
          有 senses 就显示，哪怕 meaning 是空的。
          原来这里只看 meaning——生产里它是从 senses 推导出来的所以碰巧非空，
          但那是个脆耦合：任何一条「有结构化释义、没有那行汇总文本」的数据
          都会让整节凭空消失，而消失的东西没人会去找。
        */}
        {explanation.meaning || explanation.senses?.length ? (
          <section className="section">
            <SenseList senses={explanation.senses ?? []} meaning={explanation.meaning} />
          </section>
        ) : null}

        {showEnglishDefinition && explanation.englishDefinition ? (
          <section className="section">
            <div className="muted">{explanation.englishDefinition}</div>
          </section>
        ) : null}

        {sentence ? (
          <section className="section excerpt" aria-label={t('card.section.source')}>
            <SpeakButton text={sentence} title={t('card.action.speak_sentence')} />
            <div className="source-quote">{highlighted}</div>
            {explanation.sentenceTranslation ? (
              <div className="sentence-translation">{explanation.sentenceTranslation}</div>
            ) : null}
            {sourceUrl && <div className="muted source-from">{safeHostname(sourceUrl)}</div>}
          </section>
        ) : null}

        {enriching && !isSentence && explanation.examples.length === 0 ? (
          <section className="section">
            <div className="thinking">
              <span className="dot" />
              {t('card.state.enriching')}
            </div>
            <div className="skeleton-line" style={{ width: '88%' }} />
            <div className="skeleton-line" style={{ width: '64%' }} />
          </section>
        ) : null}

        {!isSentence && explanation.examples.length > 0 ? (
          <section className="section">
            <ol className="example-list">
              {explanation.examples.map((item) => (
                <li key={item.sentence}>
                  <div className="example-row">
                    <span className="example">{item.sentence}</span>
                    <SpeakButton text={item.sentence} title={t('card.action.speak_example')} />
                  </div>
                  {item.translation ? <div className="example-zh">{item.translation}</div> : null}
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {!isSentence && explanation.synonyms.length > 0 ? (
          <section className="section">
            <ul className="syn-list">
              {explanation.synonyms.map((synonym) => (
                <li key={synonym.word}>
                  <span className="syn-word">{synonym.word}</span>
                  {synonym.meaning ? <span className="syn-meaning">{synonym.meaning}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

    </div>
  )
}

/**
 * A sentence is worth hearing, not just reading — intonation and liaison are
 * most of what makes spoken English hard, and neither survives a word list.
 */
export function SpeakButton({ text, title, phonetic, autoSpeak }: {
  text: string
  title: string
  phonetic?: string | undefined
  autoSpeak?: boolean
}) {
  const [playing, setPlaying] = useState(false)
  const spoken = useRef('')
  useEffect(() => {
    if (autoSpeak && text && text !== spoken.current) {
      spoken.current = text
      speak(text, undefined, setPlaying)
    }
  }, [autoSpeak, text])
  return (
    <button className={phonetic === undefined ? 'label-speak' : 'audio-pill'}
      title={title} aria-label={title} data-playing={playing}
      onClick={() => speak(text, undefined, setPlaying)}>
      <SpeakerIcon size={14} />
      {phonetic}
    </button>
  )
}

export function ContextNote({ text, saved }: { text: string; saved?: boolean }) {
  const { t } = useI18n()
  return (
    <section className="section ff-context-note">
      <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="currentColor">
        <path d="M6 0Q7 5 12 6Q7 7 6 12Q5 7 0 6Q5 5 6 0Z" />
      </svg>
      {saved && <strong>{t('study.past')} · </strong>}{text}
    </section>
  )
}

export function CardSkeleton({ word, onClose }: { word: string; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <div className="card" role="status" aria-live="polite">
      <CardRoof />
      <header className="card-head">
        <div className="headline">
          <div className="word">{word}</div>
          <div className="meta-row">
            <span className="muted">{t('card.state.analyzing')}</span>
          </div>
        </div>
        <button
          className="icon-btn"
          title={t('card.action.close_title')}
          aria-label={t('card.action.close')}
          onClick={onClose}
        >
          <CloseIcon size={16} />
        </button>
      </header>
      <div className="card-body">
        <div className="thinking">
          <span className="dot" />
          {t('card.state.reading_context')}
        </div>
        <div className="skeleton-line" style={{ width: '55%' }} />
        <div className="skeleton-line" style={{ width: '92%' }} />
        <div className="skeleton-line" style={{ width: '78%' }} />
        <div className="skeleton-line" style={{ width: '86%' }} />
      </div>
    </div>
  )
}

export function CardError({
  word,
  code,
  message,
  onRetry,
  onOffline,
  onOpenSettings,
  onClose,
}: {
  word: string
  code: AIErrorCode
  message: string
  onRetry: () => void
  onOffline: () => void
  onOpenSettings: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="card" role="alert">
      <CardRoof />
      <header className="card-head">
        <div className="headline">
          <div className="word">{word}</div>
          <div className="meta-row">
            <span className="muted">{t('card.state.failed')}</span>
          </div>
        </div>
        <button
          className="icon-btn"
          title={t('card.action.close_title')}
          aria-label={t('card.action.close')}
          onClick={onClose}
        >
          <CloseIcon size={16} />
        </button>
      </header>
      <div className="card-body">
        <div className="error-box">
          <div>{aiErrorMessage(code)}</div>
          {message ? <div className="muted">{truncate(message, 220)}</div> : null}
        </div>
      </div>
      <footer className="card-foot">
        {code === 'stale_context' ? (
          <button className="btn btn-primary" onClick={() => location.reload()}>
            {t('card.action.reload')}
          </button>
        ) : (
          <>
            <button className="btn btn-primary" onClick={onRetry}>
              {t('card.action.retry')}
            </button>
            <button className="btn btn-ghost" onClick={onOffline}>
              {t('card.action.use_free')}
            </button>
          </>
        )}
        {code === 'auth' || code === 'no_api_key' || code === 'billing' ? (
          <button className="btn btn-ghost" onClick={onOpenSettings}>
            {t('card.action.settings')}
          </button>
        ) : null}
      </footer>
    </div>
  )
}
