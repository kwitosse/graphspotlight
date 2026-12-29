import type { RenderEdge, RenderLabel, RenderNode } from './contract.js'
import { renderNodesByKey } from './edge-geometry.js'
import { commonChanges, rootChanges } from './grown-records.js'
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
import {
  placeAfter,
  placeBefore,
  shiftTo,
  type PlaceShift
} from './moved-places.js'
import { sortManyByWeight } from './many-label-order.js'

interface Ranges {
  /**
   * NaN for labels without a box, so that one that comes back is new. Can have
   * room for more labels than there are.
   */
  readonly boxes: Float64Array
  /** Places of the labels with a box, the most important first. */
  readonly order: Uint32Array
  readonly zooms: Float64Array
}

/** The ranges of the labels asked for last, for a graph and its later forms. */
interface Known {
  readonly nodes: readonly RenderNode[]
  readonly settings: readonly unknown[]
  /** The number of edges at a node is part of the weight of its label. */
  edges: readonly RenderEdge[]
  /** Records that these ranges have in place of those of the base, or after. */
  labels: ReadonlyMap<number, RenderLabel>
  moved: ReadonlyMap<number, RenderNode>
  ranges: Ranges
  /** Places in the base of the labels of each node, once they are needed. */
  ownerPlaces?: ReadonlyMap<string, readonly number[]>
}
const known = new WeakMap<object, Known>()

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
  const labelChanges = rootChanges(labels)
  const nodeChanges = rootChanges(nodes)
  const { base } = labelChanges
  let last = known.get(base) ?? afterRemoval(base, nodeChanges.base)
  const newEdges = last && edgeSteps(last.edges, edges)
  if (
    last?.nodes !== nodeChanges.base ||
    !newEdges ||
    labels.length < last.ranges.zooms.length ||
    last.settings.some((value, i) => value !== settings[i])
  ) {
    last = {
      nodes: nodeChanges.base,
      settings,
      edges,
      labels: labelChanges.changed,
      moved: nodeChanges.changed,
      ranges: compareAll(labels, nodes, edges, boxOf)
    }
    if (arePreparedRecords(base)) known.set(base, last)
    return last.ranges.zooms
  }
  const ranges = (last.ranges = extended(last.ranges, labels.length))
  const labelAt = (at: number, changed: Known['labels']) =>
    changed.get(at) ?? base[at]
  const nodeAt = (at: number, changed: Known['moved']) =>
    changed.get(at) ?? nodeChanges.base[at]
  const places = new Set(changedPlaces(last.labels, labelChanges.changed))
  const movedBefore = new Map<string, RenderNode>()
  const newPlaces = changedPlaces(last.moved, nodeChanges.changed)
  if (newPlaces.length + newEdges.length > 0) {
    const keys = new Set<string>()
    for (const place of newPlaces) {
      const node = nodeAt(place, last.moved)
      // Undefined for a node that was not there.
      if (node) movedBefore.set(node.key, node)
      keys.add((node ?? nodeAt(place, nodeChanges.changed)).key)
    }
    for (const { sourceKey, targetKey } of newEdges)
      keys.add(sourceKey).add(targetKey)
    // A label that changes keeps its place and its owner.
    last.ownerPlaces ??= placesByNode(base)
    for (const key of keys)
      for (const at of last.ownerPlaces.get(key) ?? []) places.add(at)
    for (const [at, { ownerType, ownerKey }] of labelChanges.changed)
      if (ownerType === 'node' && keys.has(ownerKey)) places.add(at)
  }
  if (places.size > 0) {
    const owners = renderNodesByKey(nodes)
    const weigh = createLabelWeights(nodes, edges)
    const weighBefore =
      newEdges.length > 0 ? createLabelWeights(nodes, last.edges) : weigh
    const boxes = new Map<number, readonly number[] | undefined>()
    const reweighted = new Set<number>()
    const weightOf = (at: number) => {
      const label = labelAt(at, labelChanges.changed)
      return weigh(label, owners.get(label.ownerKey))
    }
    for (const at of places) {
      const label = labelAt(at, labelChanges.changed)
      const owner = owners.get(label.ownerKey)
      const box = owner && boxOf(label, owner)
      // A new color, for example, changes nothing here.
      if (!box) {
        if (!Number.isNaN(ranges.boxes[at * RANGE_FIELDS])) boxes.set(at, box)
        continue
      }
      if (box.some((value, i) => value !== ranges.boxes[at * RANGE_FIELDS + i]))
        boxes.set(at, box)
      else if (
        compareLabelWeights(
          weightOf(at),
          weighBefore(
            labelAt(at, last.labels),
            movedBefore.get(label.ownerKey) ?? owner
          )
        )
      )
        reweighted.add(at)
    }
    if (boxes.size + reweighted.size > 0)
      last.ranges =
        compareChanged(ranges, { boxes, reweighted, weightOf }) ??
        compareAll(labels, nodes, edges, boxOf)
  }
  last.edges = edges
  last.labels = labelChanges.changed
  last.moved = nodeChanges.changed
  return last.ranges.zooms
}

