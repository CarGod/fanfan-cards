import { conformLineShape, isRedundantTranslation, repairOmissions, shouldTranslateText } from '@/shared/language.ts'
import { isContaminatedTranslation } from '@/shared/translationGuard.ts'
import { textFromNodes, visitPageText, type TranslationUnit, type WalkOptions } from './walker.ts'
import { isXIdentity } from './xIdentity.ts'
import type { FillResult } from './slot.ts'

import { ORIGINAL_TEXT_ATTR, OriginalTooltip } from './originalTooltip.ts'
export { ORIGINAL_TEXT_ATTR }

export interface InPlaceCollectOptions extends WalkOptions {
  /** Keep original text in `data-ara-original` for compact bilingual mode. */
  preserveOriginalTooltip?: boolean
}

export interface TextUnit extends TranslationUnit {
  node: Text
  original: string
  applied?: string
  preserveOriginalTooltip?: boolean
}

const TRANSLATING = 'data-ara-translating'
const FLASH = 'data-ara-translated-flash'

interface Feedback {
  host: Element
  pending: Set<TextUnit>
  filled: Set<TextUnit>
  cancelFlash?: () => void
}

// Links in a tweet or paragraph share its indicator. Standalone menu items
// keep their own, so translating one label never lights up the whole nav.
function feedbackHost(element: Element): Element {
  return element.closest('[data-testid="tweetText"], p, h1, h2, h3, h4, h5, h6, [role="paragraph"]') ??
    element.closest('a, button, li, [role="link"], [role="menuitem"], [role="tab"]') ?? element
}

interface TooltipSnapshot {
  units: Map<Text, string>
  prevTitle: string | null
  prevOriginal: string | null
}

/** A run owns only the character data it last wrote. Framework updates take precedence. */
export class InPlaceText {
  private units = new Map<Text, TextUnit>()
  private tooltip: OriginalTooltip | null = null
  private tooltips = new Map<Element, TooltipSnapshot>()

  // Keep the original host even if a site moves a node before the reply.
  private feedback = new Map<Element, Feedback>()
  private byUnit = new Map<TextUnit, Feedback>()

  collect(options: InPlaceCollectOptions): TextUnit[] {
    const fresh: TextUnit[] = []
    const visible = new Set<Text>()
    visitPageText(document.body, options, (node) => {
      const previous = this.units.get(node)
      if (previous && node.parentElement === previous.element &&
        node.data === (previous.applied ?? previous.original)) {
        visible.add(node)
        return
      }
      if (previous) this.release(previous)
      const original = node.data
      if (!original.trim()) return
      const text = textFromNodes([node])
      if (text.length < 2 || !shouldTranslateText(text, options.targetLanguage ?? 'zh-CN')) return
      const unit: TextUnit = {
        element: node.parentElement!,
        node,
        original,
        text,
        ...(options.preserveOriginalTooltip ? { preserveOriginalTooltip: true } : {}),
      }
      this.units.set(node, unit)
      fresh.push(unit)
      visible.add(node)
    })
    for (const unit of this.units.values()) {
      if (!visible.has(unit.node)) this.release(unit)
    }
    return fresh
  }

  isOwnWrite(node: Text): boolean {
    return this.units.get(node)?.applied === node.data
  }

  current(unit: TextUnit): boolean {
    return this.units.get(unit.node) === unit && unit.node.isConnected &&
      unit.node.parentElement === unit.element && unit.node.data === (unit.applied ?? unit.original) &&
      !isXIdentity(unit.element) &&
      !unit.element.closest('[contenteditable]:not([contenteditable="false"]), [translate="no"], .notranslate')
  }

  beginTranslation(unit: TextUnit): void {
    if (!this.current(unit)) return
    const host = feedbackHost(unit.element)
    if (host === document.body || host === document.documentElement) return
    let state = this.feedback.get(host)
    if (state?.cancelFlash) {
      this.clearHost(state)
      state = undefined
    }
    if (!state) {
      state = { host, pending: new Set(), filled: new Set() }
      this.feedback.set(host, state)
      host.setAttribute(TRANSLATING, '1')
    }
    state.pending.add(unit)
    this.byUnit.set(unit, state)
  }

