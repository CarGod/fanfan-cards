/** A live tab can retain a previous extension build's stylesheet after an update. */
export function installStyles(id: string, css: string, signature: string): void {
  const existing = document.getElementById(id)
  if (existing) {
    // Leave publisher elements alone even if their id happens to collide.
    if (existing instanceof HTMLStyleElement && existing.textContent.includes(signature)
      && existing.textContent !== css) existing.textContent = css
    return
  }
  const style = document.createElement('style')
  style.id = id
  style.textContent = css
  document.head?.appendChild(style)
}
