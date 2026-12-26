import type { RenderSnapshot } from './contract.js'

let version = 0

/** Changes whenever text that was measured before may have another width. */
export function fontVersion(): number {
  return version
}

/** Forgets the widths that caches outside of a renderer keep. */
export function raiseFontVersion(): void {
  version++
}

/**
 * Calls the listener when web fonts have finished loading, with a test for
 * whether a CSS font family list names one of them.
 */
export function observeFontLoads(
  document: Document | null | undefined,
  onLoad: (names: (fontFamily: string) => boolean) => void
): () => void {
  const fonts = document?.fonts
  if (typeof fonts?.addEventListener !== 'function') return () => {}
  const update = (event: Event) => {
    const faces = (event as Partial<FontFaceSetLoadEvent>).fontfaces ?? []
    // A failed font fires the event too, without any face.
    if (faces.length === 0) return
    // Some browsers keep the quotes of the family name.
    const loaded = faces.map(({ family }) =>
      family.replace(/["']/g, '').toLowerCase()
    )
    onLoad((fontFamily) => {
      const list = fontFamily.toLowerCase()
      return loaded.some((family) => list.includes(family))
    })
  }
  fonts.addEventListener('loadingdone', update)
  return () => fonts.removeEventListener('loadingdone', update)
}

/** Whether the names or badges of a picture use a font. */
export function usesFont(
  { theme, labels }: Pick<RenderSnapshot, 'theme' | 'labels'>,
  names: (fontFamily: string) => boolean
): boolean {
  const families = new Set([theme.label.fontFamily])
  for (const { style } of labels) families.add(style.fontFamily)
  return [...families].some(names)
}
