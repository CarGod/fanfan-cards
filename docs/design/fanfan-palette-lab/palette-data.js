(function exposePaletteData(global) {
  'use strict'

  const LEVELS = [
    { id: 0, name: '陌生', cue: '需要停下来处理' },
    { id: 1, name: '学习中', cue: '正在建立记忆' },
    { id: 2, name: '熟悉', cue: '轻提醒，不打断阅读' },
    { id: 3, name: '已掌握', cue: '确认存在，可选择隐藏' },
  ]

  const PALETTES = {
    warmField: {
      name: '琥珀灯影',
      tag: '推荐',
      badge: '橙金',
      summary: '朱砂橙渐退为琥珀金与浅褐，适合日常阅读。',
      light: ['rgba(216, 78, 30, 0.19)', 'rgba(204, 118, 24, 0.16)', 'rgba(168, 132, 46, 0.13)', 'rgba(130, 116, 98, 0.09)'],
      dark: ['rgba(242, 112, 58, 0.25)', 'rgba(240, 172, 68, 0.19)', 'rgba(214, 186, 96, 0.14)', 'rgba(176, 164, 148, 0.10)'],
    },
    mintForest: {
      name: '松烟青玉',
      tag: '松青',
      badge: '松青',
      summary: '松青渐入玉色，长文中依然柔和。',
      light: ['rgba(15, 118, 104, 0.18)', 'rgba(28, 128, 108, 0.15)', 'rgba(62, 126, 98, 0.12)', 'rgba(112, 124, 116, 0.09)'],
      dark: ['rgba(66, 211, 186, 0.22)', 'rgba(78, 198, 166, 0.17)', 'rgba(112, 188, 156, 0.13)', 'rgba(156, 176, 166, 0.09)'],
    },
    ultramarineNote: {
      name: '群青书签',
      tag: '群青',
      badge: '群青',
      summary: '群青渐退为钢蓝与雾灰，适合技术文档。',
      light: ['rgba(47, 86, 176, 0.18)', 'rgba(54, 106, 182, 0.15)', 'rgba(72, 118, 172, 0.12)', 'rgba(110, 120, 138, 0.09)'],
      dark: ['rgba(110, 156, 245, 0.25)', 'rgba(118, 172, 238, 0.19)', 'rgba(134, 178, 224, 0.14)', 'rgba(164, 178, 198, 0.10)'],
    },
    cherryCloud: {
      name: '赤陶批注',
      tag: '赤陶',
      badge: '赤陶',
      summary: '砖红渐退为淡陶色，适合人文随笔。',
      light: ['rgba(196, 58, 48, 0.17)', 'rgba(192, 86, 68, 0.14)', 'rgba(172, 104, 92, 0.12)', 'rgba(132, 112, 108, 0.09)'],
      dark: ['rgba(244, 116, 108, 0.25)', 'rgba(236, 138, 128, 0.19)', 'rgba(216, 154, 148, 0.14)', 'rgba(186, 166, 164, 0.10)'],
    },
    tundraBreeze: {
      name: '苔原微风',
      tag: '苔绿',
      badge: '苔绿',
      summary: '橄榄绿渐退为草木灰，适合自然读物。',
      light: ['rgba(81, 110, 29, 0.20)', 'rgba(96, 126, 52, 0.16)', 'rgba(111, 133, 71, 0.13)', 'rgba(119, 126, 102, 0.09)'],
      dark: ['rgba(170, 205, 74, 0.21)', 'rgba(174, 186, 87, 0.19)', 'rgba(174, 181, 120, 0.14)', 'rgba(170, 172, 156, 0.10)'],
    },
    mistStudy: {
      name: '雾墨书斋',
      tag: '雾墨',
      badge: '雾墨',
      summary: '灰墨逐层退淡，适合专注阅读。',
      light: ['rgba(64, 65, 66, 0.17)', 'rgba(75, 90, 105, 0.14)', 'rgba(86, 99, 111, 0.11)', 'rgba(100, 98, 95, 0.085)'],
      dark: ['rgba(202, 202, 199, 0.20)', 'rgba(189, 189, 191, 0.17)', 'rgba(177, 180, 184, 0.13)', 'rgba(167, 166, 164, 0.09)'],
    },
    winterPine: {
      name: '冬夜松烛（圣诞限定）',
      tag: '冬日',
      badge: '松烛',
      summary: '冬莓、烛金与冷杉，最后归于霜雪灰绿。',
      light: ['rgba(184, 51, 42, 0.17)', 'rgba(194, 133, 43, 0.17)', 'rgba(31, 94, 73, 0.15)', 'rgba(104, 124, 114, 0.10)'],
      dark: ['rgba(226, 98, 88, 0.25)', 'rgba(229, 169, 78, 0.21)', 'rgba(67, 181, 141, 0.18)', 'rgba(148, 170, 160, 0.11)'],
    },
  }

  const DEFAULT_CONFIG = {
    palette: 'warmField',
    backdrop: 'light',
    showMastered: true,
  }

  global.FanfanPaletteLabData = Object.freeze({
    DEFAULT_CONFIG: Object.freeze(DEFAULT_CONFIG),
    LEVELS: Object.freeze(LEVELS.map((level) => Object.freeze(level))),
    PALETTES: Object.freeze(PALETTES),
  })
})(window)
