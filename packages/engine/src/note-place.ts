import {
  worldToScreen,
  type GraphAnnotationResolution,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { nodeZoom } from '@graphspotlight/renderer/internal'

interface Size {
  readonly width: number
  readonly height: number
}
interface Box extends Size, ScreenPoint {}

/** Room between a node and its note, in CSS pixels. */
const GAP = 10

/** Whether two boxes around their centers touch. */
const touches = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 &&
  Math.abs(a.y - b.y) < (a.height + b.height) / 2

/**
 * Places for a note next to a node or an edge, from the center of its owner in
 * CSS pixels. The one that covers the least comes first, and above wins a tie.
 */
export function placesAround(
  owner: ScreenPoint,
  size: Size,
  own: Size,
  snapshot: RenderSnapshot,
  notes: GraphAnnotationResolution | null,
  /** The note that moves. */
  id?: string
): readonly ScreenPoint[] {
  const { viewport } = snapshot
  const nodes = snapshot.nodes.flatMap((node): readonly Box[] =>
    node.style.visible && !node.needsLayout
      ? [
          {
            ...worldToScreen(viewport, node.position),
            width: node.size.width * nodeZoom(node, viewport.zoom),
            height: node.size.height * nodeZoom(node, viewport.zoom)
          }
        ]
      : []
  )
  const papers = (notes?.annotations ?? []).flatMap((item): readonly Box[] =>
    item.status === 'visible' && item.annotation.id !== id
      ? [
          {
            ...item.center!,
            width: item.textLayout!.width,
            height: item.textLayout!.height
          }
        ]
      : []
  )
  const x = (own.width + size.width) / 2 + GAP
  const y = (own.height + size.height) / 2 + GAP
  /** Names stand below nodes. */
  const below = y + 20
  const cost = (offset: ScreenPoint) => {
    const box = { x: owner.x + offset.x, y: owner.y + offset.y, ...size }
    const isOutside =
      box.x < size.width / 2 ||
      box.y < size.height / 2 ||
      box.x > viewport.width - size.width / 2 ||
      box.y > viewport.height - size.height / 2
    return (
      nodes.filter((node) => touches(node, box)).length +
      10 * papers.filter((paper) => touches(paper, box)).length +
      (isOutside ? 5 : 0)
    )
  }
  return [
    { x: 0, y: -y },
    { x, y: 0 },
    { x: 0, y: below },
    { x: -x, y: 0 },
    { x, y: -y },
    { x: -x, y: -y },
    { x, y: below },
    { x: -x, y: below }
  ]
    .map((offset) => ({ offset, cost: cost(offset) }))
    .sort((a, b) => a.cost - b.cost)
    .map(({ offset }) => offset)
}
