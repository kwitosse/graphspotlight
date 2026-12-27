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

type FontLoadListener = (names: (fontFamily: string) => boolean) => void

/** One watch for all graphs of a page, so a font that never loads keeps none. */
interface FontWatch {
  readonly listeners: Set<FontLoadListener>
  start(): void
  scan(): void
  stop(): void
}

const watches = new WeakMap<FontFaceSet, FontWatch>()

function createFontWatch(document: Document, fonts: FontFaceSet): FontWatch {
  const listeners = new Set<FontLoadListener>()
  const seen = new WeakSet<FontFace>()
  const announced = new WeakSet<FontFace>()
  const report = (faces: readonly FontFace[]) => {
    // A failed font fires the event too, without any face.
    if (faces.length === 0) return
    // Some browsers keep the quotes of the family name.
    const loaded = faces.map(({ family }) =>
      family.replace(/["']/g, '').toLowerCase()
    )
    for (const listener of [...listeners])
      listener((fontFamily) => {
        const list = fontFamily.toLowerCase()
        return loaded.some((family) => list.includes(family))
      })
  }
  const update = (event: Event) => {
    const faces = (event as Partial<FontFaceSetLoadEvent>).fontfaces ?? []
    for (const face of faces) announced.add(face)
    report(faces)
  }
  // WebKit has the event but never sends it, so follow each font as well.
  const follow = async (face: FontFace) => {
    try {
      await face.loaded
      await fonts.ready
    } catch {
      return
    }
    // Other browsers send the event at about this moment.
    setTimeout(() => {
      if (!announced.has(face)) report([face])
    })
  }
  const scan = () =>
    fonts.forEach?.((face) => {
      if (seen.has(face) || face.status === 'loaded') return
      seen.add(face)
      void follow(face)
    })
  // A style sheet that arrives later can bring fonts. `load` does not bubble.
  const styleLoaded = ({ target }: Event) => {
    if ((target as Partial<Element> | null)?.localName === 'link') scan()
  }
  return {
    listeners,
    scan,
    start() {
      fonts.addEventListener('loadingdone', update)
      document.addEventListener?.('load', styleLoaded, true)
    },
    stop() {
      fonts.removeEventListener('loadingdone', update)
      document.removeEventListener?.('load', styleLoaded, true)
    }
  }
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
  if (!document || typeof fonts?.addEventListener !== 'function')
    return () => {}
  let watch = watches.get(fonts)
  if (!watch) watches.set(fonts, (watch = createFontWatch(document, fonts)))
  const { listeners, start, scan, stop } = watch
  if (listeners.size === 0) start()
  listeners.add(onLoad)
  scan()
  return () => {
    if (listeners.delete(onLoad) && listeners.size === 0) stop()
  }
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
