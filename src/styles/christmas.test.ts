import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const contentAssets = ['holly-pine-corner.png', 'santa-hat-cap.png', 'snow-cap-edge.svg']
const pageAssets = [
  'christmas-tree-card.png', 'santa-hat.png', 'santa-hat-badge.png', 'snow-cap-garland.png',
  'fairy-lights-garland.svg', 'snowflakes-overlay.svg',
]

it('exposes the three shadow decorations on the content script origins only', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'))
  expect(manifest.web_accessible_resources).toHaveLength(1)
  const [{ matches, resources }] = manifest.web_accessible_resources
  expect(matches).toEqual(manifest.content_scripts[0].matches)
  expect(resources.sort()).toEqual(contentAssets.map(name => 'christmas-assets/' + name))
})

it.each([...contentAssets, ...pageAssets])('%s is a packaged transparent illustration', name => {
  const data = readFileSync('public/christmas-assets/' + name)
  if (name.endsWith('.svg')) {
    expect(data.toString()).toMatch(/^<svg\b/)
    expect(data.toString()).not.toMatch(/<script|<foreignObject|href="https?:/)
  } else {
    expect(data.toString('ascii', 1, 4)).toBe('PNG')
    expect(data[25]).toBe(6) // IHDR, truecolour + alpha
  }
})

it('freezes the light bulbs as well as the popup scenery under reduced motion', () => {
  const lights = readFileSync('public/christmas-assets/fairy-lights-garland.svg', 'utf8')
  const popup = readFileSync('src/popup/popup.css', 'utf8')
  expect(lights).toMatch(/prefers-reduced-motion: reduce[^}]+animation: none/)
  expect(popup).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*ff-snowfall-layer[^}]*ff-fairy-lights[^}]*animation: none/)
})
