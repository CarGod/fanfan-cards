import { useState, type CSSProperties } from 'react'
import { BookmarkIcon, BrandMark, CheckIcon } from '@/components/icons.tsx'
import { useI18n } from '@/i18n/react.ts'
import { FANFAN_PALETTES, underlineInk } from '@/shared/fanfanPalette.ts'
import { CHRISTMAS_VISUALS_ENABLED, type ThemeEdition } from '@/shared/theme.ts'
import type { Settings } from '@/types/settings.ts'

const EDITIONS = [
  { id: 'default', title: 'options.layout.classic', desc: 'options.layout.classic_desc', swatches: ['#F8F6F2', '#D44418', '#FDF6EE', '#1B1917'] },
  { id: 'christmas', title: 'options.layout.winter', desc: CHRISTMAS_VISUALS_ENABLED ? 'options.layout.winter_desc' : 'options.layout.winter_pending', swatches: [
    'var(--edition-paper, var(--surface-soft))', 'var(--edition-primary, var(--text-soft))',
    'var(--edition-accent, var(--text-muted))', 'var(--edition-fold, var(--border))',
  ] },
] as const

export function EditionPicker({ value, onChange }: { value: ThemeEdition; onChange: (edition: ThemeEdition) => void }) {
  const { t } = useI18n()
  return <div className="edition-picker" role="radiogroup" aria-label={t('options.layout.theme')}>
    {EDITIONS.map(({ id, title, desc, swatches }) => (
      <button type="button" className="edition-choice" data-choice={id} key={id}
        role="radio" aria-checked={id === value} tabIndex={id === value ? 0 : -1}
        onClick={() => onChange(id)}
        onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          const next = event.key === 'Home' ? 'default' : event.key === 'End' ? 'christmas' : id === 'default' ? 'christmas' : 'default'
          event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-choice="${next}"]`)?.focus()
          onChange(next)
        }}>
        <span className="row-between">
          <BrandMark size={25} />
          {id === value ? <span className="edition-check"><CheckIcon size={12} />{t(id === 'christmas' && !CHRISTMAS_VISUALS_ENABLED ? 'options.layout.selected' : 'options.layout.active')}</span> : <i />}
        </span>
        <strong>{t(title)}</strong>
        <small>{t(desc)}</small>
        <span className="edition-swatches" aria-hidden>{swatches.map(color => <i key={color} style={{ background: color }} />)}</span>
      </button>
    ))}
  </div>
}

const LEVELS = ['fanfan.level.new', 'fanfan.level.learning', 'fanfan.level.familiar', 'fanfan.level.mastered'] as const
// Sample text is local, changing an option never sends a translation request.
const SAMPLES: Record<string, [string, string]> = {
  'zh-CN': ['优秀的设计克制而不喧宾夺主。工具应当成为读者直觉的自然延伸。', '让自己像水一样，朋友。'],
  'zh-TW': ['好的設計不喧賓奪主。工具應當是讀者直覺的自然延伸。', '朋友，要像水一樣。'],
  en: ['Good design stays in the background. Tools should feel like an extension of the reader’s intuition.', 'Be water, my friend.'],
  ja: ['良いデザインは目立たない。道具は読者の直感の自然な延長であるべきだ。', '友よ、水のようになれ。'],
  ko: ['좋은 디자인은 눈에 띄지 않는다. 도구는 독자의 직관을 자연스럽게 확장해야 한다.', '친구여, 물처럼 되어라.'],
  de: ['Gutes Design ist unaufdringlich. Werkzeuge sollten die Intuition des Lesers auf natürliche Weise erweitern.', 'Sei wie Wasser, mein Freund.'],
  fr: ['Un bon design est discret. Les outils devraient prolonger naturellement l’intuition du lecteur.', 'Sois comme l’eau, mon ami.'],
  es: ['El buen diseño es discreto. Las herramientas deben ser una extensión natural de la intuición del lector.', 'Sé como el agua, amigo mío.'],
  ru: ['Хороший дизайн ненавязчив. Инструменты должны естественно дополнять интуицию читателя.', 'Будь водой, мой друг.'],
}
const sample = (code: string) => SAMPLES[code] ?? SAMPLES.en!

export function ReadingPreview({ settings }: { settings: Settings }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(true)
  const [level, setLevel] = useState(0)
  const palette = FANFAN_PALETTES[settings.fanfanPalette]
  const wash = (i: number): CSSProperties => {
    const ink = (color: string) => settings.fanfanHighlightStyle === 'underline' ? underlineInk(color, i) : color
    return { '--wash': ink(palette.light[i]!), '--wash-night': ink(palette.dark[i]!) } as CSSProperties
  }
  const bilingual = settings.translationMode === 'bilingual'
  const word = <button className="preview-ink" type="button" style={wash(level)} aria-expanded={open}
    onClick={() => setOpen(!open)}>intuition</button>
  return <>
    <div className="row-between"><strong>{t('options.preview.title')}</strong>
      <span className="fanfan-recommended">{t(palette.labelKey)}</span>
    </div>
    <div className="preview-paper" data-style={settings.fanfanHighlightStyle}>
      <div>
        {bilingual && <div className="preview-original">Good design is unobtrusive. Tools should feel like natural extensions of the reader’s {word}.</div>}
        <div className="preview-translation" lang={settings.targetLanguage}>{sample(settings.targetLanguage)[0]}</div>
        {!bilingual && word}
      </div>
      {open && <article className="preview-lookup ff-xmas-ribbon-card">
        <div className="preview-lemma">
          <strong>intuition</strong><span>/ˌɪn.tuˈɪʃ.ən/</span><b>B2</b><BookmarkIcon filled />
        </div>
        <div className="ff-context-note">{t('options.preview.definition')}</div>
        {settings.showEnglishDefinition && <small>The ability to understand something instinctively.</small>}
      </article>}
      <div className="preview-levels">
        {LEVELS.map((key, i) => <button type="button" className="preview-ink" key={key}
          aria-pressed={level === i} style={wash(i)} onClick={() => { setLevel(i); setOpen(true) }}>{t(key)}</button>)}
      </div>
    </div>
    <span className="faint">{t('options.preview.toggle')}</span>
  </>
}

export function VideoPreview({ settings }: { settings: Settings }) {
  const { t } = useI18n()
  const alpha = settings.videoSubtitleBackground
  return <>
    <strong>{t('options.preview.title')}</strong>
    <div className="preview-film">
      <div className="preview-captions" data-clear={alpha === 0}
        style={{ fontSize: 17 * settings.videoSubtitleFontScale, backgroundColor: `rgba(16,15,14,${alpha})` }}>
        {settings.videoSubtitleMode === 'bilingual' && <span>{sample(settings.videoSubtitleSourceLanguage)[1]}</span>}
        <strong>{sample(settings.videoSubtitleTargetLanguage)[1]}</strong>
      </div>
    </div>
    <span className="faint">{t('options.video.size')} {Math.round(settings.videoSubtitleFontScale * 100)}% · {t('options.video.background')} {Math.round(alpha * 100)}%</span>
  </>
}

export function ReviewPreview({ settings }: { settings: Settings }) {
  const { t } = useI18n()
  const [flipped, setFlipped] = useState(false)
  return <>
    <div className="row-between"><strong>{t('options.preview.title')}</strong>
      <span className="fanfan-recommended">{t('options.preview.goal', { count: settings.dailyReviewGoal })}</span>
    </div>
    <button type="button" className="preview-review ff-xmas-ribbon-card" aria-pressed={flipped} onClick={() => setFlipped(!flipped)}>
      <strong>intuition</strong>
      {flipped ? <span className="ff-context-note">{t('options.preview.definition')}</span> : <span>/ˌɪn.tuˈɪʃ.ən/</span>}
      <small>{t('options.preview.flip')}</small>
    </button>
    <span className="faint">{t(`options.review.mode.${settings.reviewMode}`)} · {t(`options.review.intensity.${settings.reviewIntensity}`)}</span>
  </>
}