  endTranslation(unit: TextUnit): void {
    const state = this.byUnit.get(unit)
    if (!state?.pending.delete(unit)) return
    if (!state.filled.has(unit)) this.byUnit.delete(unit)
    if (state.pending.size) return

    const { host, filled } = state
    host.removeAttribute(TRANSLATING)
    if (![...filled].some(item => host.contains(item.node) && this.current(item)) ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.clearHost(state)
      return
    }

    host.setAttribute(FLASH, '1')
    const finish = (event: Event) => {
      if (event.target === host && (event as AnimationEvent).animationName === 'ara-translated-flash') {
        this.clearHost(state)
      }
    }
    host.addEventListener('animationend', finish)
    // Hidden elements and site CSS can suppress the 220ms animation entirely.
    const timer = window.setTimeout(() => this.clearHost(state), 280)
    state.cancelFlash = () => {
      window.clearTimeout(timer)
      host.removeEventListener('animationend', finish)
    }
  }

  private clearHost(state: Feedback): void {
    state.cancelFlash?.()
    state.host.removeAttribute(TRANSLATING)
    state.host.removeAttribute(FLASH)
    this.feedback.delete(state.host)
    for (const unit of state.pending) this.byUnit.delete(unit)
    for (const unit of state.filled) this.byUnit.delete(unit)
  }

  private clearFeedback(): void {
    for (const state of this.feedback.values()) this.clearHost(state)
  }

  pause(): void {
    this.clearFeedback()
    // A subsequent start must be able to rediscover unfinished text.
    for (const unit of this.units.values()) {
      if (unit.applied === undefined) this.release(unit)
    }
  }

  fill(unit: TextUnit, translation: string): FillResult {
    if (
      !this.current(unit) ||
      !translation.trim() ||
      isRedundantTranslation(unit.text, translation) ||
      isContaminatedTranslation(unit.text, translation, document.title)
    ) {
      return 'rejected'
    }
    const shaped = conformLineShape(unit.text, translation)
    const result = repairOmissions(unit.text, shaped ?? translation)
    const leading = unit.original.length - unit.original.trimStart().length
    unit.applied = unit.original.slice(0, leading) + result + unit.original.slice(unit.original.trimEnd().length)
    unit.node.data = unit.applied
    const state = this.byUnit.get(unit)
    if (state?.pending.has(unit)) state.filled.add(unit)
    if (unit.preserveOriginalTooltip) this.attachTooltip(unit)
    return shaped === null ? 'line-shape-lost' : 'filled'
  }

  restore(): void {
    this.clearFeedback()
    for (const unit of this.units.values()) this.release(unit)
  }

  private attachTooltip(unit: TextUnit): void {
    let snapshot = this.tooltips.get(unit.element)
    if (!snapshot) {
      snapshot = {
        units: new Map(),
        prevTitle: unit.element.getAttribute('title'),
        prevOriginal: unit.element.getAttribute(ORIGINAL_TEXT_ATTR),
      }
      this.tooltips.set(unit.element, snapshot)
      unit.element.removeAttribute('title')
      this.tooltip ??= new OriginalTooltip((element) => this.tooltips.has(element))
    }
    snapshot.units.set(unit.node, unit.text)
    const combined = [...snapshot.units.values()].join(' ')
    unit.element.setAttribute(ORIGINAL_TEXT_ATTR, combined)
  }

  private detachTooltip(unit: TextUnit): void {
    const snapshot = this.tooltips.get(unit.element)
    if (!snapshot || !snapshot.units.delete(unit.node)) return
    if (snapshot.units.size > 0) {
      const combined = [...snapshot.units.values()].join(' ')
      unit.element.setAttribute(ORIGINAL_TEXT_ATTR, combined)
      return
    }
    if (snapshot.prevTitle !== null && !unit.element.hasAttribute('title')) {
      unit.element.setAttribute('title', snapshot.prevTitle)
    }
    this.tooltip?.release(unit.element)
    if (snapshot.prevOriginal !== null) unit.element.setAttribute(ORIGINAL_TEXT_ATTR, snapshot.prevOriginal)
    else unit.element.removeAttribute(ORIGINAL_TEXT_ATTR)
    this.tooltips.delete(unit.element)
    if (!this.tooltips.size) {
      this.tooltip?.destroy()
      this.tooltip = null
    }
  }

  private release(unit: TextUnit): void {
    const state = this.byUnit.get(unit)
    if (state) {
      this.byUnit.delete(unit)
      state.pending.delete(unit)
      state.filled.delete(unit)
      if (!state.pending.size && (!state.filled.size || !state.cancelFlash)) this.clearHost(state)
    }
    if (unit.applied !== undefined && unit.node.data === unit.applied) unit.node.data = unit.original
    this.detachTooltip(unit)
    this.units.delete(unit.node)
  }
}
