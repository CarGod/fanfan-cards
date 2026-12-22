import { useMemo } from 'react'
import { StatCard, levelColor } from '@/components/index.tsx'
import { useActivity, useEntries, useSettings } from '@/components/hooks.ts'
import { computeStreak, recentDays, todayActivity } from '@/storage/repositories/activityRepo.ts'
import { countDue, levelHistogram } from '@/flashcard/scheduler.ts'
import { familiarityLabel, type FamiliarityLevel } from '@/types/vocabulary.ts'
import { formatRelative, safeHostname, truncate } from '@/shared/utils.ts'
import { useI18n } from '@/i18n/react.ts'

/**
 * The dashboard answers one question: "is this working?"
 *
 * Everything shown is a fact derived from stored data — no vanity metric, no
 * estimate. Growth is the product's retention loop, so the numbers that move
 * when the user reads (saved) and when the user studies (reviewed, streak) get
 * top billing.
 */
export function Dashboard({ onNavigate }: { onNavigate: (route: string) => void }) {
  const { t } = useI18n()
  const { entries, loading } = useEntries()
  const activity = useActivity()
  const { settings } = useSettings()

  const stats = useMemo(() => {
    const now = Date.now()
    const today = todayActivity(activity, now)
    return {
      total: entries.length,
      due: countDue(entries, now),
      streak: computeStreak(activity, now),
      today,
      histogram: levelHistogram(entries),
      week: recentDays(activity, 14, now),
      mastered: entries.filter((entry) => entry.review.level === 3).length,
      recent: entries.slice(0, 6),
    }
  }, [entries, activity])

  const goal = settings.dailyReviewGoal
  const goalPercent = Math.min(100, Math.round((stats.today.reviewed / goal) * 100))
  const maxBar = Math.max(1, ...stats.week.map((day) => Math.max(day.saved, day.reviewed)))

  return (
    <div>
      <h1 className="page-title">{t('common.dashboard')}</h1>
      <p className="page-sub">
        {loading
          ? t('dashboard.sub.loading')
          : stats.total === 0
            ? t('dashboard.sub.empty')
            : t('dashboard.sub.summary', { total: stats.total, mastered: stats.mastered })}
      </p>

      <div className="stat-grid">
        <StatCard
          label={t('dashboard.stat.total')}
          value={stats.total}
          foot={t('dashboard.stat.total_foot', { count: stats.today.saved })}
        />
        <StatCard
          label={t('common.due')}
          value={stats.due}
          foot={
            stats.due > 0 ? (
              <a
                className="btn btn-primary btn-sm"
                href="#/flashcard"
                onClick={(event) => {
                  event.preventDefault()
                  onNavigate('#/flashcard')
                }}
              >
                {t('dashboard.stat.due_action')}
              </a>
            ) : (
              t('dashboard.stat.due_none')
            )
          }
        />
        <StatCard
          label={t('dashboard.stat.streak')}
          value={t('dashboard.stat.streak_days', { count: stats.streak })}
          foot={stats.streak > 0 ? t('dashboard.stat.streak_keep') : t('dashboard.stat.streak_start')}
        />
        <div className="card stat goal-stat">
          <div className="stat-label">{t('dashboard.goal.title')}</div>
          <div className="stat-value">{goalPercent}%</div>
          <div className="stat-foot">{t('dashboard.goal.progress', { reviewed: stats.today.reviewed, goal })}</div>
          <svg width="54" height="54" viewBox="0 0 54 54" fill="none" strokeWidth="5" aria-hidden="true">
            <circle cx="27" cy="27" r="23" stroke="var(--surface-soft)" />
            <circle cx="27" cy="27" r="23" stroke="var(--primary)" pathLength="100"
              strokeDasharray={`${goalPercent} 100`} transform="rotate(-90 27 27)" />
          </svg>
        </div>
      </div>

      <div className="study-charts">
        <div className="card card-pad">
          <div className="section-title">{t('dashboard.chart.title')}</div>
          <div className="row faint bar-legend">
            <i className="bar" />{t('study.saved')}
            <i className="bar reviewed" />{t('study.reviewed')}
          </div>
          <div className="bars">
            {stats.week.map((day, position) => {
              const isToday = position === stats.week.length - 1
              return (
                <div
                  className="bar-col" data-today={isToday}
                  key={day.date}
                  title={t('dashboard.chart.bar_title', {
                    date: day.date,
                    saved: day.saved,
                    reviewed: day.reviewed,
                  })}
                >
                  <div className="bar-pair">
                    <i className="bar" style={{ height: `${day.saved / maxBar * 100}%` }} />
                    <i className="bar reviewed" style={{ height: `${day.reviewed / maxBar * 100}%` }} />
                  </div>
                  <div className="bar-label">{day.date.slice(8)}</div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="card card-pad">
          <div className="section-title">{t('dashboard.levels.title')}</div>
          <div className="faint" style={{ marginBottom: 10 }}>
            {t('dashboard.levels.hint')}
          </div>
          <div className="level-bar">
            {([0, 1, 2, 3] as FamiliarityLevel[]).map((level) => {
              const count = stats.histogram[level]
              const width = stats.total ? (count / stats.total) * 100 : 0
              return (
                <div
                  key={level}
                  className="level-seg"
                  style={{ width: `${width}%`, background: levelColor(level) }}
                  title={t('dashboard.levels.item_title', {
                    label: familiarityLabel(level),
                    count,
                  })}
                />
              )
            })}
          </div>
          <div className="stack" style={{ marginTop: 12 }}>
            {([0, 1, 2, 3] as FamiliarityLevel[]).map((level) => (
              <div className="row-between" key={level}>
                <span className="row" style={{ gap: 7 }}>
                  <span className="level-dot" style={{ background: levelColor(level) }} />
                  <span className="muted">{familiarityLabel(level)}</span>
                </span>
                <span className="mono">{stats.histogram[level]}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div className="section-title">{t('dashboard.recent.title')}</div>
          <a
            href="#/vocabulary"
            onClick={(event) => {
              event.preventDefault()
              onNavigate('#/vocabulary')
            }}
          >
            {t('dashboard.recent.all')}
          </a>
        </div>
        {stats.recent.length === 0 ? (
          <div className="faint">{t('dashboard.recent.empty')}</div>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {stats.recent.map((entry) => (
              <div className="row-between" key={entry.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <strong>{entry.word}</strong>
                    <span className="faint">{truncate(entry.meaning, 28)}</span>
                  </div>
                  <div className="faint">
                    {safeHostname(entry.source.url) || t('dashboard.recent.unknown_source')} ·{' '}
                    {formatRelative(entry.createdAt)}
                  </div>
                </div>
                <span className="chip">
                  <span className="level-dot" style={{ background: levelColor(entry.review.level) }} />
                  {familiarityLabel(entry.review.level)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
