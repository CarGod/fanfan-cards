// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { injectPageStyles } from '../page/styles.ts'
import { injectVideoStyles } from '../video/styles.ts'

it.each([
  ['fanfan-video-subtitle-style', '.fanfan-subtitle-overlay-source', 'fanfan-video-subtitle-capsule', injectVideoStyles],
  ['fanfan-page-translation-style', '.ara-translation', '1.5px solid', injectPageStyles],
] as const)('refreshes an obsolete %s once, preserving unrelated nodes', (id, selector, expected, inject) => {
  const old = document.createElement('style')
  old.id = id
  old.textContent = '.article { margin: 0 }'
  document.head.append(old)
  try {
    inject()
    expect(old.textContent).toBe('.article { margin: 0 }')
    old.textContent = selector + ' { background: black }'
    inject()
    expect(old.textContent).toContain(expected)
    const updated = old.firstChild
    inject()
    expect(old.firstChild).toBe(updated)
    expect(document.querySelectorAll('#' + id)).toHaveLength(1)
  } finally {
    old.remove()
  }
})
