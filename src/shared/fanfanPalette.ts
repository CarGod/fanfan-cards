import type { paletteMessages } from './paletteMessages.ts'

/**
 * 翻翻模式的六套常规及冬季限定高亮主题。
 *
 * 这份表同时供设置页预览和宿主网页上的 CSS Custom Highlight 使用，是生产色值的
 * 唯一来源。高亮伪元素不能可靠读取扩展自己的 CSS variables，所以最终仍会把这里的
 * rgba 实值写进注入样式；但不再维护另一份手写 CSS 常量。
 */

export const FANFAN_PALETTE_IDS = [
  'warmField',
  'mintForest',
  'ultramarineNote',
  'cherryCloud',
  'tundraBreeze',
  'mistStudy',
  'winterPine',
] as const

export type FanfanPaletteId = (typeof FANFAN_PALETTE_IDS)[number]
export type FanfanBackdrop = 'light' | 'dark'
export type FanfanPaletteColors = readonly [string, string, string, string]

export const DEFAULT_FANFAN_PALETTE: FanfanPaletteId = 'warmField'

export interface FanfanPaletteDefinition {
  id: FanfanPaletteId
  labelKey: Exclude<keyof typeof paletteMessages, `${string}.summary`>
  summaryKey: Extract<keyof typeof paletteMessages, `${string}.summary`>
  seasonalEdition?: 'christmas'
  light: FanfanPaletteColors
  dark: FanfanPaletteColors
}

const WARM_FIELD: FanfanPaletteDefinition = {
  id: 'warmField',
  labelKey: 'fanfan.palette.warm_field',
  summaryKey: 'fanfan.palette.warm_field.summary',
  light: [
    'rgba(216, 78, 30, 0.19)',
    'rgba(204, 118, 24, 0.16)',
    'rgba(168, 132, 46, 0.13)',
    'rgba(130, 116, 98, 0.09)',
  ],
  dark: [
    'rgba(242, 112, 58, 0.25)',
    'rgba(240, 172, 68, 0.19)',
    'rgba(214, 186, 96, 0.14)',
    'rgba(176, 164, 148, 0.10)',
  ],
}

export const FANFAN_PALETTES: Readonly<Record<FanfanPaletteId, FanfanPaletteDefinition>> = {
  warmField: WARM_FIELD,
  mintForest: {
    id: 'mintForest',
    labelKey: 'fanfan.palette.mint_forest',
    summaryKey: 'fanfan.palette.mint_forest.summary',
    light: [
      'rgba(15, 118, 104, 0.18)',
      'rgba(28, 128, 108, 0.15)',
      'rgba(62, 126, 98, 0.12)',
      'rgba(112, 124, 116, 0.09)',
    ],
    dark: [
      'rgba(66, 211, 186, 0.22)',
      'rgba(78, 198, 166, 0.17)',
      'rgba(112, 188, 156, 0.13)',
      'rgba(156, 176, 166, 0.09)',
    ],
  },
  ultramarineNote: {
    id: 'ultramarineNote',
    labelKey: 'fanfan.palette.ultramarine_note',
    summaryKey: 'fanfan.palette.ultramarine_note.summary',
    light: [
      'rgba(47, 86, 176, 0.18)',
      'rgba(54, 106, 182, 0.15)',
      'rgba(72, 118, 172, 0.12)',
      'rgba(110, 120, 138, 0.09)',
    ],
    dark: [
      'rgba(110, 156, 245, 0.25)',
      'rgba(118, 172, 238, 0.19)',
      'rgba(134, 178, 224, 0.14)',
      'rgba(164, 178, 198, 0.10)',
    ],
  },
  cherryCloud: {
    id: 'cherryCloud',
    labelKey: 'fanfan.palette.cherry_cloud',
    summaryKey: 'fanfan.palette.cherry_cloud.summary',
    light: [
      'rgba(196, 58, 48, 0.17)',
      'rgba(192, 86, 68, 0.14)',
      'rgba(172, 104, 92, 0.12)',
      'rgba(132, 112, 108, 0.09)',
    ],
    dark: [
      'rgba(244, 116, 108, 0.25)',
      'rgba(236, 138, 128, 0.19)',
      'rgba(216, 154, 148, 0.14)',
      'rgba(186, 166, 164, 0.10)',
    ],
  },
  tundraBreeze: {
    id: 'tundraBreeze',
    labelKey: 'fanfan.palette.tundra_breeze',
    summaryKey: 'fanfan.palette.tundra_breeze.summary',
    light: [
      'rgba(81, 110, 29, 0.20)',
      'rgba(96, 126, 52, 0.16)',
      'rgba(111, 133, 71, 0.13)',
      'rgba(119, 126, 102, 0.09)',
    ],
    dark: [
      'rgba(170, 205, 74, 0.21)',
      'rgba(174, 186, 87, 0.19)',
      'rgba(174, 181, 120, 0.14)',
      'rgba(170, 172, 156, 0.10)',
    ],
  },
  mistStudy: {
    id: 'mistStudy',
    labelKey: 'fanfan.palette.mist_study',
    summaryKey: 'fanfan.palette.mist_study.summary',
    light: [
      'rgba(64, 65, 66, 0.17)',
      'rgba(75, 90, 105, 0.14)',
      'rgba(86, 99, 111, 0.11)',
      'rgba(100, 98, 95, 0.085)',
    ],
    dark: [
      'rgba(202, 202, 199, 0.20)',
      'rgba(189, 189, 191, 0.17)',
      'rgba(177, 180, 184, 0.13)',
      'rgba(167, 166, 164, 0.09)',
    ],
  },
  winterPine: {
    id: 'winterPine',
    labelKey: 'fanfan.palette.winter_pine',
    summaryKey: 'fanfan.palette.winter_pine.summary',
    seasonalEdition: 'christmas',
    light: [
      'rgba(184, 51, 42, 0.17)',
      'rgba(194, 133, 43, 0.17)',
      'rgba(31, 94, 73, 0.15)',
      'rgba(104, 124, 114, 0.10)',
    ],
    dark: [
      'rgba(226, 98, 88, 0.25)',
      'rgba(229, 169, 78, 0.21)',
      'rgba(67, 181, 141, 0.18)',
      'rgba(148, 170, 160, 0.11)',
    ],
  },
}

export const FANFAN_PALETTE_LIST: readonly FanfanPaletteDefinition[] =
  FANFAN_PALETTE_IDS.map((id) => FANFAN_PALETTES[id])

export function isFanfanPaletteId(value: unknown): value is FanfanPaletteId {
  return typeof value === 'string' && FANFAN_PALETTE_IDS.some((id) => id === value)
}

/** `warmBlue` 只存在于未发布过的设计实现中；在 v8 内直接折叠，不制造新迁移版本。 */
export function coerceFanfanPaletteId(value: unknown): FanfanPaletteId {
  if (value === 'glacierBay' || value === 'wisteria' + 'Nocturne') return 'ultramarineNote'
  if (value === 'warmBlue') return 'warmField'
  return isFanfanPaletteId(value) ? value : DEFAULT_FANFAN_PALETTE
}

export function fanfanPaletteColors(
  palette: FanfanPaletteId,
  backdrop: FanfanBackdrop,
): FanfanPaletteColors {
  return FANFAN_PALETTES[palette][backdrop]
}

/** A 1.5px dot needs more pigment than a full wash over the same glyph. */
export function underlineInk(color: string, level: number): string {
  return color.replace(/, [\d.]+\)$/, `, ${(0.92 - level * 0.14).toFixed(2)})`)
}
