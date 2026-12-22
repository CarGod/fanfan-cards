import { conformLineShape, isRedundantTranslation, repairOmissions, shouldTranslateText } from '@/shared/language.ts'
import { isContaminatedTranslation } from '@/shared/translationGuard.ts'
import { textFromNodes, visitPageText, type TranslationUnit, type WalkOptions } from './walker.ts'
import type { FillResult } from './slot.ts'

export const ORIGINAL_TEXT_ATTR = 'data-ara-original'

export interface InPlaceCollectOptions extends WalkOptions {
  /** Keep original text in `title` (if absent) and `data-ara-original` for compact bilingual mode. */
  preserveOriginalTooltip?: boolean
}

export interface TextUnit extends TranslationUnit {
  node: Text
  original: string
  applied?: string
  preserveOriginalTooltip?: boolean
}

interface TooltipSnapshot {
  units: Map<Text, string>
  hadTitle: boolean
  prevTitle: string | null
  prevOriginal: string | null
}

/** A run owns only the character data it last wrote. Framework updates take precedence. */
export class InPlaceText {
  private units = new Map<Text, TextUnit>()
  private tooltips = new Map<Element, TooltipSnapshot>()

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
      !unit.element.closest('[contenteditable]:not([contenteditable="false"]), [translate="no"], .notranslate')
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
    if (unit.preserveOriginalTooltip) this.attachTooltip(unit)
    return shaped === null ? 'line-shape-lost' : 'filled'
  }

  restore(): void {
    for (const unit of this.units.values()) this.release(unit)
  }

  private attachTooltip(unit: TextUnit): void {
    let snapshot = this.tooltips.get(unit.element)
    if (!snapshot) {
      snapshot = {
        units: new Map(),
        hadTitle: unit.element.hasAttribute('title'),
        prevTitle: unit.element.getAttribute('title'),
        prevOriginal: unit.element.getAttribute(ORIGINAL_TEXT_ATTR),
      }
      this.tooltips.set(unit.element, snapshot)
    }
    snapshot.units.set(unit.node, unit.text)
    const combined = [...snapshot.units.values()].join(' ')
    unit.element.setAttribute(ORIGINAL_TEXT_ATTR, combined)
    if (!snapshot.hadTitle) unit.element.setAttribute('title', combined)
  }

  private detachTooltip(unit: TextUnit): void {
    const snapshot = this.tooltips.get(unit.element)
    if (!snapshot || !snapshot.units.delete(unit.node)) return
    if (snapshot.units.size > 0) {
      const combined = [...snapshot.units.values()].join(' ')
      unit.element.setAttribute(ORIGINAL_TEXT_ATTR, combined)
      if (!snapshot.hadTitle) unit.element.setAttribute('title', combined)
      return
    }
    if (snapshot.hadTitle) unit.element.setAttribute('title', snapshot.prevTitle ?? '')
    else unit.element.removeAttribute('title')
    if (snapshot.prevOriginal !== null) unit.element.setAttribute(ORIGINAL_TEXT_ATTR, snapshot.prevOriginal)
    else unit.element.removeAttribute(ORIGINAL_TEXT_ATTR)
    this.tooltips.delete(unit.element)
  }

  private release(unit: TextUnit): void {
    if (unit.applied !== undefined && unit.node.data === unit.applied) unit.node.data = unit.original
    this.detachTooltip(unit)
    this.units.delete(unit.node)
  }
}
