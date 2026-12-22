import { installStyles } from '../dom/installStyles.ts'
import { CONTENT_HOST_ID } from '@/shared/constants.ts'
import { HOVER_CLASS } from './paragraphTranslator.ts'
import {
  SEGMENT_SOURCE_CLASS,
  TRANSLATED_MARK,
  TRANSLATION_CLASS,
} from './walker.ts'

/**
 * Styles for the injected translations.
 *
 * These are the one part of the extension that cannot live in the shadow root:
 * a translation sits inside the article's own layout and must inherit its
 * measure, font size and colour, or it reads as a foreign object stapled to the
 * page. So the rules are scoped tightly to our class, use `inherit` wherever the
 * host page should win, and are marked `!important` only where a site's
 * aggressive resets would otherwise erase them.
 */
/**
 * 仅译文模式下该藏起来的原文。
 *
 * 单独导出成常量，是为了让这条规则**可测**：它的每一个限定条件都对应一种
 * 「藏错了」的坏法，而 CSS 藏错了不会报错，只会让页面上少一块东西——
 * 恰恰是最难被发现的那类问题。
 */
export const HIDDEN_IN_TRANSLATION_ONLY =
  `[${TRANSLATED_MARK}='done']` +
  `:has(+ .${TRANSLATION_CLASS})` +
  `:not(:has([${TRANSLATED_MARK}]))`

const STYLE_ID = 'fanfan-page-translation-style'

// The highlighter measures the page when active. Otherwise the shadow host holds its tone.
const dark = `:is([data-fanfan-backdrop="dark"], :has(> #${CONTENT_HOST_ID}[data-page-tone="dark"]))`
const winter = `html:has(> #${CONTENT_HOST_ID}[data-edition="christmas"])`
const translating = '[data-ara-translating="1"]'
const flash = '[data-ara-translated-flash="1"]'
const marks = `:is(.${HOVER_CLASS}, .${TRANSLATION_CLASS}, ${translating}, ${flash})`
const active = `:is(.${TRANSLATION_CLASS}:hover, .${HOVER_CLASS} + .${TRANSLATION_CLASS})`