function placesByNode(
  labels: readonly RenderLabel[]
): ReadonlyMap<string, readonly number[]> {
  const result = new Map<string, number[]>()
  labels.forEach(({ ownerType, ownerKey }, at) => {
    if (ownerType !== 'node') return
    const places = result.get(ownerKey)
    if (places) places.push(at)
    else result.set(ownerKey, [at])
  })
  return result
}

/** Edges that were appended or removed, or null if others are different, too. */
function edgeSteps(
  before: readonly RenderEdge[],
  after: readonly RenderEdge[]
): readonly RenderEdge[] | null {
  const common = commonChanges(before, after)
  if (!common) return null
  const { old, now, shift } = common
  const isNew = (place: number) => {
    const from = placeBefore(shift, place)
    return from < 0 || from >= before.length
  }
  if (!shift && after.length < before.length) return null
  // A changed edge keeps its two nodes.
  return [
    ...[...now.changed].flatMap(([place, edge]) =>
      isNew(place) ? [edge] : []
    ),
    ...(shift?.removed ?? []).flatMap((place) =>
      place < before.length ? [old.changed.get(place) ?? old.base[place]] : []
    )
  ]
}

/**
 * What was known about the labels before some of them were removed, for those
 * that are left.
 */
function afterRemoval(
  labels: readonly RenderLabel[],
  nodes: readonly RenderNode[]
): Known | undefined {
  const shift = shiftTo(labels)
  const last = shift && known.get(shift.from)
  if (!last) return undefined
  const nodeShift = last.nodes === nodes ? undefined : shiftTo(nodes)
  if (last.nodes !== nodes && nodeShift?.from !== last.nodes) return undefined
  const count = last.ranges.zooms.length
  const gone = shift.removed.filter((place) => place < count)
  // Labels that waited for one of these can show earlier now.
  const own = { ...last.ranges, boxes: last.ranges.boxes.slice() }
  const ranges = compareChanged(own, {
    boxes: new Map(gone.map((place) => [place, undefined])),
    reweighted: new Set(),
    weightOf: () => {
      throw new Error('Nothing is sorted while labels are only removed.')
    }
  })
  if (!ranges) return undefined
  const old = shift.old.filter((place) => place < count)
  const boxes = new Float64Array(old.length * RANGE_FIELDS)
  old.forEach((place, at) => {
    const from = place * RANGE_FIELDS
    for (let i = 0; i < RANGE_FIELDS; i++)
      boxes[at * RANGE_FIELDS + i] = ranges.boxes[from + i]
  })
  const next: Known = {
    ...last,
    ownerPlaces: undefined,
    nodes,
    labels: shifted(last.labels, shift),
    moved: shifted(last.moved, nodeShift),
    ranges: {
      boxes,
      order: ranges.order.map((place) => placeAfter(shift, place)),
      zooms: Float64Array.from(old, (place) => ranges.zooms[place])
    }
  }
  known.set(labels, next)
  return next
}

