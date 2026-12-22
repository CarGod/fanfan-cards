import { CONTENT_HOST_ID } from '@/shared/constants.ts'

export const ORIGINAL_TEXT_ATTR = 'data-ara-original'
const selector = `[${ORIGINAL_TEXT_ATTR}]`

/** One delegated listener set for every compact item. No extra tab stops or wrappers. */
export class OriginalTooltip {
  private readonly events = new AbortController()
  private timer?: ReturnType<typeof setTimeout>
  private anchor: Element | null = null
  private readonly bubble = document.createElement('span')

  constructor(private readonly owns: (element: Element) => boolean) {
    this.bubble.setAttribute('role', 'tooltip')
    this.bubble.className = 'ff-original-pill'
    this.bubble.style.cssText = `
      position: fixed; pointer-events: none; z-index: 2147483647; box-sizing: border-box;
      max-width: min(360px, calc(100vw - 16px)); overflow-wrap: anywhere;
      padding: 4px 10px; border-radius: 999px; background: rgba(25,23,21,.92);
      backdrop-filter: blur(8px); color: #f2ede6; font: 500 12px/1.5 var(--font-sans);
      box-shadow: 0 6px 18px rgba(25,23,21,.2); display: flex; align-items:center; gap:6px;
    `
    const dot = document.createElement('span')
    dot.style.cssText = 'width:5px; height:5px; border-radius:50%; flex:none; background:var(--xmas-gold-star,#f26b3a)'
    this.bubble.append(dot, document.createElement('span'))

    const options = { signal: this.events.signal, capture: true }
    document.addEventListener('mouseover', this.enter, options)
    document.addEventListener('focusin', this.enter, options)
    document.addEventListener('mouseout', this.leave, options)
    document.addEventListener('focusout', this.leave, options)
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.hide() }, options)
    window.addEventListener('scroll', this.hide, options)
    window.addEventListener('resize', this.hide, options)
    window.addEventListener('blur', this.hide, options)
  }

  private enter = (event: Event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    // A translated span often lives inside the link that receives keyboard focus.
    const focus = event.type === 'focusin'
    const anchor = target.closest(selector) ?? (focus ? target.querySelector(selector) : null)
    if (!anchor || !this.owns(anchor) || (!focus && this.anchor === anchor)) return
    this.hide()
    this.anchor = anchor
    if (focus) this.show()
    else this.timer = setTimeout(this.show, 350)
  }

  private leave = (event: MouseEvent | FocusEvent) => {
    if (event.relatedTarget instanceof Node && this.anchor?.contains(event.relatedTarget)) return
    this.hide()
  }

  private show = () => {
    const target = this.anchor
    const shadow = document.getElementById(CONTENT_HOST_ID)?.shadowRoot
    if (!target?.isConnected || !shadow || !this.owns(target)) return
    this.bubble.lastElementChild!.textContent = target.getAttribute(ORIGINAL_TEXT_ATTR)
    const rect = target.getBoundingClientRect()
    this.bubble.style.left = '0px'
    shadow.append(this.bubble)
    const { width, height } = this.bubble.getBoundingClientRect()
    const x = rect.left + (rect.width - width) / 2
    const y = rect.top - height - 6
    this.bubble.style.left = `${Math.max(8, Math.min(x, innerWidth - width - 8))}px`
    this.bubble.style.top = `${Math.max(8, Math.min(y < 8 ? rect.bottom + 6 : y, innerHeight - height - 8))}px`
  }

  private hide = () => {
    clearTimeout(this.timer)
    this.anchor = null
    this.bubble.remove()
  }

  release(target: Element): void {
    if (target === this.anchor) this.hide()
  }

  destroy(): void {
    this.hide()
    this.events.abort()
  }
}
