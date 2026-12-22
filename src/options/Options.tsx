import './options.css'
import { applyEdition, editionPatch, type ThemeEdition } from '@/shared/theme.ts'
import { EditionPicker, ReadingPreview, ReviewPreview, VideoPreview } from './Preview.tsx'
import { PROVIDER_HEALTH_KEY, type ProviderHealth } from '@/shared/providerHealth.ts'
import { OPTIONS_NAVIGATION_KEY } from '@/shared/optionsNavigation.ts'
import { ModelPicker } from './ModelPicker.tsx'
import { sendMessage } from '@/services/messaging.ts'
import { ProviderNotice } from '@/components/ProviderNotice.tsx'
import { CONFIG_STATE_KEY, getConfigState, type ConfigState } from '@/configuration/state.ts'
import { adoptExistingSetup, synchronizeConfiguration } from '@/configuration/service.ts'
import { startConfigurationPolling } from '@/configuration/polling.ts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Field, SegmentedControl, Select, Toggle } from '@/components/index.tsx'
import { BrandMark, CloseIcon } from '@/components/icons.tsx'
import { storage } from '@/storage/area.ts'
import { useSettings, useToast } from '@/components/hooks.ts'
import { resolveProvider } from '@/ai/index.ts'
import { requestOptionalApiAccess } from '@/ai/hostPermission.ts'
import { AIError, aiErrorMessage } from '@/types/ai.ts'
import {
  PROVIDER_CATALOGUE,
  DEFAULT_SETTINGS,
  providerSelectionPatch,
  providerLabel,
  providerMeta,
  type ProviderConfig,
  type Settings,
} from '@/types/settings.ts'
import { useI18n } from '@/i18n/react.ts'
import { UI_LANGUAGES, type MessageKey, type UiLanguage } from '@/i18n/index.ts'
import { SOURCE_LANGUAGES, TARGET_LANGUAGES } from '@/shared/language.ts'
import { SyncSection } from './SyncSection.tsx'
import { ReviewSection } from './ReviewSection.tsx'
import { ShortcutSection } from './ShortcutSection.tsx'
import { FanfanSection } from './FanfanSection.tsx'
import { VideoSection } from './VideoSection.tsx'
import { ConfigurationSection } from './ConfigurationSection.tsx'
import { BackupNotice } from './BackupNotice.tsx'
import { truncate } from '@/shared/utils.ts'

