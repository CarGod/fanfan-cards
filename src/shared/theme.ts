import type { Settings } from '@/types/settings.ts'

// Keep the opt-in state independent of the replaceable seasonal artwork.
export const CHRISTMAS_VISUALS_ENABLED = false
export type ThemeEdition = Settings['themeEdition']

export function isChristmasSeason(now = new Date()): boolean {
  const month = now.getMonth()
  return (month === 11 && now.getDate() >= 15) || (month === 0 && now.getDate() <= 5)
}

export function editionPatch(settings: Settings, themeEdition: ThemeEdition): Partial<Settings> {
  if (themeEdition === settings.themeEdition) return {}
  const palette = !CHRISTMAS_VISUALS_ENABLED ? {} : themeEdition === 'christmas'
    ? { previousFanfanPalette: settings.fanfanPalette, fanfanPalette: 'winterPine' as const }
    : { fanfanPalette: settings.previousFanfanPalette }
  return { themeEdition, christmasPromptDismissed: true, ...palette }
}

export function applyEdition(edition: ThemeEdition) {
  document.documentElement.dataset.edition = edition
}