// Keep the 10px marker on the line endpoint, outside the text and selection.
function snowflake(stroke: string, paper: string, rim: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="11" fill="${paper}" stroke="${rim}" stroke-width="1.2"/>
    <path d="M12 2.5v19M3.8 7.25l16.4 9.5M20.2 7.25l-16.4 9.5M9 5l3 2.5L15 5M9 19l3-2.5 3 2.5"
      transform="translate(3 3) scale(.75)" stroke="${stroke}" fill="none"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

const CSS = `
.${SEGMENT_SOURCE_CLASS} { display: contents !important; }

${marks} {
  --ara-line: rgba(212, 68, 24, 0.28);
  --ara-line-active: rgba(212, 68, 24, 0.72);
  --ara-wash: rgba(220, 76, 30, 0.04);
  --ara-spark: #e26a3b;
}
html${dark} ${marks} {
  --ara-line: rgba(242, 107, 58, 0.34);
  --ara-line-active: rgba(242, 107, 58, 0.72);
  --ara-spark: #ff986f;
}
${winter} ${marks} {
  --ara-line: rgba(31, 94, 73, 0.34);
  --ara-line-active: rgba(31, 94, 73, 0.80);
  --ara-wash: rgba(31, 94, 73, 0.045);
  --ara-spark: #e5a94e;
  --ara-flake: ${snowflake('#b8332a', '#fff', '#c7d8cf')};
}
${winter}${dark} ${marks} {
  --ara-line: rgba(67, 181, 141, 0.36);
  --ara-line-active: rgba(229, 169, 78, 0.82);
  --ara-wash: rgba(67, 181, 141, 0.06);
  --ara-spark: #ffd078;
  --ara-flake: ${snowflake('#e5a94e', '#161f1c', '#394d46')};
}
${winter}:not([data-fanfan-translation-mode="translation-only"]) ${active}:not([data-ara-inline], .ara-translation-pending)::before {
  position: absolute;
  content: "";
  left: -5.5px;
  top: -4px;
  width: 10px;
  height: 10px;
  pointer-events: none;
  user-select: none;
  background: var(--ara-flake) center/contain no-repeat;
}

.${HOVER_CLASS} {
  box-shadow: inset 2px 0 var(--ara-line-active) !important;
  background-color: var(--ara-wash) !important;
  border-radius: 6px;
  cursor: pointer;
}

.${TRANSLATION_CLASS} {
  position: relative;
  display: block;
  margin: 0.38em 0 0.88em !important;
  padding: 2px 8px 2px 0.78em;
  font-family: inherit;
  font-size: 0.95em;
  line-height: 1.74;
  color: inherit;
  color: color-mix(in srgb, currentColor 86%, transparent);
  white-space: pre-wrap;
  border-left: 1.5px solid var(--ara-line) !important;
  border-radius: 0 6px 6px 0;
  transition: border-left-color 160ms cubic-bezier(.22,1,.36,1), background-color 160ms ease;
  animation: ara-translation-in 180ms cubic-bezier(.22,1,.36,1);
}
html:not([data-fanfan-translation-mode="translation-only"]) ${active} {
  border-left-color: var(--ara-line-active) !important;
  background-color: var(--ara-wash);
}

/* The host page's original blank line provides the bottom spacing here. */
.${TRANSLATION_CLASS}[data-ara-segment] {
  margin-bottom: 0 !important;
}

/*
 * 仅译文模式。
 *
 * 藏原文，而不是删原文——「关掉翻译」必须能把页面还原成我们进来之前的样子，
 * 而这一整个功能的第一条规则就是不动原文。所以这里只是一个 CSS 开关，
 * 切换是瞬时的，读者改主意不用重新翻一遍。
 *
 * 整页翻译和悬停整段翻译共用这一条规则：读者选的是「我想怎么读译文」，
 * 而这件事不会因为译文是整页来的还是单段来的就变一次。
 *
 * 两个限定条件各有各的伤疤：
 *
 * 1. :not(:has(...)) —— 自己有译文、肚子里还装着别的译文的元素不能藏。
 *    collectUnits 会让一个 li 既是一段、它的子块又各自是一段；藏掉外层，
 *    里层那几段译文会跟着一起消失。
 * 2. 只藏 done 的 —— 译文还没回来、或者被判定为「原样复读」而撤掉的段落，
 *    原文必须留着。否则读者看到的是一片空白，而那片空白正是翻译失败的地方。
 */
html[data-fanfan-translation-mode='translation-only'] ${HIDDEN_IN_TRANSLATION_ONLY} {
  display: none !important;
}

/*
 * 原文不在了，译文就是正文。
 *
 * 那根书签边线的意思是「这是我们附加的东西」——原文藏起来之后它就在说谎了，
 * 所以撤掉，字号和不透明度也还原成正文的样子。
 *
 * 间距必须自己补上：原文 display:none 之后，它的段间距一起没了，
 * 而译文在双语模式下用的是「贴着原文」的紧凑间距（上 0.38em）。不补的话，
 * 整页的段落会糊成一坨——这一条是写完才发现的，因为它在双语模式下完全看不出来。
 */
html[data-fanfan-translation-mode='translation-only']
  .${TRANSLATION_CLASS}:not([data-ara-inline]) {
  border-left: none !important;
  padding: 0;
  margin: 0 0 1em !important;
  font-size: 1em;
  color: inherit;
}

html[data-fanfan-translation-mode='translation-only'] .${TRANSLATION_CLASS}[data-ara-inline] {
  margin: 0 !important;
  color: inherit;
  font-size: 1em;
  background: transparent;
}

/*
 * 停在标出来的词上时，光标变成手形。
 *
 * 为什么不写在 ::highlight() 里：那个伪元素只认得颜色、背景和文字装饰几样属性，
 * cursor 不在其中——高亮是 Range 不是元素，没有盒子可以挂光标。所以由脚本做
 * 命中测试、在 html 上打个标记，这里只负责把光标改掉。
 *
 * 连通配选择器一起写，是因为 cursor 虽然会继承，但页面上任何一条给具体元素设了 cursor
 * 的规则都会把它挡住——而那正是「文章正文里的一个词」最常见的处境。
 * 覆盖范围看着吓人，实际只在指针**正停在那个词上**的那一刻存在。
 */
html[data-fanfan-word-hover],
html[data-fanfan-word-hover] * {
  cursor: pointer !important;
}

/*
 * 翻翻模式那几条上色规则**不在这张表里**，见 highlight/styles.ts。
 *
 * 搬走的原因是它们不再是常量：颜色跟着熟悉度走，深浅跟着**这一页量出来的底色**走，
 * 而不是跟着操作系统。原来那条 @media (prefers-color-scheme: dark) 是个安静的错——
 * 媒体查询问的是系统，chatgpt.com 在浅色系统上照样是深色页，于是浅底那层 0.16 的橙
 * 画在近黑的背景上，直接消失。
 */

@keyframes ara-translation-in {
  from { opacity: 0; transform: translateY(-3px); }
  to { opacity: 1; transform: none; }
}

.${TRANSLATION_CLASS}[data-ara-inline] {
  display: inline;
  margin: 0 0 0 0.35em !important;
  border-left: none !important;
  border-radius: 4px;
  padding: 0 .22em;
  background: var(--ara-wash);
}

/*
 * In-place text belongs to the publisher. Paint inside its existing box, in
 * a low-priority layer so a site's own artwork or animation takes precedence.
 * Animate only our percentage, never a host's opacity or background position.
 */
@property --ara-travel {
  syntax: "<percentage>";
  inherits: false;
  initial-value: 0%;
}
@keyframes ara-translating {
  from { --ara-travel: 0%; }
  to { --ara-travel: 100%; }
}
@keyframes ara-translated-flash {
  from { --ara-travel: 42%; }
  to { --ara-travel: 0%; }
}

@layer fanfan-translation {
  ${translating} {
    box-shadow: inset 0 -1px var(--ara-line);
  }
  @media (prefers-reduced-motion: no-preference) {
    ${translating} {
      animation: ara-translating 1.15s ease-in-out infinite alternate;
      /* Keep the rail breathing even when a site supplies its own background. */
      box-shadow: inset 0 -1px color-mix(in srgb, var(--ara-line-active) calc(var(--ara-travel) * .5), var(--ara-line));
      background-image:
        radial-gradient(ellipse 23% 2px at var(--ara-travel) 100%, var(--ara-spark), transparent),
        linear-gradient(to top, color-mix(in srgb, var(--ara-line) var(--ara-travel), transparent), transparent 5px);
    }
    ${flash} {
      animation: ara-translated-flash 220ms ease-out;
      box-shadow: inset 0 -1.5em 1.5em -1em color-mix(in srgb, var(--ara-line) var(--ara-travel), transparent);
    }
  }
}

.ara-translation-pending {
  min-height: 1.25em;
  animation: none;
}

.ara-translation-pending::after {
  content: '';
  display: block;
  height: 4px;
  width: min(46%, 16em);
  margin-block: .5em;
  border-radius: 999px;
  background: radial-gradient(circle, var(--ara-spark) 30%, transparent 72%) left center / 10px 8px no-repeat,
    linear-gradient(90deg, transparent, var(--ara-line-active), transparent) left center / 38% 100% no-repeat,
    var(--ara-line);
  animation: ara-shimmer 1.15s ease-in-out infinite alternate;
}

@keyframes ara-shimmer {
  from { background-position: left center; opacity: .72; }
  to { background-position: right center; opacity: 1; }
}

.${TRANSLATION_CLASS}[data-ara-inline].ara-translation-pending::after {
  display: inline-block;
  margin: 0;
  width: 4em;
  vertical-align: middle;
}

@media (prefers-reduced-motion: reduce) {
  .ara-translation-pending::after {
    background: var(--ara-line);
  }
  .${TRANSLATION_CLASS},
  .ara-translation-pending::after {
    animation: none !important;
    transition: none !important;
  }
}
`

export function injectPageStyles(): void {
  installStyles(STYLE_ID, CSS, '.' + TRANSLATION_CLASS)
}

export function removePageStyles(): void {
  document.getElementById(STYLE_ID)?.remove()
}

/**
 * 切到「仅译文」或切回「双语」。
 *
 * 记在 `<html>` 上而不是记在每一段上：切换要立刻生效在**已经翻好的**内容上，
 * 逐段改类意味着遍历整页，而读者拨一下开关期待的是瞬时。
 */
export function setTranslationMode(mode: 'bilingual' | 'translationOnly'): void {
  const root = document.documentElement
  if (mode === 'translationOnly') {
    root.setAttribute('data-fanfan-translation-mode', 'translation-only')
  } else {
    root.removeAttribute('data-fanfan-translation-mode')
  }
}