function ExternalAction({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) {
  return <a className={`provider-link${primary ? ' provider-link-primary' : ''}`} href={href} target="_blank" rel="noopener noreferrer">
    {children}<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M7 9l5.5-5.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </a>
}

type Category = 'configuration' | 'model' | 'reading' | 'video' | 'fanfan' | 'review'

/** 欢迎条只在首装那一次出现；关过一次就永远不再出现，刷新也不回来。 */
const WELCOME_SEEN_KEY = 'ara:welcomeSeen'

// 存键而不是存文案：这个常量在模块加载时就求值了，那时用户的语言偏好还没读出来。
// 真正的取词推迟到渲染里的 `t(item.labelKey)`，切换语言才跟得上。
// 首次打开由目录引导接管，日常设置仍按使用频率排列。
const CATEGORIES: ReadonlyArray<{ id: Category; labelKey: MessageKey; icon: string }> = [
  { id: 'model', labelKey: 'options.layout.model', icon: 'M10 2l2.5 6.5L19 11l-6.5 2.5L10 20l-2.5-6.5L1 11l6.5-2.5Z M19 15v6m-3-3h6' },
  { id: 'reading', labelKey: 'options.layout.reading', icon: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5Q16 3 12 6v14' },
  { id: 'fanfan', labelKey: 'options.layout.fanfan', icon: 'M19 21 12 16 5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z' },
  { id: 'video', labelKey: 'options.layout.video', icon: 'M6 4h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V7q0-3 3-3ZM7 12h3m4 0h3M8 16h8' },
  { id: 'review', labelKey: 'options.layout.review', icon: 'M5 3h10l4 4v14H5ZM15 3v5h4M9 12h6M9 16h4' },
  { id: 'configuration', labelKey: 'options.layout.data', icon: 'M3 5h7l2 2h9v12H3zM7 12h.1m3 0h.1m3 0h.1m3 0h.1M9 15h6' },
]

const READING_ADVANCED = [
  'sourceLanguage', 'inputTranslationTargetLanguage', 'autoSpeak', 'showEnglishDefinition',
  'maxSelectionLength', 'pageTranslationRange', 'pageTranslationConcurrency', 'paragraphTriggerKey',
  'exampleCount', 'cacheTtlHours',
] as const

type TestState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'ok'; word: string; contextMeaning: string; model: string }
  | { kind: 'fail'; message: string }

/**
 * Sentences for the connection test.
 *
 * Two jobs, and the second one is why these are not arbitrary nice quotes.
 * A test that asks about a word with one obvious meaning only proves the
 * network call worked; it proves nothing about the thing this product exists
 * for. Every line below hinges on a word whose meaning here is *not* its
 * dictionary meaning — water as adaptability, `fell` as a verb rather than the
 * past tense of fall, roots and mother as metaphors. If the model comes back
 * with 「水」 instead of 「像水一样顺应形势」, the test has told you something
 * real about the model you just configured.
 *
 * That they are also about persistence is the point of the product: this page
 * is the first thing a new user sees.
 */
/** Only the label differs by platform; the behaviour is the same key. */
const IS_MAC = /Mac|iPhone|iPad/i.test(navigator.userAgent)

const TEST_QUOTES = [
  { text: 'Be water, my friend.', word: 'water', author: 'Bruce Lee' },
  { text: 'Little strokes fell great oaks.', word: 'fell', author: 'Benjamin Franklin' },
  {
    text: 'Repetition is the mother of learning.',
    word: 'mother',
    // 人名照原样显示；只有这一条作者是描述性的，需要跟着界面语言走。
    authorKey: 'options.test.author_latin',
  },
  {
    text: 'The roots of education are bitter, but the fruit is sweet.',
    word: 'roots',
    author: 'Aristotle',
  },
  { text: 'Slow and steady wins the race.', word: 'steady', author: 'Aesop' },
] as const

type TestQuote = (typeof TEST_QUOTES)[number]

const pickQuote = (previous?: TestQuote): TestQuote => {
  const pool = previous ? TEST_QUOTES.filter((item) => item !== previous) : TEST_QUOTES
  return pool[Math.floor(Math.random() * pool.length)]!
}

/**
 * Settings page.
 *
 * The provider section is deliberately hands-on: a key that silently does not
 * work is the worst failure mode for this product, so there is a real test call
 * that shows the actual contextual explanation the model produced.
 */
export function Options() {
  const { t } = useI18n()
  const { settings, update: save, loading } = useSettings()
  const [startupReady, setStartupReady] = useState(false)
  const [needsDirectory, setNeedsDirectory] = useState(false)
  const [setupNotice, setSetupNotice] = useState<MessageKey>()
  const [configState, setConfigState] = useState<ConfigState>()
  useEffect(() => {
    let alive = true
    let stopPolling = () => {}
    const unwatch = storage().watch(CONFIG_STATE_KEY, () => {
      void getConfigState().then((state) => { if (alive) setConfigState(state) })
    })
    void (async () => {
      // Restore the linked source before showing editable settings.
      const state = await adoptExistingSetup(await synchronizeConfiguration())
      if (!alive) return
      setConfigState(state)
      setNeedsDirectory(!state.setupComplete && state.mode !== 'directory')
      setStartupReady(true)
      stopPolling = startConfigurationPolling()
    })()
    return () => { alive = false; unwatch(); stopPolling() }
  }, [])
  const [toast, showToast] = useToast()
  const [providerHealth, setProviderHealth] = useState<ProviderHealth | null>(null)
  useEffect(() => {
    let active = true
    const receive = (value: unknown) => { if (active) setProviderHealth((value as ProviderHealth | undefined) ?? null) }
    const unwatch = storage().watch(PROVIDER_HEALTH_KEY, receive)
    void storage().get<ProviderHealth>(PROVIDER_HEALTH_KEY).then(receive).catch(() => undefined)
    return () => { active = false; unwatch() }
  }, [])
  const health = providerHealth?.original === settings.provider ? providerHealth : null

  const update = async (patch: Partial<Settings>, success?: string) => {
    try {
      await save(patch)
      showToast(success ?? t('feedback.saved'))
    } catch { showToast(t('feedback.failed')) }
  }

  const [test, setTest] = useState<TestState>({ kind: 'idle' })
  // Re-testing gives you a different sentence, so a second run is a second
  // data point rather than a cached-looking repeat of the first.
  const [quote, setQuote] = useState<TestQuote>(TEST_QUOTES[0])
  const [shortcuts, setShortcuts] = useState<Record<string, string>>({})

  useEffect(() => {
    void chrome.commands?.getAll().then((commands) => {
      const map: Record<string, string> = {}
      for (const command of commands) {
        if (command.name) map[command.name] = command.shortcut || ''
      }
      setShortcuts(map)
    })
  }, [])
  // One long scroll made the important settings hard to find; each category is
  // now a page of its own, and the URL hash keeps a reload where you were.
  const [category, setCategory] = useState<Category>(
    () => (['#sync', '#data', '#shortcut'].includes(location.hash) ? 'configuration' : CATEGORIES.find((item) => `#${item.id}` === location.hash)?.id ?? 'model'),
  )

  useEffect(() => {
    const area = storage()
    let active = true
    const navigate = (value: unknown) => {
      if (!active || !value || typeof value !== 'object' || !('section' in value) || value.section !== 'model') return
      setCategory('model')
      history.replaceState(null, '', '#model')
      void area.remove(OPTIONS_NAVIGATION_KEY).catch(() => undefined)
    }
    const unwatch = area.watch(OPTIONS_NAVIGATION_KEY, navigate)
    void area.get(OPTIONS_NAVIGATION_KEY).then(navigate).catch(() => undefined)
    return () => { active = false; unwatch() }
  }, [])

  const [welcome, setWelcome] = useState(false)
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('welcome')) return
    void storage()
      .get<boolean>(WELCOME_SEEN_KEY)
      .then((seen) => setWelcome(!seen))
      .catch(() => setWelcome(true))
  }, [])
  const dismissWelcome = () => {
    setWelcome(false)
    void storage().set(WELCOME_SEEN_KEY, true).catch(() => undefined)
    const url = new URL(location.href)
    url.searchParams.delete('welcome')
    history.replaceState(null, '', url.toString())
  }
  const meta = providerMeta(settings.provider)
  // 免费翻译和离线词典没有东西可配，`settings.providers` 里也没有它们的条目；
  // 空配置让下面的表单代码不用分支。
  const activeKey =
    settings.provider === 'mock' || settings.provider === 'google' ? null : settings.provider
  const config: ProviderConfig = activeKey
    ? settings.providers[activeKey]
    : { apiKey: '', model: '', baseUrl: '' }

  const patchProvider = (patch: Partial<ProviderConfig>) => {
    if (!activeKey) return
    void update({
      providers: { ...settings.providers, [activeKey]: { ...config, ...patch } },
    }, patch.model !== undefined ? t('feedback.model', { name: patch.model.trim() || meta.defaultModel }) : undefined)
  }

  // A result belongs only to the exact model and endpoint that produced it.
  const testGeneration = useRef(0)
  useEffect(() => {
    testGeneration.current++
    setTest({ kind: 'idle' })
    setQuote(TEST_QUOTES[0])
  }, [settings.provider, config.model, config.baseUrl, config.apiKey, settings.thinkingLevel])

  const [pendingEdition, setPendingEdition] = useState<ThemeEdition | null>(null)
  const changeEdition = async (edition: ThemeEdition) => {
    if (pendingEdition || settings.themeEdition === edition) return
    setPendingEdition(edition)
    applyEdition(edition)
    try {
      await save(editionPatch(settings, edition))
      showToast(t('feedback.saved'))
    } catch {
      applyEdition(settings.themeEdition)
      showToast(t('feedback.failed'))
    } finally {
      setPendingEdition(null)
    }
  }

  const runTest = async () => {
    const generation = ++testGeneration.current
    const current = test.kind === 'idle' ? quote : pickQuote(quote)
    setQuote(current)
    setTest({ kind: 'running' })
    try {
      // An explicit base URL may point at a user-chosen gateway that is not in
      // the required provider allow-list. Request exactly that origin while
      // this click still counts as a Chrome user gesture.
      if (config.baseUrl.trim()) await requestOptionalApiAccess(config.baseUrl)

      if (generation !== testGeneration.current) return
      const { provider, downgradeReason } = resolveProvider(settings)
      if (downgradeReason) {
        setTest({ kind: 'fail', message: downgradeReason })
        return
      }
      const { explanation: result } = await sendMessage('provider/test', {
        text: current.word,
        context: current.text,
        thinkingLevel: settings.thinkingLevel,
        pageTitle: 'authorKey' in current ? t(current.authorKey) : current.author,
      })
      if (generation !== testGeneration.current) return
      setTest({
        kind: 'ok',
        word: result.word,
        contextMeaning: result.contextMeaning,
        model: `${provider.model} @ ${config.baseUrl.trim() || meta.defaultBaseUrl || t('options.test.official_sdk')}`,
      })
    } catch (error) {
      if (generation !== testGeneration.current) return
      const message =
        error instanceof AIError
          ? t('options.test.error_detail', {
              message: aiErrorMessage(error.code),
              detail: truncate(error.message, 120),
            })
          : error instanceof Error
            ? error.message
            : String(error)
      setTest({ kind: 'fail', message })
    }
  }

  if (loading || !startupReady) return <div className="options muted">{t('common.loading')}</div>

  const select = (next: Category) => {
    setCategory(next)
    document.scrollingElement?.scrollTo?.({ top: 0 })
    history.replaceState(null, '', `#${next}`)
  }

  const edition = pendingEdition ?? settings.themeEdition
  const syncStatus = configState?.mode === 'manual' ? 'local'
    : ['saved', 'restored', 'empty'].includes(configState?.status ?? '') ? 'sync' : 'attention'
  const version = chrome.runtime?.getManifest?.().version

  return (
    <div className="options">
      <ProviderNotice inline />
      <div className="options-head">
        {edition === 'christmas' && <>
          <span className="options-snow-stage" aria-hidden />
          <span className="options-garland" aria-hidden />
        </>}
        <BrandMark size={28} />
        <h1>{t('options.title', { name: t('app.name') })}</h1>
        {/*
          界面语言放在页头，不放进某个分类里。
          它是整个应用的外壳偏好——一个看不懂中文的人，恰恰没法在中文分类标签里
          找到「界面语言」这一项。所以它必须在他打开设置页的第一眼就在那儿。
        */}
        {!needsDirectory && <button className="options-status" data-sync={syncStatus} onClick={() => select('configuration')}>
          {t(`options.layout.${syncStatus}`)}
          {configState?.mode === 'directory' && configState.directoryName ? ` · ${configState.directoryName}` : ''}
        </button>}
        <label className="options-lang" title={t('options.ui_language.hint')}>
          <span className="faint">{t('options.ui_language')}</span>
          <Select
            value={settings.uiLanguage}
            label={t('options.ui_language')}
            options={UI_LANGUAGES.map((item) => ({ value: item.code, label: item.label }))}
            onChange={(next) => void update({ uiLanguage: next as UiLanguage })}
          />
        </label>
      </div>

      <div className="options-body" data-onboarding={needsDirectory}>
      {!needsDirectory ? <nav className="settings-nav">
        {CATEGORIES.map((item) => (
          <button
            key={item.id}
            className="settings-tab"
            data-active={item.id === category}
            aria-current={item.id === category ? 'page' : undefined}
            onClick={() => select(item.id)}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden>
              <path d={item.icon} />
            </svg>
            {t(item.labelKey)}
          </button>
        ))}
        <div className="row-between settings-version">{t('app.name')}{version && <span>v{version}</span>}</div>
      </nav> : null}

      <main className="settings-form">
      <BackupNotice onRestored={() => {
        setNeedsDirectory(false)
        dismissWelcome()
        setSetupNotice('backup.restored')
        select('model')
      }} />
      {needsDirectory ? <ConfigurationSection onboarding onConfigure={() => {
        setNeedsDirectory(false)
        select('model')
      }} onConnected={(result) => {
        setNeedsDirectory(false)
        dismissWelcome()
        setSetupNotice(result === 'created' ? 'config.created_ready' : 'config.restored_ready')
        select(result === 'created' ? 'model' : 'configuration')
      }} /> : <>
      {setupNotice ? <div className="banner banner-success" role="status">{t(setupNotice)}</div> : null}
      {configState?.mode === 'directory' && configState.status === 'permission' && category !== 'configuration' ? (
        <div className="banner"><p>{t('config.permission')}</p><button className="btn btn-primary" onClick={() => select('configuration')}>{t('config.restore_directory')}</button></div>
      ) : null}
      {welcome ? (
        <div className="banner welcome-banner">
          <button
            className="icon-btn welcome-close"
            title={t('options.welcome.dismiss')}
            aria-label={t('options.welcome.dismiss')}
            onClick={dismissWelcome}
          >
            <CloseIcon size={14} />
          </button>
          <strong>{t('options.welcome.title')}</strong> {t('options.welcome.lead')}
          <ol className="welcome-steps">
            <li>{t('options.welcome.step1')}</li>
            <li>{t('options.welcome.step2')}</li>
            <li>{t('options.welcome.step3')}</li>
          </ol>
          <div className="faint">{t('options.welcome.privacy')}</div>
        </div>
      ) : null}

      {category === 'configuration' ? (
        <div style={{ display: 'grid', gap: 16 }}>
          <ConfigurationSection onConfigure={() => select('model')} />
          <details className="advanced ff-accordion">
            <summary><Chevron />{t('config.github_tab')}</summary>
            <div className="advanced-body"><SyncSection onToast={showToast} /></div>
          </details>
        </div>
      ) : null}

      {category === 'model' ? (
      <section className="card section-card">
        <div className="section-title">{t('options.layout.model')}</div>
        <div className="section-desc">{t('options.model.desc')}</div>

        <div className="provider-grid">
          {PROVIDER_CATALOGUE.filter((item) => !item.hidden).map((item) => (
            <button
              key={item.id}
              className="provider-option"
              data-active={item.id === settings.provider}
              aria-pressed={item.id === settings.provider}
              onClick={() => {
                void update(providerSelectionPatch(settings, item.id), t('feedback.switched', { name: providerLabel(item) }))
                setTest({ kind: 'idle' })
              }}
            >
              {providerLabel(item)}
              {health && ((health.original === item.id && !health.recovered) || (health.fallback === item.id && health.fallbackError)) ? (
                <span className="provider-badge" data-tone="failed">{t('provider.config.failed')}</span>
              ) : health?.fallback === item.id ? (
                <span className="provider-badge" data-tone="temporary">{t('provider.config.temporary')}</span>
              ) : item.badge ? (
                <span className="provider-badge" data-tone={item.badge.tone}>
                  {t(item.badge.key)}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {health?.fallback && <div role="status" style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, background: 'var(--warning-soft)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', fontSize: 13 }}>
          <div>
            <strong>{t('provider.config.using', { name: providerLabel(providerMeta(health.fallback)) })}</strong>
            <div className="faint" style={{ marginTop: 3 }}>{health.fallback === 'google' || health.fallback === 'mock' ? t('provider.notice.google_hint') : settings.providers[health.fallback].model.trim() || providerMeta(health.fallback).defaultModel}</div>
            <div className="faint" style={{ marginTop: 3 }}>{t('provider.config.permanent_hint')}</div>
          </div>
          <button className="btn" onClick={() => void update(providerSelectionPatch(settings, health.fallback!), t('feedback.switched', { name: providerLabel(providerMeta(health.fallback!)) }))}>{t('provider.config.make_default')}</button>
        </div>}

        {settings.provider !== 'mock' ? (
          <div className="section-desc" style={{ marginTop: 12 }}>
            {t(`options.model.guide.${settings.provider}` as MessageKey)}
            {meta.billingUrl && <div className="provider-links">
              <ExternalAction href={meta.billingUrl} primary>{t('options.model.billing')}<span className="provider-link-domain">{new URL(meta.billingUrl).hostname}</span></ExternalAction>
              {meta.docsUrl && <ExternalAction href={meta.docsUrl}>{t('options.model.docs')}</ExternalAction>}
            </div>}
          </div>
        ) : null}

        {settings.provider === 'mock' ? (
          <div className="banner">{t('options.provider.mock_notice')}</div>
        ) : settings.provider === 'google' ? (
          <div className="banner">{t('options.provider.free_notice')}</div>
        ) : (
          <>
            <Field
              label={t('options.model.api_key')}
              hint={
                meta.keyUrl
                  ? <div className="provider-key-action"><ExternalAction href={meta.keyUrl}>{t('options.model.get_key')}</ExternalAction></div>
                  : t('options.model.api_key_hint_optional')
              }
            >
              <input
                type="password"
                value={config.apiKey}
                placeholder={
                  meta.requiresKey
                    ? t('options.model.placeholder_required')
                    : t('options.model.placeholder_optional')
                }
                onChange={(event) => patchProvider({ apiKey: event.target.value })}
                autoComplete="off"
              />
            </Field>

            {/* This is a multi-control group, not a label wrapping the fetch button. */}
            <div className="field" role="group" aria-label={t('options.model.model')}>
              <span className="field-label">{t('options.model.model')}</span>
              <ModelPicker key={meta.id} provider={settings.provider} config={config} value={config.model} defaultModel={meta.defaultModel} suggestions={meta.modelSuggestions} onChange={(model) => patchProvider({ model })} />
              <div className="field-hint">{
                config.model.trim()
                  ? t('options.model.hint_active', { value: config.model.trim() })
                  : t('options.model.hint_default', {
                      value: meta.defaultModel || t('options.model.manual_required'),
                    })
              }</div>
            </div>

            <Advanced count={Number(Boolean(config.baseUrl.trim())) + Number(settings.thinkingLevel !== DEFAULT_SETTINGS.thinkingLevel)}>
            <Field
              label={t('options.model.base_url')}
              hint={
                config.baseUrl.trim()
                  ? t('options.model.base_url_hint_active', { value: config.baseUrl.trim() })
                  : t('options.model.hint_default', {
                      value: meta.defaultBaseUrl || t('options.model.manual_required'),
                    })
              }
            >
              <input
                type="text"
                value={config.baseUrl}
                placeholder={meta.defaultBaseUrl}
                onChange={(event) => patchProvider({ baseUrl: event.target.value })}
              />
            </Field>

            {/*
              思考深度放在模型这一节，紧挨着模型选择。
              它和「选哪个模型」是同一个问题的两面：一个决定谁来答，一个决定它想多久。
            */}
            <Field label={t('options.model.thinking')} hint={t('options.model.thinking.hint')}>
              <SegmentedControl
                value={settings.thinkingLevel}
                options={[
                  { value: 'off', label: t('options.model.thinking.off') },
                  { value: 'low', label: t('options.model.thinking.low') },
                  { value: 'high', label: t('options.model.thinking.high') },
                ]}
                onChange={(next) => void update({ thinkingLevel: next })}
              />
            </Field>
            </Advanced>
          </>
        )}
      </section>
      ) : null}

      {category === 'reading' ? (
      <section className="card section-card reading-settings">
        <div className="section-title">{t('options.layout.theme')}</div>
        <EditionPicker value={edition} onChange={next => void changeEdition(next)} />
        <div className="section-title">{t('options.layout.reading')}</div>

        <div className="row-between">
          <div>
            <div style={{ fontWeight: 600 }}>{t('options.reading.enable')}</div>
            <div className="faint">{t('options.reading.enable.hint')}</div>
          </div>
          <Toggle
            checked={settings.enabled}
            onChange={(next) => void update({ enabled: next })}
            label={t('options.reading.enable')}
          />
        </div>

        <Field label={t('options.reading.trigger')}>
          <SegmentedControl
            value={settings.triggerMode}
            options={[
              { value: 'button', label: t('options.reading.trigger.button') },
              { value: 'auto', label: t('options.reading.trigger.auto') },
              { value: 'hotkey', label: t('options.reading.trigger.hotkey') },
            ]}
            onChange={(next) => void update({ triggerMode: next })}
          />
        </Field>

        <Field
          label={t('options.reading.target_language')}
          hint={t('options.reading.target_language.hint')}
        >
          <Select
            value={settings.targetLanguage}
            label={t('options.reading.target_language')}
            options={TARGET_LANGUAGES.map((item) => ({
              value: item.code,
              label: t(item.labelKey),
            }))}
            onChange={(next) => void update({ targetLanguage: next })}
          />
        </Field>

        <Field
          label={t('options.reading.display_mode')}
          hint={t('options.reading.display_mode.hint')}
        >
          <SegmentedControl
            value={settings.translationMode}
            options={[
              { value: 'bilingual', label: t('popup.display_mode.bilingual') },
              { value: 'translationOnly', label: t('popup.display_mode.translation_only') },
            ]}
            onChange={(next) => void update({ translationMode: next })}
          />
        </Field>

        <Advanced count={READING_ADVANCED.filter(key => settings[key] !== DEFAULT_SETTINGS[key]).length + Number(settings.blockedHosts.length > 0)}>
        <Field
          label={t('options.reading.source_language')}
          hint={t('options.reading.source_language.hint')}
        >
          <Select
            value={settings.sourceLanguage}
            label={t('options.reading.source_language')}
            options={SOURCE_LANGUAGES.map((item) => ({
              value: item.code,
              label: t(item.labelKey),
            }))}
            onChange={(next) => void update({ sourceLanguage: next })}
          />
        </Field>

        <Field
          label={t('options.reading.input_translation_language')}
          hint={t('options.reading.input_translation_language.hint')}
        >
          <Select
            value={settings.inputTranslationTargetLanguage}
            label={t('options.reading.input_translation_language')}
            options={[
              ...[
                ...TARGET_LANGUAGES.filter((item) => item.code === 'en'),
                ...TARGET_LANGUAGES.filter((item) => item.code !== 'en'),
              ].map((item) => ({
                value: item.code,
                label:
                  t(item.labelKey) +
                  (item.code === 'en'
                    ? t('options.reading.input_translation_language.default_suffix')
                    : ''),
              })),
              {
                value: 'follow',
                label: t('options.reading.input_translation_language.follow', {
                  language: t(
                    TARGET_LANGUAGES.find((item) => item.code === settings.targetLanguage)?.labelKey ??
                      'language.target.zh_cn',
                  ),
                }),
              },
            ]}
            onChange={(next) => void update({ inputTranslationTargetLanguage: next })}
          />
        </Field>

        <div className="row-between" style={{ marginBottom: 16 }}>
          <div>
            <div style={{ fontWeight: 600 }}>{t('options.reading.auto_speak')}</div>
            <div className="faint">{t('options.reading.auto_speak.hint')}</div>
          </div>
          <Toggle
            checked={settings.autoSpeak}
            onChange={(next) => void update({ autoSpeak: next })}
            label={t('options.reading.auto_speak')}
          />
        </div>

        <div className="row-between" style={{ marginBottom: 16 }}>
          <div>
            <div style={{ fontWeight: 600 }}>{t('options.reading.english_definition')}</div>
            <div className="faint">{t('options.reading.english_definition.hint')}</div>
          </div>
          <Toggle
            checked={settings.showEnglishDefinition}
            onChange={(next) => void update({ showEnglishDefinition: next })}
            label={t('options.reading.english_definition')}
          />
        </div>

        <Field
          label={t('options.reading.max_length')}
          hint={t('options.reading.max_length.hint')}
        >
          <input
            type="number"
            min={10}
            max={400}
            value={settings.maxSelectionLength}
            onChange={(event) => void update({ maxSelectionLength: Number(event.target.value) || 120 })}
          />
        </Field>

        <Field
          label={t('options.reading.page_range')}
          hint={t('options.reading.page_range.hint')}
        >
          <SegmentedControl
            value={settings.pageTranslationRange}
            options={[
              { value: 'content' as const, label: t('options.reading.page_range.content') },
              { value: 'all' as const, label: t('options.reading.page_range.all') },
            ]}
            onChange={(next) => void update({ pageTranslationRange: next })}
          />
        </Field>

        <Field
          label={t('options.reading.concurrency')}
          hint={t('options.reading.concurrency.hint')}
        >
          <Select
            value={String(settings.pageTranslationConcurrency)}
            label={t('options.reading.concurrency')}
            options={[1, 2, 3, 4, 5, 6, 7, 8].map((count) => ({
              value: String(count),
              label:
                t('options.reading.concurrency.value', { count }) +
                (count === 3 ? t('options.reading.concurrency.default_suffix') : ''),
            }))}
            onChange={(next) => void update({ pageTranslationConcurrency: Number(next) })}
          />
        </Field>

        <Field
          label={t('popup.paragraph.title')}
          hint={t('options.reading.paragraph.hint')}
        >
          <Select
            value={settings.paragraphTriggerKey}
            label={t('popup.paragraph.aria')}
            options={[
              { value: 'backtick', label: t('options.reading.paragraph.backtick') },
              {
                value: 'alt',
                label: t('options.reading.paragraph.hold', { key: IS_MAC ? 'Option' : 'Alt' }),
              },
              {
                value: 'ctrl',
                label: t('options.reading.paragraph.hold', { key: IS_MAC ? 'Command' : 'Ctrl' }),
              },
              { value: 'shift', label: t('options.reading.paragraph.hold', { key: 'Shift' }) },
              { value: 'off', label: t('common.off') },
            ]}
            onChange={(next) => void update({ paragraphTriggerKey: next })}
          />
        </Field>

        <Field
          label={t('options.reading.examples')}
          hint={t('options.reading.examples.hint')}
        >
          <Select
            value={String(settings.exampleCount)}
            label={t('options.reading.examples')}
            options={[
              { value: '0', label: t('options.reading.examples.none') },
              ...[1, 2, 3, 4, 5, 6].map((count) => ({
                value: String(count),
                // 英文的 1 不能跟着复数走，所以单数单独一条键。
                label:
                  (count === 1
                    ? t('options.reading.examples.count_one')
                    : t('options.reading.examples.count', { count })) +
                  (count === 3 ? t('options.reading.examples.default_suffix') : ''),
              })),
            ]}
            onChange={(next) => void update({ exampleCount: Number(next) })}
          />
        </Field>

        <Field
          label={t('options.reading.cache_ttl')}
          hint={t('options.reading.cache_ttl.hint')}
        >
          <input
            type="number"
            min={0}
            max={720}
            value={settings.cacheTtlHours}
            onChange={(event) => void update({ cacheTtlHours: Number(event.target.value) || 0 })}
          />
        </Field>

        {settings.blockedHosts.length > 0 ? (
          <Field label={t('options.reading.blocked')}>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {settings.blockedHosts.map((host) => (
                <button
                  key={host}
                  className="chip"
                  onClick={() =>
                    void update({ blockedHosts: settings.blockedHosts.filter((item) => item !== host) })
                  }
                  title={t('options.reading.blocked.restore')}
                >
                  {host} <CloseIcon size={12} />
                </button>
              ))}
            </div>
          </Field>
        ) : null}
        </Advanced>
      </section>
      ) : null}

      {category === 'video' ? <VideoSection settings={settings} update={update} /> : null}

      {category === 'fanfan' ? <FanfanSection settings={settings} update={update} /> : null}

      {category === 'review' ? <ReviewSection settings={settings} update={update} /> : null}

      </>}
      <div className="faint" style={{ textAlign: 'center' }}>
        {t('options.footer', { name: t('app.name') })}
      </div>
      </main>
      {!needsDirectory && <aside className="settings-preview" data-category={category}>
        {category === 'model' && <>
          <div className="row-between">
            <strong>{t('options.preview.test')}</strong>
            <button className="btn btn-primary" onClick={() => void runTest()} disabled={test.kind === 'running'}>
              {test.kind === 'running' ? t('options.test.running') : t('options.test.run')}
            </button>
          </div>
          <div className="preview-paper" aria-live="polite">
            <span className="faint">{providerLabel(meta)} · {config.model.trim() || meta.defaultModel || t('options.test.official_sdk')}</span>
            <div className="preview-lookup">
              <div className="preview-lemma"><strong>{test.kind === 'ok' ? test.word : quote.word}</strong></div>
              <div className="faint">{t('options.test.quote', {
                text: quote.text, author: 'authorKey' in quote ? t(quote.authorKey) : quote.author,
              })}</div>
              {test.kind === 'idle' && <span className="faint">{t('options.preview.tip')}</span>}
              {test.kind === 'ok' && <div className="ff-context-note">{t('options.test.meaning', { word: test.word, meaning: test.contextMeaning })}</div>}
            </div>
            {test.kind === 'ok' && <div className="banner banner-success">{t('options.test.ok', { model: test.model })}</div>}
            {test.kind === 'fail' && <div className="banner banner-danger">{test.message}</div>}
          </div>
        </>}
        {(category === 'reading' || category === 'fanfan') && <ReadingPreview settings={settings} />}
        {category === 'video' && <VideoPreview settings={settings} />}
        {category === 'review' && <ReviewPreview settings={settings} />}
        {category === 'configuration' && <ShortcutSection shortcuts={shortcuts} />}
      </aside>}
      </div>
      {toast ? <div className="toast-fixed" role="status" aria-live="polite">{toast}</div> : null}
    </div>
  )
}

function Chevron() {
  return <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
    <path d="m4 2 4 4-4 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

function Advanced({ count, children }: { count: number; children: ReactNode }) {
  const { t } = useI18n()
  return (
    <details className="advanced ff-accordion">
      <summary>
        <Chevron />{t('options.advanced')}
        <small>{count ? t('options.layout.modified', { count }) : t('options.layout.defaults')}</small>
      </summary>
      <div className="advanced-body">{children}</div>
    </details>
  )
}
