import type { RenderSnapshot } from '@graphspotlight/renderer'
import type { ColorMode } from './product-appearance.js'

/** Resolve CSS roles before handing them to Canvas. The product modes are fixed. */
export function productPaint() {
  const mode = productMode()
  const cached = paints.get(mode)
  if (cached) return cached
  const paint = resolvePaint()
  paints.set(mode, paint)
  return paint
}

const paints = new Map<ColorMode, ReturnType<typeof resolvePaint>>()

function resolvePaint() {
  const styles = getComputedStyle(document.documentElement)
  const read = (role: string) =>
    styles.getPropertyValue(`--product-${role}`).trim()
  return {
    page: read('page'),
    text: read('text'),
    muted: read('muted'),
    edge: read('edge'),
    outline: read('node-outline'),
    accent: read('accent'),
    focus: read('focus'),
    hover: read('hover'),
    path: read('path')
  }
}

export function productMode(): ColorMode {
  return document.documentElement.dataset.graphoraTheme === 'dark'
    ? 'dark'
    : 'light'
}

/** Re-resolve the accent strokes used by the product graph interaction styles. */
export function paintProductStrokes<N, E>(
  snapshot: RenderSnapshot<N, E>,
  initial: ReturnType<typeof productPaint>
): RenderSnapshot<N, E> {
  const paint = productPaint()
  if (paint === initial) return snapshot
  const strokes = new Map(
    (['accent', 'outline', 'path', 'hover', 'focus'] as const).map((role) => [
      initial[role],
      paint[role]
    ])
  )
  const recolor = <
    Item extends { readonly style: { readonly stroke: string } }
  >(
    item: Item
  ): Item => {
    const stroke = strokes.get(item.style.stroke)
    return stroke ? { ...item, style: { ...item.style, stroke } } : item
  }
  return {
    ...snapshot,
    labels: snapshot.labels.map((label) => {
      const fill =
        label.style.fill === initial.muted
          ? paint.muted
          : label.style.fill === initial.text
            ? paint.text
            : label.style.fill
      return fill === label.style.fill
        ? label
        : { ...label, style: { ...label.style, fill } }
    }),
    nodes: snapshot.nodes.map(recolor),
    edges: snapshot.edges.map(recolor)
  }
}
