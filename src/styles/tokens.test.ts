import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

// ---------------------------------------------------------------- contrast

function relativeLuminance(hex: string): number {
  const channel = (value: number) => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return 0.2126 * channel(r!) + 0.7152 * channel(g!) + 0.0722 * channel(b!)
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/** Every `--name: value` inside the first `{ ... }` of a block. */
function declarations(block: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const [, name, value] of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    map.set(name!, value!.trim())
  }
  return map
}

/** Resolves `var(--a)` chains down to a literal hex. */
function resolve(map: Map<string, string>, name: string, depth = 0): string {
  const value = map.get(name)
  if (value === undefined) throw new Error(`token not defined: ${name}`)
  if (depth > 8) throw new Error(`token cycle at ${name}`)
  const reference = /^var\((--[\w-]+)\)$/.exec(value)
  if (reference) return resolve(map, reference[1]!, depth + 1)
  const channels = /^rgba\(([^)]+)\)$/.exec(value)?.[1]?.split(',').map(Number)
  if (channels) {
    const surface = resolve(map, '--surface')
    const a = channels[3]!
    return '#' + channels.slice(0, 3).map((channel, i) => {
      const under = parseInt(surface.slice(1 + i * 2, 3 + i * 2), 16)
      return Math.round(channel * a + under * (1 - a)).toString(16).padStart(2, '0')
    }).join('')
  }
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`${name} is not a color: ${value}`)
  return value
}

const tokens = stripComments(read('./design-token.css')).replace(/@import[^;]+;/g, '')
const winterTokens = stripComments(read('./christmas.css'))
function theme(dark: boolean, christmas = false) {
  const map = new Map<string, string>()
  // The edition selectors outrank the base :root, with matching specificity
  // to the subsequent system / manual night selectors.
  const base = rules(tokens).filter(r => !r.selector.includes('data-theme'))
  const night = rules(tokens).filter(r => r.selector.includes('data-theme'))
  for (const rule of [...base, ...(christmas ? rules(winterTokens) : []), ...night]) {
    if (!rule.selector.includes(':host') || !rule.selector.startsWith(':root')) continue
    if (rule.selector.includes(':not') || (rule.selector.includes('data-theme') && !dark)) continue
    for (const [name, value] of declarations(rule.body)) map.set(name, value)
  }
  return map
}

const pairs: Array<[string, string, number]> = [
  ['text','bg',7], ['text','surface',7], ['text-soft','surface',7],
  ['text-muted','surface',4.5], ['primary-ink','surface',4.5],
  ['primary-ink','primary-soft',4.5], ['context-ink','context-bg',7],
  ['primary-ink','context-bg',4.5], ['control-edge','surface',3],
  ['primary-line','surface',3], ['primary-text','primary',4.5],
  ['primary-text','primary-strong',4.5],
]
for (const status of ['danger', 'warning', 'success', 'info']) {
  pairs.push([status, 'surface', 4.5], [status, status + '-soft', 4.5])
}
for (let i = 0; i < 4; i++) pairs.push([`level-${i}`, 'surface', 3])

