import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Empty, LevelChip } from '@/components/index.tsx'
import { ArrowLeftIcon, ArrowRightIcon, SpeakerIcon } from '@/components/icons.tsx'
import { computeStreak } from '@/storage/repositories/activityRepo.ts'
import { useActivity, useEntries, useSettings } from '@/components/hooks.ts'
import { speak } from '@/services/speech.ts'
import { submitReview, undoReview, type ReviewRecord } from '@/services/reviewService.ts'
import { type ReviewGrade, type VocabularyEntry } from '@/types/vocabulary.ts'
import { StudyIcon } from '@/app/StudyIcon.tsx'
import { highlightInSentence } from '@/app/Excerpt.tsx'
import { DAY_MS, safeHostname } from '@/shared/utils.ts'
import { useI18n } from '@/i18n/react.ts'
import type { MessageKey } from '@/i18n/index.ts'
import { buildReviewQueue, countDue, gradeCard } from './scheduler.ts'

/**
 * 存的是文案键，不是文案本身。
 *
 * 这个数组在模块加载时就求值了，真去调 `t()` 会把语言冻在那一刻——用户之后改设置
 * 按钮上还是旧语言。键在使用处再翻。
 */
const GRADES: ReadonlyArray<{ grade: ReviewGrade; labelKey: MessageKey; color: string }> = [
  { grade: 'forgot', labelKey: 'flashcard.grade.forgot', color: 'var(--danger)' },
  { grade: 'hard', labelKey: 'flashcard.grade.hard', color: 'var(--warning)' },
  { grade: 'good', labelKey: 'flashcard.grade.good', color: 'var(--primary)' },
  { grade: 'easy', labelKey: 'flashcard.grade.easy', color: 'var(--success)' },
]

/**
 * Flashcard review.
 *
 * The queue is snapshotted when a session starts and is *not* recomputed as
 * cards are graded — a card graded "forgot" becomes due again in ten minutes,
 * and letting it re-enter the same session would make the session never end.
 * Keyboard first: space flips, 1-4 grade, because that is how people actually
 * grind cards.
 */
