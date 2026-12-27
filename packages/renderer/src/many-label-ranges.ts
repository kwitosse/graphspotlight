import type { RenderEdge, RenderLabel, RenderNode } from './contract.js'
import { renderNodesByKey } from './edge-geometry.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import {
  compareLabelWeights,
  createLabelWeights,
  type LabelWeight
} from './label-order.js'
import {
  RANGE_FIELDS,
  touchZoom,
  type labelRanges,
  type LabelRangeBox
} from './label-ranges.js'
import { sortManyByWeight } from './many-label-order.js'
import { recordChanges } from './record-changes.js'

interface Ranges {
  readonly nodes: object
  readonly edges: object
  readonly settings: readonly unknown[]
  readonly boxes: Float64Array
  /** Places of the labels with a box, the most important first. */
  readonly order: Uint32Array
  readonly zooms: Float64Array
  /** Places of the labels of each node. */
  placesByNode?: ReadonlyMap<string, readonly number[]>
}
const known = new WeakMap<object, Ranges>()

/**
 * With more labels to look at again, comparing all of them anew is as fast. Each
 * of them is compared with every other label.
 */
const MAX_REPEATED = 128

/**
 * The same result as `labelRanges`, but much faster for many labels. While a few
 * of them change, it only looks at those and the ones that depend on them.
 */
export function manyLabelRanges(
  labels: readonly RenderLabel[],
  nodes: readonly RenderNode[],
  edges: readonly RenderEdge[],
  boxOf: LabelRangeBox,
  /** Whatever else the boxes depend on. */
  settings: readonly unknown[] = []
): ReturnType<typeof labelRanges> {
  const labelChanges = recordChanges(labels)
  const nodeChanges = recordChanges(nodes)
  const { base } = labelChanges
  const { base: baseEdges } = recordChanges(edges)
  let ranges = known.get(base)
  if (
    ranges?.nodes !== nodeChanges.base ||
    ranges.edges !== baseEdges ||
    ranges.settings.some((value, i) => value !== settings[i])
  ) {
    ranges = {
      ...compareAll(base, nodeChanges.base, edges, boxOf),
      nodes: nodeChanges.base,
      edges: baseEdges,
      settings
    }
    if (arePreparedRecords(base)) known.set(base, ranges)
  }
  if (labelChanges.changed.size + nodeChanges.changed.size === 0)
    return ranges.zooms
  const byNode = (ranges.placesByNode ??= placesByNode(base))
  const places = new Set(labelChanges.changed.keys())
  const moved = new Map<string, RenderNode>()
  for (const node of nodeChanges.changed.values()) {
    moved.set(node.key, node)
    for (const at of byNode.get(node.key) ?? []) places.add(at)
  }
  const baseOwners = renderNodesByKey(nodeChanges.base)
  const weighBase = createLabelWeights(nodeChanges.base, edges)
  const weigh = createLabelWeights(nodes, edges)
  const next: Changes = {
    boxes: new Map(),
    weightOf: (at) => {
      const { ownerKey } = labels[at]
      return weigh(labels[at], moved.get(ownerKey) ?? baseOwners.get(ownerKey))
    }
  }
  for (const at of places) {
    const { ownerKey } = labels[at]
    const baseOwner = baseOwners.get(ownerKey)
    const owner = moved.get(ownerKey) ?? baseOwner
    const box = owner && boxOf(labels[at], owner)
    // A new color, for example, changes nothing here.
    if (
      !box ||
      box.some((value, i) => value !== ranges.boxes[at * RANGE_FIELDS + i]) ||
      compareLabelWeights(next.weightOf(at), weighBase(base[at], baseOwner))
    )
      next.boxes.set(at, box)
  }
  if (next.boxes.size === 0) return ranges.zooms
  return (
    compareChanged(ranges, next) ??
    compareAll(labels, nodes, edges, boxOf).zooms
  )
}

interface Changes {
  /** Labels whose box or weight changed, with their new box if they have one. */
  readonly boxes: Map<number, readonly number[] | undefined>
  readonly weightOf: (at: number) => LabelWeight
}

function placesByNode(labels: readonly RenderLabel[]) {
  const places = new Map<string, number[]>()
  labels.forEach(({ ownerType, ownerKey }, at) => {
    if (ownerType !== 'node') return
    const group = places.get(ownerKey)
    if (group) group.push(at)
    else places.set(ownerKey, [at])
  })
  return places
}

function compareAll(
  labels: readonly RenderLabel[],
  nodes: readonly RenderNode[],
  edges: readonly RenderEdge[],
  boxOf: LabelRangeBox
) {
  const owners = renderNodesByKey(nodes)
  const boxes = new Float64Array(labels.length * RANGE_FIELDS)
  const used: number[] = []
  labels.forEach((label, at) => {
    const owner = owners.get(label.ownerKey)
    const box = owner && boxOf(label, owner)
    if (!box) return
    boxes.set(box, at * RANGE_FIELDS)
    used.push(at)
  })
  const weigh = createLabelWeights(nodes, edges)
  const order = sortManyByWeight(used, (at) =>
    weigh(labels[at], owners.get(labels[at].ownerKey))
  )
  return { boxes, order, zooms: compareNearby(order, boxes) }
}

