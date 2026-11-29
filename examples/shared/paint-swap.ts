import type { RenderSnapshot } from '@graphspotlight/renderer'

/**
 * Swaps resolved paint colors in a copied render snapshot, for example from a
 * light palette to its dark counterpart. Colors are matched exactly, so item,
 * rule and interaction colors outside the palette stay as the app set them.
 * The engine snapshot and its source data are not changed.
 */
export function swapPaint<N, E>(
  snapshot: RenderSnapshot<N, E>,
  swaps: ReadonlyMap<string, string>
): RenderSnapshot<N, E> {
  if (swaps.size === 0) return snapshot
  const swap = (color: string) => swaps.get(color) ?? color
  const optional = (color: string | undefined) =>
    color === undefined ? undefined : swap(color)
  return {
    ...snapshot,
    theme: {
      ...snapshot.theme,
      backgroundColor: swap(snapshot.theme.backgroundColor)
    },
    nodes: snapshot.nodes.map((node) => {
      const fill = swap(node.style.fill)
      const stroke = swap(node.style.stroke)
      return fill === node.style.fill && stroke === node.style.stroke
        ? node
        : { ...node, style: { ...node.style, fill, stroke } }
    }),
    edges: snapshot.edges.map((edge) => {
      const stroke = swap(edge.style.stroke)
      return stroke === edge.style.stroke
        ? edge
        : { ...edge, style: { ...edge.style, stroke } }
    }),
    labels: snapshot.labels.map((label) => {
      const fill = swap(label.style.fill)
      const backgroundFill = optional(label.style.backgroundFill)
      return fill === label.style.fill &&
        backgroundFill === label.style.backgroundFill
        ? label
        : {
            ...label,
            style: {
              ...label.style,
              fill,
              ...(backgroundFill === undefined ? {} : { backgroundFill })
            }
          }
    })
  }
}

/** Pairs two palettes with the same roles into a light → dark swap table. */
export function paletteSwaps<Role extends string>(
  from: Readonly<Record<Role, string>>,
  to: Readonly<Record<Role, string>>
): ReadonlyMap<string, string> {
  return new Map(
    (Object.keys(from) as Role[])
      .filter((role) => from[role] !== to[role])
      .map((role) => [from[role], to[role]])
  )
}
