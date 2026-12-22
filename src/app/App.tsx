import './study.css'
import './winter.css'
import { useLayoutEffect, useState } from 'react'
import { StudyIcon } from './StudyIcon.tsx'
import { BrandMark, SettingsIcon } from '@/components/icons.tsx'
import { useHashRoute } from '@/components/hooks.ts'
import { Dashboard } from '@/dashboard/Dashboard.tsx'
import { VocabularyPage } from '@/vocabulary/VocabularyPage.tsx'
import { FlashcardPage } from '@/flashcard/FlashcardPage.tsx'
import { useI18n } from '@/i18n/react.ts'
import { type MessageKey } from '@/i18n/index.ts'

// 存键而不是存文案：这个常量在模块加载时就求值了，那时用户的语言偏好还没读出来。
// 真正的取词推迟到渲染里的 `t(item.labelKey)`，切换语言才跟得上。
const ROUTES: ReadonlyArray<{ hash: string; labelKey: MessageKey }> = [
  { hash: '#/dashboard', labelKey: 'common.dashboard' },
  { hash: '#/vocabulary', labelKey: 'app.nav.vocabulary' },
  { hash: '#/flashcard', labelKey: 'app.nav.flashcard' },
]

/**
 * The learning app: one tab, three surfaces.
 *
 * Dashboard, vocabulary and flashcards share the same live store, so they are
 * one page with hash routes rather than three extension pages — switching
 * between them keeps state and costs no reload.
 */
export function App() {
  const { t } = useI18n()
  const [route, navigate] = useHashRoute('#/dashboard')
  const reviewing = route.startsWith('#/flashcard')

  return (
    <div className="app" data-reviewing={reviewing}>
      <header className="app-header">
        <div className="brand">
          <BrandMark size={26} />
          {t('app.name')}
        </div>
        <nav className="nav">
          {ROUTES.map((item) => (
            <a
              key={item.hash}
              href={item.hash}
              data-active={route.startsWith(item.hash)}
              onClick={(event) => {
                event.preventDefault()
                navigate(item.hash)
              }}
            >
              {t(item.labelKey)}
            </a>
          ))}
        </nav>
        <div className="spacer" />
        {reviewing && <RoomToggle />}
        <button className="btn btn-ghost btn-sm" onClick={() => void chrome.runtime.openOptionsPage()}>
          <SettingsIcon /> {t('common.settings')}
        </button>
      </header>
      {reviewing && <span aria-hidden="true" className="ff-fairy-lights" />}
      {reviewing && (
        <div aria-hidden="true" className="ff-snowfall-stage">
          <span className="ff-snowfall-layer" data-depth="far" />
          <span className="ff-snowfall-layer" data-depth="near" />
        </div>
      )}

      <main className="app-main">
        {route.startsWith('#/vocabulary') ? <VocabularyPage /> : null}
        {reviewing ? <FlashcardPage onNavigate={navigate} /> : null}
        {!route.startsWith('#/vocabulary') && !reviewing ? (
          <Dashboard onNavigate={navigate} />
        ) : null}
      </main>
    </div>
  )
}

function RoomToggle() {
  const { t } = useI18n()
  const [dark, setDark] = useState<boolean | null>(null)
  const [systemDark, setSystemDark] = useState(() => document.documentElement.dataset.theme === 'dark')

  useLayoutEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!query || document.documentElement.dataset.theme) return
    const sync = () => setSystemDark(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  useLayoutEffect(() => {
    if (dark === null) return
    const root = document.documentElement
    const previous = root.dataset.theme
    root.dataset.theme = dark ? 'dark' : 'light'
    return () => {
      if (previous) root.dataset.theme = previous
      else delete root.dataset.theme
    }
  }, [dark])

  const active = dark ?? systemDark
  return (
    <button className="btn btn-ghost btn-sm" onClick={() => setDark(!active)}>
      <StudyIcon name={active ? 'sun' : 'moon'} />
      {t(active ? 'study.light' : 'study.dark')}
    </button>
  )
}
