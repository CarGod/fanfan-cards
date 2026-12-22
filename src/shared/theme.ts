import type { Settings } from '@/types/settings.ts'

export type ThemeEdition = Settings['themeEdition']

export function isChristmasSeason(now = new Date()): boolean {
  const month = now.getMonth()
  return (month === 11 && now.getDate() >= 15) || (month === 0 && now.getDate() <= 5)
}

export function editionPatch(settings: Settings, themeEdition: ThemeEdition): Partial<Settings> {
  if (themeEdition === settings.themeEdition) return {}
  const palette = themeEdition === 'christmas'
    ? { previousFanfanPalette: settings.fanfanPalette, fanfanPalette: 'winterPine' as const }
    : { fanfanPalette: settings.previousFanfanPalette }
  return { themeEdition, christmasPromptDismissed: true, ...palette }
}

export function applyEdition(edition: ThemeEdition) {
  const root = document.documentElement
  if (root.dataset.edition === edition) return
  // Skip hover-color transitions for this paint only, including storage-driven changes.
  if (root.dataset.edition && typeof requestAnimationFrame === 'function') {
    root.dataset.switchingEdition = ''
    requestAnimationFrame(() => requestAnimationFrame(() => { delete root.dataset.switchingEdition }))
  }
  root.dataset.edition = edition
}
