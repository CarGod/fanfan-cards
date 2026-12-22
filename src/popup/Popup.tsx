import { getConfigState } from '@/configuration/state.ts'
import { useEffect, useMemo, useState } from 'react'
import './popup.css'
import { applyEdition, editionPatch, isChristmasSeason } from '@/shared/theme.ts'
import { SegmentedControl, Toggle } from '@/components/index.tsx'
import { BookmarkIcon, BrandMark, CloseIcon, SettingsIcon } from '@/components/icons.tsx'
import { useActivity, useEntries, useSettings } from '@/components/hooks.ts'
import { computeStreak, todayActivity } from '@/storage/repositories/activityRepo.ts'
import { countDue, remainingToday } from '@/flashcard/scheduler.ts'
import { APP_PAGE } from '@/shared/constants.ts'
import { useI18n } from '@/i18n/react.ts'
import type { ResolvedLanguage } from '@/i18n/index.ts'
import { providerApiKey, providerLabel, providerMeta, type Settings } from '@/types/settings.ts'
import { unique } from '@/shared/utils.ts'

const IS_MAC = /Mac|iPhone|iPad/i.test(navigator.userAgent)

const PARAGRAPH_KEYS = {
  backtick: '`',
  alt: IS_MAC ? '⌥' : 'Alt',
  ctrl: IS_MAC ? '⌘' : 'Ctrl',
  shift: IS_MAC ? '⇧' : 'Shift',
} satisfies Record<Exclude<Settings['paragraphTriggerKey'], 'off'>, string>

type PageStatus = { translating?: boolean; hasVideo?: boolean; translated?: number; hits?: number }

function SeasonIcon({ active }: { active: boolean }) {
  if (!active) return <img src="/christmas-assets/santa-hat.png" alt="" width="16" height="13" />
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="var(--xmas-gold-star)" strokeWidth="2" strokeLinecap="round">
      {[0, 60, 120, 180, 240, 300].map(angle => (
        <path key={angle} transform={`rotate(${angle} 12 12)`} d="M12 12V2M9 4l3 3 3-3" />
      ))}
    </svg>
  )
}

export function aboutUrl(language: ResolvedLanguage): string {
  return language === 'en'
    ? 'https://luffyliu.com/en/fanfan-cards/'
    : 'https://luffyliu.com/fanfan-cards/'
}

function extensionVersion(): string {
  try {
    return chrome.runtime.getManifest().version ?? ''
  } catch {
    return ''
  }
}