function shifted<T>(
  records: ReadonlyMap<number, T>,
  shift: PlaceShift | undefined
): ReadonlyMap<number, T> {
  if (!shift) return records
  const result = new Map<number, T>()
  for (const [from, record] of records) {
    const place = placeAfter(shift, from)
    if (place >= 0) result.set(place, record)
  }
  return result
}

/** The same ranges with room for appended labels, which have no box yet. */
function extended(ranges: Ranges, count: number): Ranges {
  if (ranges.zooms.length === count) return ranges
  let { boxes } = ranges
  if (boxes.length < count * RANGE_FIELDS) {
    // With room for the next frames of a growing graph.
    boxes = new Float64Array((count + 512) * RANGE_FIELDS).fill(NaN)
    boxes.set(ranges.boxes)
  }
  const zooms = new Float64Array(count)
  zooms.set(ranges.zooms)
  return { boxes, order: ranges.order, zooms }
}

/** Places with another record in the second map than in the first. */
function changedPlaces<T>(
  before: ReadonlyMap<number, T>,
  after: ReadonlyMap<number, T>
): number[] {
  if (before === after) return []
  const places: number[] = []
  for (const [place, record] of after)
    if (before.get(place) !== record) places.push(place)
  for (const place of before.keys()) if (!after.has(place)) places.push(place)
  return places
}

interface Changes {
  /** Labels whose box changed, with their new box if they have one. */
  readonly boxes: ReadonlyMap<number, readonly number[] | undefined>
  /** Labels where only the weight changed. */
  readonly reweighted: ReadonlySet<number>
  readonly weightOf: (at: number) => LabelWeight
}