for (const dark of [false, true]) {
  describe(`Christmas ${dark ? 'dark' : 'light'}`, () => {
    const map = theme(dark, true)
    it('uses winter colors and keeps the full primary gradient at AAA', () => {
      const expected = dark ? '#E5A94E' : '#1F5E49'
      expect(resolve(map, '--primary')).toBe(expected)
      const stops = map.get(dark ? '--night-primary-gradient' : '--primary-gradient')!.match(/#[a-f0-9]{6}/gi)!
      expect(stops).toHaveLength(2)
      for (const stop of [expected, ...stops]) {
        expect(contrast(resolve(map, '--primary-text'), stop)).toBeGreaterThanOrEqual(7)
      }
    })
    const holidayPairs: typeof pairs = [
      ...pairs, ['primary-ink','context-bg',7], ['xmas-berry','surface',4.5],
      ['xmas-gold','surface',4.5], ['xmas-pine-accent','surface',4.5],
      ['toggle-knob','xmas-pine-accent',3],
    ]
    it.each(holidayPairs)('%s on %s meets %s:1', (fg, bg, min) => {
      expect(contrast(resolve(map, '--' + fg), resolve(map, '--' + bg))).toBeGreaterThanOrEqual(min)
    })
  })
  describe(`classic ${dark ? 'dark' : 'light'}`, () => {
    const map = theme(dark)
    it('binds the correct button and guarantees contrast across its gradient', () => {
      const expected = dark ? '#F26B3A' : '#D44418'
      expect(resolve(map, '--primary')).toBe(expected)
      const stops = map.get(dark ? '--night-primary-gradient' : '--primary-gradient')!.match(/#[a-f0-9]{6}/gi)!
      expect(stops).toHaveLength(2)
      for (const stop of [expected, ...stops]) {
        expect(contrast(resolve(map, '--primary-text'), stop)).toBeGreaterThanOrEqual(4.5)
      }
    })
    it.each(pairs)('%s on %s meets %s:1', (fg, bg, min) => {
      expect(contrast(resolve(map, '--' + fg), resolve(map, '--' + bg))).toBeGreaterThanOrEqual(min)
    })
  })
}

it('applies the full dark palette to system and manual dark mode, including shadow hosts', () => {
  const blocks = rules(tokens).filter(r => r.selector.startsWith(':root') && r.selector.includes('data-theme'))
  expect(blocks).toHaveLength(2)
  expect(declarations(blocks[0]!.body)).toEqual(declarations(blocks[1]!.body))
  const seasonal = rules(winterTokens)
  expect(seasonal.every(r => r.selector.includes(':host([data-edition="christmas"]'))).toBe(true)
  expect(declarations(seasonal[1]!.body)).toEqual(declarations(seasonal[2]!.body))
  expect(tokens).not.toMatch(/--accent|--ff-violet/)
})

// -------------------------------------------------------------- stylesheet

/** Properties that paint text or a hairline, where the fill colour fails AA. */
const FILL_ONLY_VIOLATION =
  /(?:^|[;{]\s*)(color|border(?:-(?:top|right|bottom|left))?-color|outline|outline-color|fill|stroke|border(?:-(?:top|right|bottom|left))?)\s*:[^;]*var\(--primary\)/

describe('stylesheets', () => {
  for (const file of ['../components/ui.css', '../content/styles.css']) {
    it(`${file} never paints text or hairlines with --primary`, () => {
      const css = stripComments(read(file))
      const offenders = css
        .split('\n')
        .map((line, index) => [index + 1, line] as const)
        .filter(([, line]) => FILL_ONLY_VIOLATION.test(line))
        .map(([number, line]) => `${number}: ${line.trim()}`)

      expect(offenders).toEqual([])
    })

    it(`${file} has no hardcoded colours`, () => {
      const css = stripComments(read(file))
      expect(css.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([])
    })
  }
})

/**
 * Selectors that fill with the brand colour but never contain text.
 *
 * Everything else that paints `--primary` as a background must also state its
 * text colour in the same block. Inheriting it is how you end up with an orange
 * button wearing whatever colour the surrounding page happened to set — which
 * is exactly the bug this list exists to make impossible to reintroduce.
 */
const TEXTLESS_BRAND_FILLS = [
  ".toggle[data-on='true']",
  '.dot',
  '.bar-today',
  '.progress-fill',
  // 下拉里标「当前是哪一项」的那条 3px 竖杠，是个 ::before 伪元素，装不下文字。
  ".select-option[data-selected='true']::before",
]

/** Crude but sufficient: `selector { declarations }` pairs, comments stripped. */
function rules(css: string): Array<{ selector: string; body: string }> {
  const out: Array<{ selector: string; body: string }> = []
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    out.push({ selector: selector!.trim().replace(/\s+/g, ' '), body: body! })
  }
  return out
}

describe('brand fills', () => {
  for (const file of ['../components/ui.css', '../content/styles.css']) {
    it(`${file} never fills with --primary without saying what colour the text is`, () => {
      const offenders = rules(stripComments(read(file)))
        .filter(({ body }) => /background(-color)?\s*:[^;]*var\(--primary\)/.test(body))
        .filter(({ body }) => !/(^|;)\s*color\s*:/.test(body))
        .map(({ selector }) => selector)
        .filter((selector) => !TEXTLESS_BRAND_FILLS.some((allowed) => selector.includes(allowed)))

      expect(offenders).toEqual([])
    })
  }
})
