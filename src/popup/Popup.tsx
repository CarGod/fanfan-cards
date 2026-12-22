import { getConfigState } from '@/configuration/state.ts'
import { useEffect, useMemo, useState } from 'react'
import './popup.css'
import { CHRISTMAS_VISUALS_ENABLED, applyEdition, editionPatch, isChristmasSeason } from '@/shared/theme.ts'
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

type PageStatus = { translating?: boolean; hasVideo?: boolean; translated?: number; hits?: number }

function SeasonIcon({ active, gift = false }: { active: boolean; gift?: boolean }) {
  return (
    <svg width={gift ? 16 : 12} height={gift ? 16 : 12} viewBox="0 0 24 24" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {active
        ? <path fill="var(--xmas-gold-star, currentColor)" d="M10 1Q11 11 20 12Q11 13 10 23Q9 13 0 12Q9 11 10 1M20 0Q20 4 24 5Q20 6 20 10Q19 6 16 5Q19 4 20 0" />
        : <path stroke="var(--success)" strokeWidth="2" d="m12 2-7 10h4l-6 6h18l-6-6h4L12 2Zm0 16v4" />}
      {gift && <g fill="var(--danger)"><circle cx="18" cy="9" r="2.5"/><circle cx="21" cy="13" r="2"/></g>}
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
  const showPrompt = CHRISTMAS_VISUALS_ENABLED && !readingSettings && !christmas && isChristmasSeason() &&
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
  const [shortcuts, setShortcuts] = useState<Record<string, string>>({})

  useEffect(() => {
    // Show the binding the user actually has, not the one we suggested — they
    // may well have changed it.
    void chrome.commands?.getAll().then((commands) => {
      const map: Record<string, string> = {}
      for (const command of commands) {
        if (command.name && command.shortcut) map[command.name] = command.shortcut
      }
      setShortcuts(map)
    })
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
  const shortcut = shortcuts['translate-page']
  return (
    <div className="popup ff-xmas-ribbon-card">
      <header className="popup-head">
        <button className="popup-about" title={t('popup.about')} onClick={() => {
          void chrome.tabs.create({ url: aboutUrl(language) })
          window.close()
        }}><BrandMark size={24} />{t('app.name')}</button>
        <span className="popup-model" data-ready={ready}
          title={providerLabel(provider) + (ready ? '' : t('popup.provider.no_key'))}>
          <span>{providerLabel(provider)}</span>
        </span>
        <button className="ff-xmas-switch-pill" aria-pressed={christmas} disabled={!!pending || readingSettings}
          onClick={toggleEdition}>
          <SeasonIcon active={christmas} />{t(christmas ? (CHRISTMAS_VISUALS_ENABLED ? 'popup.season.on' : 'popup.season.selected') : 'popup.season.off')}
        </button>
        <button className="icon-btn" aria-label={t('popup.action.open_settings')}
          title={`${t('popup.action.open_settings')} · v${version}`} onClick={openSettings}>
          <SettingsIcon size={16} />
        </button>
      </header>
      <div className="popup-prompt" data-open={showPrompt} inert={!showPrompt}>
        <div><div className="ff-xmas-update-banner">
          <SeasonIcon active={false} gift />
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
          {shortcut && !translating && <kbd className="key-hint">{shortcut}</kbd>}
          <span className="toggle" data-on={translating} aria-hidden="true" />
        </button>
        {translating && <div className="popup-modes">
          <SegmentedControl<Settings['translationMode']> value={settings.translationMode} options={displayModes}
            onChange={translationMode => void update({ translationMode })} />
          <button className="btn btn-sm" onClick={togglePageTranslation} disabled={unavailable}>{t('popup.action.restore')}</button>
        </div>}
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