function compareAll(
  labels: readonly RenderLabel[],
  nodes: readonly RenderNode[],
  edges: readonly RenderEdge[],
  boxOf: LabelRangeBox
): Ranges {
  const owners = renderNodesByKey(nodes)
  const boxes = new Float64Array(labels.length * RANGE_FIELDS).fill(NaN)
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

/** Just below 1, so that rounding never hides two boxes that touch. */
const ALMOST = 1 - 1e-9

/** Quickly tells for most pairs that they do not overlap at this zoom. */
function canTouch(
  boxes: Float64Array,
  a: number,
  b: number,
  zoom: number
): boolean {
  const from = a * RANGE_FIELDS,
    to = b * RANGE_FIELDS
  return (
    boxes[from + 3] + boxes[to + 3] >=
    Math.abs(boxes[from] - boxes[to]) * zoom * ALMOST
  )
}

/**
 * These places by weight, as `sortManyByWeight` sorts them, if the ranges of the
 * same labels were asked for last and all of these have a box.
 */
export function knownLabelOrder(
  labels: readonly RenderLabel[],
  zooms: Float64Array | undefined,
  places: ArrayLike<number>
): ArrayLike<number> | null {
  const ranges = known.get(rootChanges(labels).base)?.ranges
  if (!ranges || ranges.zooms !== zooms) return null
  const { boxes, order } = ranges
  const isAsked = new Uint8Array(zooms.length)
  for (let i = 0; i < places.length; i++) {
    if (Number.isNaN(boxes[places[i] * RANGE_FIELDS])) return null
    isAsked[places[i]] = 1
  }
  return order.length === places.length
    ? order
    : order.filter((at) => isAsked[at] === 1)
}

/**
 * The new ranges, or null if too many labels depend on the changed ones. Writes
 * the new boxes into the old list, which is large.
 */
function compareChanged(
  before: Ranges,
  { boxes: changed, reweighted, weightOf }: Changes
): Ranges | null {
  if (changed.size + reweighted.size > MAX_REPEATED) return null
  const { boxes } = before
  const zooms = before.zooms.slice()
  const again = new Uint8Array(zooms.length)
  const isChanged = new Uint8Array(zooms.length)
  for (const at of changed.keys()) isChanged[at] = 1
  // Whoever had to wait for a changed label may show earlier now.
  const above: number[] = []
  const order = new Uint32Array(before.order.length)
  let kept = 0
  /** How many of the others came before each reweighted label. */
  const oldPlaces = new Map<number, number>()
  for (let i = 0; i < before.order.length; i++) {
    const at = before.order[i]
    if (isChanged[at]) {
      above.push(at)
      continue
    }
    if (reweighted.has(at)) oldPlaces.set(at, kept)
    else order[kept++] = at
    const own = before.zooms[at]
    if (own === 0) continue
    for (const other of above)
      if (
        before.zooms[other] < own &&
        canTouch(before.boxes, at, other, own) &&
        touchZoom(before.boxes, at * RANGE_FIELDS, other * RANGE_FIELDS, 0) ===
          own
      )
        again[at] = 1
  }
  const added: number[] = []
  for (const [at, box] of changed) {
    zooms[at] = 0
    if (!box) {
      const from = at * RANGE_FIELDS
      boxes.fill(NaN, from, from + RANGE_FIELDS)
      continue
    }
    boxes.set(box, at * RANGE_FIELDS)
    again[at] = 1
    added.push(at)
  }
  added.push(...oldPlaces.keys())
  const all = new Uint32Array(kept + added.length)
  added.sort((a, b) => compareLabelWeights(weightOf(a), weightOf(b)) || a - b)
  const lookAgain = (at: number, other: number) => {
    const own = zooms[at],
      its = zooms[other]
    if (own === its || !canTouch(boxes, at, other, Math.max(own, its))) return
    const touch = touchZoom(boxes, at * RANGE_FIELDS, other * RANGE_FIELDS, 0)
    if (touch === Math.max(own, its)) again[own > its ? at : other] = 1
  }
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
    const old = oldPlaces.get(at)
    if (old === undefined) return
    // It changed sides with these. Only where one waits for the other, that
    // matters.
    const passed = order.subarray(Math.min(old, low), Math.max(old, low))
    for (const other of passed) lookAgain(at, other)
    for (const other of oldPlaces.keys()) if (other > at) lookAgain(at, other)
  })
  all.set(order.subarray(from, kept), from + added.length)
  // Each repeated label is compared with all others. Reading the numbers of all
  // of them in this order is much faster than by place.
  const count = all.length
  const xs = new Float64Array(count),
    halves = new Float64Array(count),
    known = new Float64Array(count)
  for (let i = 0; i < count; i++) {
    const at = all[i] * RANGE_FIELDS
    xs[i] = boxes[at]
    halves[i] = boxes[at + 3]
    known[i] = zooms[all[i]]
  }
  let repeated = 0
  for (let i = 0; i < all.length; i++) {
    const own = all[i]
    if (!again[own]) continue
    if (++repeated > MAX_REPEATED) return null
    const at = own * RANGE_FIELDS
    let zoom = 0
    const x = xs[i],
      half = halves[i]
    /** Quickly tells for most labels that they do not overlap at this zoom. */
    const isApart = (j: number, zoom: number) =>
      half + halves[j] < Math.abs(x - xs[j]) * zoom * ALMOST
    for (let j = 0; j < i; j++) {
      if (isApart(j, zoom) || isApart(j, known[j])) continue
      const touch = touchZoom(boxes, at, all[j] * RANGE_FIELDS, zoom)
      if (touch > known[j]) zoom = touch
    }
    const old = zooms[own]
    zooms[own] = known[i] = zoom
    if (zoom === old && !isChanged[own]) continue
    for (let j = i + 1; j < all.length; j++) {
      if (isApart(j, known[j])) continue
      const other = all[j]
      if (again[other]) continue
      const touch = touchZoom(boxes, at, other * RANGE_FIELDS, 0)
      if (touch === 0) continue
      // It has to wait for this one now, or no longer has to.
      if (touch > zoom ? touch > known[j] : touch === known[j]) again[other] = 1
    }
  }
  return { boxes, order: all, zooms }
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
    // Nobody waits for a label that never shows. Before a layout runs, all of
    // them can be at the same point.
    if (zoom === Infinity) continue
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