/** The new zooms, or null if too many labels depend on the changed ones. */
function compareChanged(
  before: Ranges,
  { boxes: changed, weightOf }: Changes
): Float64Array | null {
  if (changed.size > MAX_REPEATED) return null
  const boxes = before.boxes.slice()
  const zooms = before.zooms.slice()
  const again = new Uint8Array(zooms.length)
  const isChanged = new Uint8Array(zooms.length)
  for (const at of changed.keys()) isChanged[at] = 1
  // Whoever had to wait for a changed label may show earlier now.
  const above: number[] = []
  const order = new Uint32Array(before.order.length)
  let kept = 0
  for (const at of before.order) {
    if (isChanged[at]) {
      above.push(at)
      continue
    }
    order[kept++] = at
    const own = before.zooms[at]
    if (own === 0) continue
    for (const other of above)
      if (
        before.zooms[other] < own &&
        touchZoom(before.boxes, at * RANGE_FIELDS, other * RANGE_FIELDS, 0) ===
          own
      )
        again[at] = 1
  }
  const added: number[] = []
  for (const [at, box] of changed) {
    zooms[at] = 0
    if (!box) continue
    boxes.set(box, at * RANGE_FIELDS)
    again[at] = 1
    added.push(at)
  }
  const all = new Uint32Array(kept + added.length)
  added.sort((a, b) => compareLabelWeights(weightOf(a), weightOf(b)) || a - b)
  let from = 0
  added.forEach((at, i) => {
    const weight = weightOf(at)
    let low = from,
      high = kept
    while (low < high) {
      const middle = (low + high) >>> 1
      const other = order[middle]
      if ((compareLabelWeights(weightOf(other), weight) || other - at) < 0)
        low = middle + 1
      else high = middle
    }
    all.set(order.subarray(from, low), from + i)
    all[low + i] = at
    from = low
  })
  all.set(order.subarray(from, kept), from + added.length)
  let repeated = 0
  for (let i = 0; i < all.length; i++) {
    const own = all[i]
    if (!again[own]) continue
    if (++repeated > MAX_REPEATED) return null
    const at = own * RANGE_FIELDS
    let zoom = 0
    for (let j = 0; j < i; j++) {
      const touch = touchZoom(boxes, at, all[j] * RANGE_FIELDS, zoom)
      if (touch > zooms[all[j]]) zoom = touch
    }
    const old = zooms[own]
    zooms[own] = zoom
    if (zoom === old && !isChanged[own]) continue
    for (let j = i + 1; j < all.length; j++) {
      const other = all[j]
      if (again[other]) continue
      const touch = touchZoom(boxes, at, other * RANGE_FIELDS, 0)
      if (touch === 0) continue
      // It has to wait for this one now, or no longer has to.
      if (touch > zoom ? touch > zooms[other] : touch === zooms[other])
        again[other] = 1
    }
  }
  return zooms
}

/** Compares each label only with those nearby, on a grid per zoom level. */
function compareNearby(
  order: ArrayLike<number>,
  boxes: Float64Array
): Float64Array {
  const zooms = new Float64Array(boxes.length / RANGE_FIELDS)
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    low = Infinity,
    high = -Infinity,
    width = 0,
    height = 0
  for (let i = 0; i < order.length; i++) {
    const at = order[i] * RANGE_FIELDS
    minX = Math.min(minX, boxes[at])
    maxX = Math.max(maxX, boxes[at])
    minY = Math.min(minY, boxes[at + 1])
    maxY = Math.max(maxY, boxes[at + 1])
    low = Math.min(low, boxes[at + 2])
    high = Math.max(high, boxes[at + 2])
    width = Math.max(width, boxes[at + 3])
    height = Math.max(height, boxes[at + 4])
  }
  width *= 2
  height = 2 * height + high - low
  // Each level doubles the zoom. On the first one, a label is as large as the
  // graph. On the last one, only close neighbors can still touch.
  const count = order.length
  const levels = 4 + Math.ceil(Math.log2(count + 1) / 2)
  const first = Math.min(
    width / (maxX - minX || 1),
    height / (maxY - minY || 1)
  )
  const last = first * 2 ** (levels - 1)
  // Per level, cells as large as a label with the labels that show there. Cells
  // may share a place in the table, which only costs a few more comparisons.
  const mask = 2 ** Math.ceil(Math.log2(count + 1)) - 1
  const heads = new Int32Array(levels * (mask + 1)).fill(-1)
  const next = new Int32Array(levels * zooms.length)
  const slot = (level: number, column: number, row: number) =>
    level * (mask + 1) +
    ((Math.imul(column, 0x9e3779b1) ^ Math.imul(row, 0x85ebca6b)) & mask)
  for (let i = 0; i < count; i++) {
    const own = order[i],
      at = own * RANGE_FIELDS
    const x = boxes[at],
      y = boxes[at + 1]
    const column = Math.floor(((x - minX) * last) / width),
      row = Math.floor(((y - minY) * last) / height)
    let zoom = 0
    for (let level = levels - 1; level >= 0; level--) {
      const shift = levels - 1 - level
      if (zoom >= (last * 2) / 2 ** shift) break
      const c = column >> shift,
        r = row >> shift
      for (let near = c - 1; near <= c + 1; near++)
        for (let nearRow = r - 1; nearRow <= r + 1; nearRow++)
          for (
            let other = heads[slot(level, near, nearRow)];
            other >= 0;
            other = next[level * zooms.length + other]
          ) {
            const touch = touchZoom(boxes, at, other * RANGE_FIELDS, zoom)
            if (touch > zooms[other]) zoom = touch
          }
    }
    zooms[own] = zoom
    for (let level = levels - 1; level >= 0; level--) {
      const shift = levels - 1 - level
      if (shift > 0 && (last * 2) / 2 ** shift <= zoom) break
      const at = slot(level, column >> shift, row >> shift)
      next[level * zooms.length + own] = heads[at]
      heads[at] = own
    }
  }
  return zooms
}
