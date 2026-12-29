import type { RenderEdge, RenderLabel, RenderNode } from './contract.js'
import { renderNodesByKey } from './edge-geometry.js'
import { createLabelWeights, sortByWeight } from './label-order.js'

/**
 * Numbers per label: the middle of its box in graph units, how far the box is
 * moved down from there in pixels, and its half width and height in pixels.
 */
export const RANGE_FIELDS = 5

/** The numbers of a label that has a zoom of its own, or undefined. */
export type LabelRangeBox = (
  label: RenderLabel,
  owner: RenderNode
) => readonly number[] | undefined

/** Leaves a pair that is this close to the limit to the exact comparison. */
const SURELY = 1 - 1e-9

/** The zoom up to which two boxes overlap, or `least` if that is not above it. */
export function touchZoom(
  boxes: Float64Array,
  a: number,
  b: number,
  least: number
): number {
  const across = (boxes[a + 3] + boxes[b + 3]) / Math.abs(boxes[a] - boxes[b])
  if (across <= least) return least
  const dy = boxes[a + 1] - boxes[b + 1]
  const shift = boxes[a + 2] - boxes[b + 2]
  const apart = dy < 0 ? -shift : dy > 0 ? shift : Math.abs(shift)
  const down = (boxes[a + 4] + boxes[b + 4] - apart) / Math.abs(dy)
  return down > least ? Math.min(across, down) : least
}

/**
 * The zoom from which on each label shows, so that it stays from there on. It
 * is 0 for labels without a box.
 *
 * Choosing labels anew in every frame makes names vanish while zooming in: as
 * soon as an important name finds room, it takes that of the ones around it.
 * Here those wait until there is room for both. The result depends on neither
 * the camera nor the frames before.
 */
export function labelRanges(
  labels: readonly RenderLabel[],
  nodes: readonly RenderNode[],
  edges: readonly RenderEdge[],
  boxOf: LabelRangeBox
): Float64Array {
  const owners = renderNodesByKey(nodes)
  const boxes = new Float64Array(labels.length * RANGE_FIELDS)
  const weigh = createLabelWeights(nodes, edges)
  const used = [...labels.keys()].filter((at) => {
    const owner = owners.get(labels[at].ownerKey)
    const box = owner && boxOf(labels[at], owner)
    if (box) boxes.set(box, at * RANGE_FIELDS)
    return box
  })
  const zooms = new Float64Array(labels.length)
  const order = sortByWeight(used, (at) => weigh(labels[at]))
  const count = order.length
  // In this order and close together, because every pair is looked at.
  const middles = new Float64Array(count),
    halves = new Float64Array(count),
    known = new Float64Array(count)
  for (let i = 0; i < count; i++) {
    const own = order[i] * RANGE_FIELDS
    const middle = (middles[i] = boxes[own])
    const half = (halves[i] = boxes[own + 3])
    let zoom = 0
    for (let before = 0; before < i; before++) {
      // Most pairs are too far apart to touch at a zoom that matters.
      const least = zoom > known[before] ? zoom : known[before]
      const gap = Math.abs(middle - middles[before]) * SURELY
      if (half + halves[before] < least * gap) continue
      const touch = touchZoom(boxes, own, order[before] * RANGE_FIELDS, zoom)
      if (touch > known[before]) zoom = touch
    }
    zooms[order[i]] = known[i] = zoom
  }
  return zooms
}
