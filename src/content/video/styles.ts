import { installStyles } from '../dom/installStyles.ts'
import { OVERLAY_CLASS } from './subtitleOverlay.ts'
import { BUTTON_CLASS, PANEL_CLASS } from './controlButton.ts'
import { CHIP_CLASS, HOST_CLASS } from './generic.ts'
import { HIDE_NATIVE_ATTR, NATIVE_SUBTITLE_SELECTOR } from './bilibili.ts'
import { LINE_CLASS, PICK_BOX_CLASS, PICK_HINT_CLASS } from './domSubtitles.ts'

/**
 * 播放器上那一层的样式。
 *
 * 和整页翻译的样式一样，这些不能待在 shadow root 里——字幕层和按钮都长在 YouTube
 * 自己的 DOM 里（全屏、剧场模式、迷你播放器都靠它定位）。所以规则全部锚在我们自己的
 * 类名上，不碰播放器的任何选择器，只有一个例外：开着我们字幕的时候要把原生字幕藏起来，
 * 否则屏幕下方会有两层字。
 */
const STYLE_ID = 'fanfan-video-subtitle-style'

const CSS = `
.${OVERLAY_CLASS} {
  position: absolute;
  left: 0;
  right: 0;
  /* 控制栏收起时贴得低一些；下面那条规则在控制栏露出来时把它抬上去。 */
  bottom: 6%;
  z-index: 30;
  padding: 0 6%;
  box-sizing: border-box;
  text-align: center;
  pointer-events: none;
  font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  line-height: 1.35;
  transition: bottom 120ms ease-out;
}

/*
 * 控制栏一露出来就顶着字幕。YouTube 自己也是这么让位的，
 * 不跟着让，读者拖进度条的时候正好挡住他要看的那一行。
 */
#movie_player:not(.ytp-autohide) .${OVERLAY_CLASS} {
  bottom: 14%;
}

.fanfan-video-subtitle-capsule,
.${LINE_CLASS} > span {
  display: inline-flex;
  box-sizing: border-box;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  max-width: min(86%, 780px);
  padding: 8px 18px 9px;
  border-radius: 13px;
  background: rgba(16, 15, 14, var(--ff-subtitle-alpha, 0.72));
  backdrop-filter: blur(12px) saturate(125%);
  box-shadow: 0 8px 24px rgba(0,0,0,.34), inset 0 .5px 0 rgba(255,255,255,.16);
  text-shadow: 0 1px 2px rgba(0,0,0,.55);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.${OVERLAY_CLASS}-source {
  color: rgba(245, 240, 234, 0.80);
  font-weight: 450;
  line-height: 1.38;
  letter-spacing: .01em;
}

.${OVERLAY_CLASS}-translation, .${LINE_CLASS} > span {
  color: #fff;
  line-height: 1.42;
  font-weight: 600;
}

.${OVERLAY_CLASS}[data-bare="true"] .fanfan-video-subtitle-capsule {
  background: transparent;
  backdrop-filter: none;
  box-shadow: none;
  text-shadow: 0 1px 2px #000, 0 0 5px #000;
  -webkit-text-stroke: 1.5px rgba(0,0,0,.65);
  paint-order: stroke fill;
}

/*
 * 通用视频：宿主是一个跟着 <video> 走的 fixed 盒子，字幕层和按钮都在它里面。
 * 宿主本身不吃鼠标，只有按钮吃。
 */
.${HOST_CLASS} {
  position: fixed;
  z-index: 2147483000;
  pointer-events: none;
  overflow: hidden;
}
.${HOST_CLASS} .${OVERLAY_CLASS} {
  bottom: 9%;
}
.${CHIP_CLASS} {
  position: absolute;
  top: 10px;
  right: 10px;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 11px;
  border: 0;
  border-radius: 999px;
  background: rgba(8, 8, 8, 0.74);
  color: #fff;
  font: 600 12px/1 "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  letter-spacing: 0.02em;
  cursor: pointer;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 150ms ease-out;
}
.${HOST_CLASS}[data-show="true"] .${CHIP_CLASS} {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}
.${CHIP_CLASS}[data-status="on"] {
  background: #d44418;
}
.${CHIP_CLASS}[data-status="loading"] {
  background: #9a5800;
}
.${CHIP_CLASS}[data-status="error"] {
  background: #c4322b;
}

/* B 站：我们的双语层开着时，把它自己画的那行字幕收起来，免得三行叠在一起。 */
html[${HIDE_NATIVE_ATTR}] ${NATIVE_SUBTITLE_SELECTOR} {
  visibility: hidden !important;
}

/* 自己画字幕的播放器：贴在原字幕下面的那一行译文。 */
.${LINE_CLASS} {
  position: fixed;
  z-index: 2147483000;
  pointer-events: none;
  transform: translateX(-50%);
  text-align: center;
  line-height: 1.35;
  font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
}
/* 选字幕区域时的框和提示。 */
.${PICK_BOX_CLASS} {
  position: fixed;
  z-index: 2147483001;
  pointer-events: none;
  border: 2px solid #d44418;
  border-radius: 4px;
  background: rgba(212, 68, 24, 0.12);
  box-sizing: border-box;
}
.${PICK_HINT_CLASS} {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483002;
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(8, 8, 8, 0.88);
  color: #fff;
  font: 500 13px/1.4 "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  pointer-events: none;
}

/* 我们在画字幕的时候，原生字幕必须让位，否则下方会叠两层字。 */
#movie_player[data-fanfan-subtitles="on"] .ytp-caption-window-container {
  display: none !important;
}

/*
 * 按钮自己的盒子必须写死。
 *
 * ytp-button 本身不带宽度，YouTube 的原生按钮靠各自的图标撑开；而我们的 svg 是
 * width: 100%——宽度取决于按钮，按钮的宽度又取决于内容，这个循环的结果是塌成零宽，
 * 表现出来就是「按钮位置错乱」。48px 是控制栏里所有原生按钮的宽度。
 */
.${BUTTON_CLASS} {
  appearance: none;
  background: transparent;
  border: 0;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 48px;
  height: 100%;
  padding: 0;
  /*
   * 行盒是这个按钮唯一会跑偏的地方：任何空白文本节点都会在图标下面撑出一行，
   * 把图标顶离垂直中心。归零之后，居中完全交给上面的 flex。
   */
  line-height: 0;
  font-size: 0;
  vertical-align: top;
}

/*
 * 图标高度跟着控制栏走，宽度由 viewBox 的比例自己算。
 *
 * 42% 是对着旁边的 CC、齿轮量出来的——它们在 48px 的按钮里大约 20px 高。
 * 用比例而不是写死 px，是为了全屏时控制栏变高，图标跟着变大。
 */
.${BUTTON_CLASS} svg {
  display: block;
  width: auto;
  height: 42%;
  color: #fff;
  opacity: 0.85;
  transition: opacity 120ms ease-out, color 120ms ease-out;
}

.${BUTTON_CLASS}:hover svg {
  opacity: 1;
}

/*
 * 只有字幕真的在屏幕上时，按钮才是橙的。
 *
 * 「开关开着」和「字幕在显示」是两件事，而且恰恰在广告播放、字幕还没取到的时候分开。
 * 图标要是那时候就亮着，它就在说谎，读者只会觉得功能坏了。
 */
.${BUTTON_CLASS}[data-status="on"] svg {
  color: #f26b3a;
  opacity: 1;
}

/* 正在准备：橙色但呼吸着，说明「在动，还没好」。 */
.${BUTTON_CLASS}[data-status="loading"] svg {
  color: #f26b3a;
  animation: fanfan-subtitle-pulse 1.4s ease-in-out infinite;
}

/* 出错：不亮，也不假装。 */
.${BUTTON_CLASS}[data-status="error"] svg {
  color: #ffb4a0;
  opacity: 0.7;
}

@keyframes fanfan-subtitle-pulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}

.${PANEL_CLASS} {
  position: absolute;
  right: 12px;
  bottom: 58px;
  /* 控制栏大约在 60，面板必须压在它上面，否则点不到。 */
  z-index: 72;
  width: min(272px, calc(100% - 24px));
  padding: 12px 14px;
  box-sizing: border-box;
  border-radius: 14px;
  border: 1px solid rgba(255,255,255,.10);
  background: rgba(22, 20, 18, 0.92);
  backdrop-filter: blur(16px) saturate(140%);
  color: #f2ede6;
  font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.5;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.45);
  cursor: default;
}

.${PANEL_CLASS}[hidden] {
  display: none;
}

.${PANEL_CLASS}-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 30px;
}

.${PANEL_CLASS}-row + .${PANEL_CLASS}-row {
  margin-top: 4px;
}

.${PANEL_CLASS}-toggle {
  position: relative;
  flex: none;
  width: 34px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.24);
  cursor: pointer;
  transition: background 120ms ease-out;
}

.${PANEL_CLASS}-toggle[data-on="true"] {
  background: #d44418;
}

.${PANEL_CLASS}-toggle::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  transition: transform 120ms ease-out;
}

.${PANEL_CLASS}-toggle[data-on="true"]::after {
  transform: translateX(14px);
}

.${PANEL_CLASS}-segmented {
  display: flex;
  flex: none;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.12);
  padding: 2px;
  gap: 2px;
}

.${PANEL_CLASS}-segmented button {
  border: 0;
  border-radius: 5px;
  padding: 3px 8px;
  background: transparent;
  color: rgba(255, 255, 255, 0.72);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
}

/*
 * 选中态用白底黑字，不用品牌橙。
 *
 * 橙底 2.85:1，在一个随时会被视频画面反光干扰的小控件上不够。这里让位给可读性。
 */
.${PANEL_CLASS}-segmented button[data-active="true"] {
  background: #f2ede6;
  color: #161311;
  font-weight: 600;
}

.${BUTTON_CLASS}, .${CHIP_CLASS}, .${PANEL_CLASS} button {
  outline: none !important;
}
.${PANEL_CLASS} button:focus-visible {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.${PANEL_CLASS}-toggle:focus-visible { box-shadow: inset 0 0 0 1px white; }
.${PANEL_CLASS}-language { position: relative; }
.${PANEL_CLASS}-language button {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  color: #f2ede6;
  background: rgba(255,255,255,.10);
  border: 1px solid rgba(255,255,255,.16);
  border-radius: 8px;
  padding: 4px 10px;
  font: 600 12px/1.4 system-ui, sans-serif;
  white-space: nowrap;
}
.${PANEL_CLASS}-language [aria-haspopup]::after {
  content: "";
  width: 12px;
  height: 12px;
  background: currentColor;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='m2 4 4 4 4-4' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E") center/contain no-repeat;
}
.${PANEL_CLASS}-language [aria-expanded="true"]::after { transform: rotate(180deg); }
.${PANEL_CLASS}-language [role="listbox"] {
  position: absolute;
  z-index: 2;
  right: 0;
  min-width: 128px;
  width: max-content;
  padding: 4px;
  border-radius: 10px;
  box-sizing: border-box;
  border: 1px solid rgba(255,255,255,.16);
  background: rgba(35,32,29,.98);
  box-shadow: 0 8px 24px #0006;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.${PANEL_CLASS}-language [data-drop="up"] { bottom: calc(100% + 4px); }
.${PANEL_CLASS}-language [data-drop="down"] { top: calc(100% + 4px); }
.${PANEL_CLASS}-language [hidden] { display: none; }
.${PANEL_CLASS}-language [role="option"] {
  width: 100%;
  padding: 6px 9px;
  background: transparent;
  border: 0;
}
.${PANEL_CLASS}-language [role="option"]:is(:hover, :focus-visible) {
  background: rgba(255,255,255,.12);
}
.${PANEL_CLASS}-language [aria-selected="true"] { color: #ff946b; }

.${PANEL_CLASS}-note {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.6);
  font-size: 12px;
}

.${PANEL_CLASS}-note[data-error="true"] {
  color: #ffb4a0;
}

@media (prefers-reduced-motion: reduce) {
  .${BUTTON_CLASS}[data-status="loading"] svg {
    animation: none;
    opacity: 0.7;
  }

  .${OVERLAY_CLASS},
  .${PANEL_CLASS}-toggle,
  .${PANEL_CLASS}-toggle::after {
    transition: none;
  }
}
`

export function injectVideoStyles(): void {
  installStyles(STYLE_ID, CSS, '.' + OVERLAY_CLASS)
}