export function Popup() {
  const { t, language } = useI18n()
  const version = extensionVersion()
  const { entries, loading } = useEntries()
  const activity = useActivity()
  const { settings, update, loading: readingSettings } = useSettings()
  const [failure, setFailure] = useState(false)
  const [pending, setPending] = useState<Partial<Settings> | null>(null)
  const edition = pending?.themeEdition ?? settings.themeEdition
  const christmas = edition === 'christmas'
  const showPrompt = !readingSettings && !christmas && isChristmasSeason() &&
    !(pending?.christmasPromptDismissed ?? settings.christmasPromptDismissed)
  async function changeEdition(patch: Partial<Settings>) {
    if (pending) return
    setPending(patch)
    setFailure(false)
    if (patch.themeEdition) applyEdition(patch.themeEdition)
    try { await update(patch) }
    catch { applyEdition(settings.themeEdition); setFailure(true) }
    finally { setPending(null) }
  }
  const toggleEdition = () => void changeEdition(editionPatch(settings, christmas ? 'default' : 'christmas'))
  const [needsDirectory, setNeedsDirectory] = useState(false)
  useEffect(() => {
    let alive = true
    void getConfigState().then((state) => {
      if (alive) setNeedsDirectory(!state.setupComplete && state.mode !== 'directory')
    })
    return () => { alive = false }
  }, [])
  const [host, setHost] = useState('')
  const [tabId, setTabId] = useState<number | null>(null)
  const [page, setPage] = useState<PageStatus>({})
  const translating = page.translating === true
  const [switching, setSwitching] = useState(false)
  // 安装前就开着的标签页里没有内容脚本；这里探一下，没人应就提示刷新，不再静默失败。
  const [needsReload, setNeedsReload] = useState(false)
  // An empty binding means Chrome did not assign a key. The manifest only suggests one.
  const [pageKey, setPageKey] = useState<string | null>(null)
  useEffect(() => {
    void chrome.commands?.getAll().then(commands => {
      setPageKey(commands.find(command => command.name === 'translate-page')?.shortcut?.trim() ?? '')
    }).catch(() => setPageKey(null))
  }, [])

  useEffect(() => {
    let active = true
    void chrome.tabs.query({ active: true, currentWindow: true }).then(async ([tab]) => {
      if (tab?.id === undefined || !/^https?:/i.test(tab.url ?? '')) return
      const hostname = new URL(tab.url!).hostname
      const key = `ara:translateHost:${hostname}`
      try {
        const status: PageStatus | undefined = await chrome.tabs.sendMessage(tab.id, { type: 'content/ping' })
        const state = status ?? { translating: (await chrome.storage.session.get(key))[key] === true }
        if (active) setPage(state)
      } catch {
        if (active) setNeedsReload(true)
      }
      if (active) { setHost(hostname); setTabId(tab.id) }
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (tabId === null || (!translating && !settings.fanfanMode)) return
    let active = true
    const timer = window.setInterval(async () => {
      try {
        const status: PageStatus | undefined = await chrome.tabs.sendMessage(tabId, { type: 'content/ping' })
        if (active && status) setPage(status)
      } catch {
        if (active) setNeedsReload(true)
        clearInterval(timer)
      }
    }, 1200)
    return () => { active = false; clearInterval(timer) }
  }, [tabId, translating, settings.fanfanMode])

  const togglePageTranslation = async () => {
    if (tabId === null || switching) return
    setSwitching(true)
    try {
      const state: PageStatus = await chrome.tabs.sendMessage(tabId, { type: 'content/toggle-page-translation' })
      if (typeof state?.translating !== 'boolean') setNeedsReload(true)
      else setPage(current => ({ ...current, ...state, translated: 0 }))
    } catch { setNeedsReload(true) }
    finally { setSwitching(false) }
  }

  const stats = useMemo(() => {
    const now = Date.now()
    const due = countDue(entries, now)
    const today = todayActivity(activity, now)
    return {
      total: entries.length,
      due,
      // 和工具栏角标、复习页一个口径：今天还要复习几张，不是一共到期几张。
      todayLeft: remainingToday(due, settings.dailyReviewGoal, today.reviewed),
      streak: computeStreak(activity, now),
      today,
    }
  }, [entries, activity, settings.dailyReviewGoal])

  const siteEnabled = host ? !settings.blockedHosts.includes(host) : true
  const provider = providerMeta(settings.provider)

  const open = (route: string) => {
    void chrome.tabs.create({ url: chrome.runtime.getURL(`${APP_PAGE}${route}`) })
    window.close()
  }

  const toggleSite = (next: boolean) => {
    if (!host) return
    const blocked = next
      ? settings.blockedHosts.filter((item) => item !== host)
      : unique([...settings.blockedHosts, host])
    void update({ blockedHosts: blocked })
  }

  const openSettings = () => {
    void chrome.runtime.openOptionsPage()
    window.close()
  }
  const ready = !provider.requiresKey || Boolean(providerApiKey(settings))
  const displayModes = [
    { value: 'bilingual', label: t('popup.bilingual') },
    { value: 'translationOnly', label: t('popup.translation') },
  ] as const
  const unavailable = tabId === null || needsReload || switching
  const paragraphKey = settings.paragraphTriggerKey === 'off' ? null : PARAGRAPH_KEYS[settings.paragraphTriggerKey]
  const backtick = settings.paragraphTriggerKey === 'backtick'
  const paragraphLabel = backtick ? `${paragraphKey} ${t('popup.shortcut.backtick')}` : paragraphKey
  // Keep the full browser binding in the tooltip and use familiar keycap names in the row.
  const compactPageKey = pageKey?.replace(/Page ?Down/i, 'PgDn').replace(/Page ?Up/i, 'PgUp')
  const suggestedKey = t('options.shortcut.default', { keys: IS_MAC ? '⌥A' : 'Alt+A' })
  return (
    <div className="popup" lang={language}>
      {christmas && <div aria-hidden="true" className="popup-scenery">
        <div className="ff-snowfall-layer" />
        <div className="ff-snow-cap" />
        <div className="ff-holly-corner" />
      </div>}
      <header className="popup-head">
        {christmas && <div aria-hidden="true" className="ff-fairy-lights" />}
        <button className="popup-about" title={t('popup.about')} onClick={() => {
          void chrome.tabs.create({ url: aboutUrl(language) })
          window.close()
        }}><BrandMark size={christmas ? 28 : 24} />{t('app.name')}</button>
        <span className="popup-model" data-ready={ready}
          title={providerLabel(provider) + (ready ? '' : t('popup.provider.no_key'))}>
          <span>{language === 'en' && provider.id === 'google' ? 'Google' : providerLabel(provider)}</span>
        </span>
        <button className="ff-xmas-switch-pill" aria-pressed={christmas} disabled={!!pending || readingSettings}
          onClick={toggleEdition}>
          <SeasonIcon active={christmas} />{t(christmas ? 'popup.season.on' : 'popup.season.off')}
        </button>
        <button className="icon-btn" aria-label={t('popup.action.open_settings')}
          title={`${t('popup.action.open_settings')} · v${version}`} onClick={openSettings}>
          <SettingsIcon size={16} />
        </button>
      </header>
      <div className="popup-prompt" data-open={showPrompt} inert={!showPrompt}>
        <div><div className="ff-xmas-update-banner">
          {showPrompt && <img src="/christmas-assets/christmas-tree-card.png" alt="" width="18" height="30" />}
          <span>{t('popup.season.intro')}</span>
          <button className="ff-xmas-banner-cta" onClick={toggleEdition}>{t('popup.season.try')}</button>
          <button className="icon-btn" aria-label={t('popup.season.dismiss')}
            onClick={() => void changeEdition({ christmasPromptDismissed: true })}><CloseIcon size={12} /></button>
        </div></div>
      </div>
      {failure && <span role="alert">{t('feedback.failed')}</span>}
      {needsDirectory && <button className="btn btn-sm" title={t('config.start_title')} onClick={openSettings}>{t('config.choose_directory')}</button>}
      {needsReload && <button className="btn btn-sm" title={t('popup.reload.hint')} onClick={() => {
        if (tabId !== null) void chrome.tabs.reload(tabId)
        window.close()
      }}>{t('popup.reload.action')}</button>}
      <section className="popup-hero" data-active={translating}>
        <button className="popup-translate" aria-label={t(translating ? 'popup.action.restore' : 'popup.action.translate')}
          aria-pressed={translating} disabled={unavailable} onClick={togglePageTranslation}>
          <span className="popup-book">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14M6 9h2m8 0h2m-2 4h2"/>
            </svg>
          </span>
          <span className="popup-domain">
            <strong>{translating ? <>
              {t(settings.translationMode === 'bilingual' ? 'popup.bilingual' : 'popup.translation')}
              {page.translated !== undefined && ` · ${t('popup.progress', { count: page.translated })}`}
            </> : t('popup.action.translate')}</strong>
            <small title={host}>{host || t('popup.site.unsupported')}</small>
          </span>
          <span className="toggle" data-on={translating} aria-hidden="true" />
        </button>
        {translating && <div className="popup-modes">
          <SegmentedControl<Settings['translationMode']> value={settings.translationMode} options={displayModes}
            onChange={translationMode => void update({ translationMode })} />
          <button className="btn btn-sm" onClick={togglePageTranslation} disabled={unavailable}>{t('popup.action.restore')}</button>
        </div>}
        <div className="popup-shortcuts">
          <button className="popup-page-key"
            title={`${t('options.shortcut.translate_page')} · ${pageKey || suggestedKey} · ${t('options.shortcut.open_chrome')}`}
            onClick={() => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}>
            {t('popup.shortcut.page')}
            {pageKey ? <kbd className="key-hint" aria-label={pageKey}>{compactPageKey}</kbd> : (
              <span>{pageKey === null ? t('popup.shortcut.check') : `${t('options.shortcut.unset')} · ${suggestedKey}`}</span>
            )}
          </button>
          <span className="popup-paragraph-key" title={paragraphLabel
            ? t('popup.paragraph.hint', { key: paragraphLabel }) : t('popup.paragraph.off')}>
            {paragraphLabel ? <>
              {t('popup.shortcut.hover')}
              <kbd className="key-hint" aria-label={paragraphLabel}>
                {paragraphKey}{backtick && <span> {t('popup.shortcut.backtick')}</span>}
              </kbd>
            </> : `${t('popup.paragraph.title')} · ${t('common.off')}`}
          </span>
        </div>
      </section>
      <section className="popup-group">
        <div>{t('popup.reading')}
          <SegmentedControl<Settings['triggerMode']> value={settings.triggerMode} options={[
            { value: 'button', label: t('popup.trigger.button') },
            { value: 'auto', label: t('popup.trigger.auto') },
            { value: 'hotkey', label: t('popup.trigger.hotkey', { key: IS_MAC ? '⌥' : 'Alt' }) },
          ]} onChange={triggerMode => void update({ triggerMode })} />
        </div>
        <div>{t('popup.highlight')}
          {settings.fanfanMode && page.hits !== undefined && <span className="popup-hits">{t('popup.hits', { count: page.hits })}</span>}
          <Toggle checked={settings.fanfanMode} onChange={fanfanMode => void update({ fanfanMode })} label={t('fanfan.mode.aria')} />
        </div>
        <div title={host}>
          {settings.enabled ? (host ? t('popup.host') : t('popup.site.unsupported')) : t('popup.site.globally_off')}
          <Toggle checked={!!host && siteEnabled && settings.enabled} disabled={!host || !settings.enabled}
            onChange={toggleSite} label={t('popup.site.aria')} />
        </div>
        {page.hasVideo && <div>
          <button className="btn btn-sm" disabled={unavailable} title={t('popup.action.pick_subtitle.hint')}
            onClick={() => {
              if (tabId === null) return
              void chrome.tabs.sendMessage(tabId, { type: 'content/pick-subtitle' }).catch(() => undefined)
              window.close()
            }}>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="1" y="3" width="18" height="14" rx="3"/><path d="M4 10h3m2 0h6M4 13h8m1 0h3"/></svg>
            {t('popup.action.pick_subtitle')}
          </button>
        </div>}
      </section>
      <footer className="popup-pulse">
        <div>
          <strong>{loading ? '—' : t('popup.library', { count: stats.total })}</strong>
          <small>{t('popup.pulse', { days: stats.streak, saved: stats.today.saved })}</small>
        </div>
        <button className="btn btn-sm" aria-label={t('popup.action.vocabulary')} onClick={() => open('#/vocabulary')}><BookmarkIcon /></button>
        <button className="btn btn-sm btn-primary" title={t('popup.stat.due_today.title', {
          due: stats.due, goal: settings.dailyReviewGoal, reviewed: stats.today.reviewed,
        })} onClick={() => open('#/flashcard')}>
          {t('popup.review')}{!loading && stats.todayLeft > 0 && ` (${stats.todayLeft})`}
        </button>
      </footer>
    </div>
  )
}