export function FlashcardPage({ onNavigate }: { onNavigate: (route: string) => void }) {
  const { t, language } = useI18n()
  const reducedMotion = useReducedMotion()
  const stage = useRef<HTMLDivElement>(null)
  const pending = useRef(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const { entries, loading } = useEntries()
  const { settings } = useSettings()
  const [session, setSession] = useState<VocabularyEntry[] | null>(null)
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  /**
   * Grades already submitted in this session, keyed by position.
   *
   * Keyed rather than stacked because a card can be skipped without being
   * graded, so position and grade order do not line up.
   */
  const [records, setRecords] = useState<Record<number, ReviewRecord>>({})
  const graded = Object.keys(records).length

  const dueCount = useMemo(() => countDue(entries), [entries])
  const current = session?.[index] ?? null
  const finished = session !== null && index >= session.length

  const start = useCallback(
    (allowAhead: boolean, limit = settings.dailyReviewGoal) => {
      const queue = buildReviewQueue(entries, {
        limit,
        allowAhead,
        mode: settings.reviewMode,
      })
      setSession(queue)
      setIndex(0)
      setFlipped(false)
      setRecords({})
      setFailed(false)
    },
    [entries, settings.dailyReviewGoal, settings.reviewMode],
  )

  const grade = useCallback(
    async (value: ReviewGrade) => {
      if (!current || pending.current) return
      pending.current = true
      setSaving(true)
      setFailed(false)
      try {
        // Hold navigation until the matching undo record is available.
        const outcome = await submitReview(current.id, value, Date.now(), settings.reviewIntensity)
        if (outcome) setRecords((prev) => ({ ...prev, [index]: outcome.record }))
        if (!reducedMotion && stage.current?.animate) {
          const exit = stage.current.animate([
            { transform: 'translateX(0)', opacity: 1 },
            { transform: 'translateX(-28px) rotate(-2deg)', opacity: 0 },
          ], { duration: 150, easing: 'ease-in', fill: 'forwards' })
          await exit.finished.catch(() => {})
        }
        setIndex((prev) => prev + 1)
        setFlipped(false)
      } catch {
        setFailed(true)
      } finally {
        pending.current = false
        setSaving(false)
      }
    },
    [current, index, settings.reviewIntensity, reducedMotion],
  )

  /** Skip forward without grading — the card stays due. */
  const goNext = useCallback(() => {
    if (!session || index >= session.length) return
    setFailed(false)
    setIndex((prev) => prev + 1)
    setFlipped(false)
  }, [session, index])

  /**
   * Step back, undoing the grade if that card was already graded.
   *
   * Without the undo this would silently double-count: the grade is already in
   * the review log and the day's total, so re-grading the same card would
   * inflate both.
   */
  const goPrevious = useCallback(() => {
    if (index === 0) return
    const target = index - 1
    const record = records[target]

    setFailed(false)
    setIndex(target)
    setFlipped(false)

    if (record) {
      setRecords((prev) => {
        const next = { ...prev }
        delete next[target]
        return next
      })
      void undoReview(record)
    }
  }, [index, records])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!session || pending.current || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.target instanceof HTMLElement && event.target.closest('button, a, input, textarea') &&
        (event.key === 'Enter' || event.key === ' ')) return

      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        goPrevious()
        return
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        goNext()
        return
      }
      if (!current) return

      if (event.key === ' ') {
        event.preventDefault()
        setFlipped((prev) => !prev)
        return
      }
      // Enter is "carry on": reveal, then accept. Holding it walks the deck.
      if (event.key === 'Enter') {
        event.preventDefault()
        if (flipped) void grade('good')
        else setFlipped(true)
        return
      }
      if (!flipped) return
      const shortcut = GRADES[Number(event.key) - 1]
      if (shortcut) void grade(shortcut.grade)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [session, current, flipped, grade, goNext, goPrevious])

  if (loading) return <p className="muted">{t('common.loading')}</p>

  if (entries.length === 0) {
    return (
      <div className="card">
        <Empty
          icon={<StudyIcon name="cards" size={44} />}
          title={t('flashcard.empty.title')}
          hint={t('flashcard.empty.hint')}
          action={
            <button className="btn btn-primary" onClick={() => onNavigate('#/vocabulary')}>
              {t('flashcard.empty.action')}
            </button>
          }
        />
      </div>
    )
  }

  if (session === null) {
    return (
      <div className="flash-wrap">
        <h1 className="page-title">{t('flashcard.title')}</h1>
        <p className="page-sub">
          {dueCount > 0
            ? t('flashcard.start.due_sub', { count: dueCount, limit: settings.dailyReviewGoal })
            : t('flashcard.start.clear_sub')}
        </p>
        <div className="card card-pad">
          <div className="row" style={{ gap: 10 }}>
            <button className="btn btn-primary btn-lg" onClick={() => start(false)} disabled={dueCount === 0}>
              {t('flashcard.start.begin', { count: Math.min(dueCount, settings.dailyReviewGoal) })}
            </button>
            <button className="btn btn-ghost btn-lg" onClick={() => start(true)}>
              {t('flashcard.start.ahead')}
            </button>
          </div>
          <div className="faint" style={{ marginTop: 12 }}>
            {t('flashcard.start.shortcuts')}
          </div>
        </div>
      </div>
    )
  }

  if (finished || session.length === 0) {
    if (settings.themeEdition === 'christmas' && graded > 0) {
      const extra = Math.min(10, entries.length)
      return (
        <div className="flash-wrap">
          <section className="card flash-complete-card">
            <span className="ff-snow-cap" aria-hidden="true" />
            <h1>{t('study.winter.title')}</h1>
            <div className="flash-tree" aria-hidden="true" />
            <strong>{t('study.winter.lit', { count: graded })}</strong>
            <Streak />
            <button className="btn btn-primary" onClick={() => start(true, extra)}>
              {t('study.winter.extra', { count: extra })}
            </button>
            <div className="row">
              <button className="btn btn-ghost btn-sm" onClick={() => setSession(null)}>
                {t('flashcard.done.back')}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('#/dashboard')}>
                {t('flashcard.done.dashboard')}
              </button>
            </div>
          </section>
        </div>
      )
    }

    return (
      <div className="flash-wrap">
        <div className="card">
          <Empty
            icon={<StudyIcon name="done" size={44} />}
            title={
              graded > 0 ? t('flashcard.done.title', { count: graded }) : t('flashcard.done.empty_title')
            }
            hint={graded > 0 ? t('flashcard.done.hint') : undefined}
            action={
              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-ghost" onClick={() => setSession(null)}>
                  {t('flashcard.done.back')}
                </button>
                <button className="btn btn-primary" onClick={() => onNavigate('#/dashboard')}>
                  {t('flashcard.done.dashboard')}
                </button>
              </div>
            }
          />
        </div>
      </div>
    )
  }

  const card = current as VocabularyEntry
  const flip = () => {
    if (!pending.current) setFlipped((prev) => !prev)
  }
  const progress = Math.round((index / session.length) * 100)

  return (
    <div className="flash-wrap" data-reduced={reducedMotion}>
      <div className="flash-progress">
        <span>
          {index + 1} / {session.length}
        </span>
        <div className="progress-track" style={{ flex: 1 }}>
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
        <LevelChip level={card.review.level} />
        <button
          className="btn btn-ghost btn-sm"
          onClick={goPrevious}
          disabled={saving || index === 0}
          title={t('flashcard.nav.previous_title')}
          aria-label={t('flashcard.nav.previous')}
        >
          <ArrowLeftIcon size={14} />
        </button>
        <button
          className="btn btn-ghost btn-sm"
          disabled={saving}
          onClick={goNext}
          title={t('flashcard.nav.next_title')}
          aria-label={t('flashcard.nav.next')}
        >
          <ArrowRightIcon size={14} />
        </button>
        <button className="btn btn-ghost btn-sm" disabled={saving} onClick={() => setSession(null)}>
          {t('flashcard.nav.end')}
        </button>
      </div>

      <div className="flash-stage" key={index} ref={stage}>
        <div className="flash-card-3d" data-flipped={flipped} onClick={flip}>
          <div className="flash-face-front" inert={flipped}>
            <span className="ff-snow-cap" aria-hidden="true" />
            <svg className="dogear" aria-hidden="true" viewBox="0 0 24 24">
              <defs>
                <linearGradient id="fold" x1="1" x2="0" y1="0" y2="1">
                  <stop stopColor="var(--ff-mark-fold)" />
                  <stop offset="1" stopColor="var(--xmas-gold-star, var(--ff-mark-flame))" />
                </linearGradient>
              </defs>
              <path fill="url(#fold)" d="M0 0 24 24H6a6 6 0 0 1-6-6Z" />
              <path fill="white" opacity=".34" d="M0 0 24 24H20L0 4Z" />
            </svg>
            <div className="row">
              <LevelChip level={card.review.level} />
              {card.cefr && <span className="cefr" data-band={card.cefr[0]}>CEFR {card.cefr}</span>}
            </div>
            <div className="flash-center">
              <div className="flash-word">{card.word}</div>
              <button className="btn btn-sm" aria-label={t('flashcard.card.speak')}
                onClick={(event) => {
                  event.stopPropagation()
                  speak(card.lemma || card.word)
                }}>
                <SpeakerIcon size={15} />
                {card.phonetic || t('flashcard.card.speak')}
              </button>
            </div>
            {card.source.context && (
              <div className="quote">{highlightInSentence(card.source.context, card.word)}</div>
            )}
            <button className="flash-hint">{t('flashcard.card.front_hint')}</button>
          </div>
          <div className="flash-face-back" inert={!flipped}>
            <span className="ff-snow-cap" aria-hidden="true" />
            <div className="flash-answer" tabIndex={0}>
              <div className="row">
                <strong>{card.word}</strong>
                <span>{card.meaning || t('flashcard.card.no_meaning')}</span>
              </div>
              {card.aiExplanation && <div className="ff-context-note">{card.aiExplanation}</div>}
              {card.englishDefinition && <div className="muted">{card.englishDefinition}</div>}
              {card.source.context && (
                <div className="quote">
                  {highlightInSentence(card.source.context, card.word)}
                  {card.sentenceTranslation && <div>{card.sentenceTranslation}</div>}
                  <small>{safeHostname(card.source.url)}</small>
                </div>
              )}
              {card.examples.length > 0 && (
                <ol className="example-list" aria-label={t('flashcard.card.examples')}>
                  {card.examples.map((item) => (
                    <li key={item.sentence}>
                      <em>{item.sentence}</em>
                      <div className="faint">{item.translation}</div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="grade-row" inert={!flipped} aria-hidden={!flipped}>
        {GRADES.map((option, position) => {
          const preview = gradeCard(card.review, option.grade, 0, settings.reviewIntensity)
          const days = preview.dueAt / DAY_MS
          const interval = new Intl.NumberFormat(language, {
            style: 'unit', unit: days >= 1 ? 'day' : days >= 1 / 24 ? 'hour' : 'minute',
            maximumFractionDigits: 1,
          }).format(days >= 1 ? days : days >= 1 / 24 ? days * 24 : days * 1440)
          return (
            <button
              key={option.grade}
              className="grade-btn"
              data-grade={option.grade}
              disabled={saving || !flipped}
              onClick={() => void grade(option.grade)}
              title={t('flashcard.grade.shortcut', { key: position + 1 })}
            >
              <i style={{ background: option.color }} />
              <kbd>{position + 1}</kbd>
              <strong>{t(option.labelKey)}</strong>
              <small>{interval}</small>
            </button>
          )
        })}
      </div>
      {failed && <p role="alert">{t('study.retry')}</p>}
    </div>
  )
}

function useReducedMotion() {
  const query = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)'), [])
  const [reduced, setReduced] = useState(query?.matches ?? false)
  useEffect(() => {
    if (!query) return
    const change = () => setReduced(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [query])
  return reduced
}

function Streak() {
  const { t } = useI18n()
  const streak = computeStreak(useActivity())
  return streak ? <small>{t('study.winter.streak', { count: streak })}</small> : null
}
