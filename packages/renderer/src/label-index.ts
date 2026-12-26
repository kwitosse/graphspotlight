import type { GraphId } from '@graphspotlight/core'
import type {
  RenderEdge,
  RenderLabel,
  RenderNode,
  RenderSnapshot
} from './contract.js'
import { renderNodesByKey } from './edge-geometry.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import { labelStyleBox } from './label-layout.js'
import {
  compareLabelWeights,
  createLabelWeights,
  nodeLabelSize,
  sortByWeight
} from './label-order.js'
import { LABEL_FIELDS, SIZE_FIELD, type LabelView } from './label-scan.js'
import { nodeExtent, nodeZoom } from './node-shapes.js'
import { reachBelow } from './node-decorations.js'
import { recordChanges, type RecordChanges } from './record-changes.js'

// Letters are at most about 1.5 em wide even in wide fonts. Some signs outside
// the common blocks, such as U+FDFD, are far wider.
const LETTER = 2
const SIGN = 16
const RARE_SIGN =
  /[\u0600-\u08FF\u2E00-\u2E7F\uA640-\uABFF\uD800-\uF8FF\uFB00-\uFEFF\uFFF0-\uFFFF]/
// Room for tall ascenders, descenders and accents around the first line.
const GLYPH_HEIGHT = 8

function textWidth(text: string): number {
  return (text.length + 1) * (RARE_SIGN.test(text) ? SIGN : LETTER)
}

/**
 * Writes LABEL_FIELDS numbers for a label and its node. The reach is an upper
 * bound that needs no text measuring. Returns false if there is none.
 */
export function readLabelFields(
  label: RenderLabel,
  owner: RenderNode,
  values: Float64Array,
  at: number
): boolean {
  const { style, text, position } = label
  const { fontSize } = style
  let box: ReturnType<typeof labelStyleBox>
  try {
    box = labelStyleBox(style)
  } catch {
    // The layout reports the invalid style.
    return false
  }
  const wraps = style.maxWidth !== undefined
  const lines =
    wraps || /[\r\n]/.test(text) ? Math.min(box.maxLines, text.length + 1) : 1
  const ellipsis =
    wraps || lines > 1 ? textWidth((style.ellipsis ?? '').slice(0, 1024)) : 0
  const border = style.backgroundStrokeWidth ?? 1
  const width =
    textWidth(text) + ellipsis + (box.left + box.right + border) / fontSize
  const height =
    GLYPH_HEIGHT +
    (lines * box.lineHeight + box.top + box.bottom + border) / fontSize
  if (!Number.isFinite(position.x + position.y + width + height)) return false
  values[at] = position.x
  values[at + 1] = position.y
  values[at + 2] = fontSize
  values[at + 3] = width
  values[at + 4] = height
  values[at + 5] = reachBelow(owner)
  values[at + 6] = Math.max(0, owner.style.strokeWidth)
  values[at + 7] = nodeZoom(owner, 0)
  const { x, y } = nodeExtent(owner)
  // Without a limit, the outline always has its complete width.
  values[at + 8] =
    owner.style.haloWidth! > 0 ||
    owner.style.minSize === 0 ||
    !(Math.min(x, y) > 0)
      ? Infinity
      : 2 * Math.min(x, y)
  values[at + SIZE_FIELD] = nodeLabelSize(owner)
  return true
}

/** Whether the label sits below its node, where its owner alone decides. */
export function isPlainNodeLabel(label: RenderLabel): boolean {
  return (
    label.ownerType === 'node' &&
    label.style.placement !== 'inside' &&
    label.layoutCenter === undefined &&
    label.screenOffset === undefined &&
    label.pathAnchor === undefined
  )
}

const LABELS_PER_CELL = 32
const CELL_FIELDS = LABEL_FIELDS + 2

/**
 * Spatial index over the node labels of one frozen label array. It holds only
 * labels that can be drawn at all. `rest` lists the labels it cannot place.
 * When a few labels or nodes change, `update` rewrites only theirs.
 */
export class LabelIndex {
  /** The node of each indexed label, by position in the label array. */
  readonly owners: (RenderNode | undefined)[]
  /** LABEL_FIELDS numbers for each indexed label, in that order. */
  readonly values: Float64Array<ArrayBufferLike>
  rest: readonly number[]
  private readonly unplaced: readonly number[]
  /** Indexed labels that changed since. They count as `rest` meanwhile. */
  private readonly replaced = new Map<
    number,
    { readonly owner: RenderNode; readonly values: Float64Array }
  >()
  private changedLabels: ReadonlyMap<number, unknown> = new Map()
  private changedNodes: ReadonlyMap<number, unknown> = new Map()
  private labelsByNode: ReadonlyMap<string, readonly number[]> | null = null
  private blocks: {
    cache: object
    options: string
    sizes: Float64Array
  } | null = null
  private readonly order: Uint32Array
  private readonly starts: Uint32Array
  // Per cell: the smallest x and y, then maxima of the label fields.
  private readonly cells: Float64Array
  // One bit per label, which sorts and deduplicates a selection.
  private readonly bits: Uint32Array
  private readonly found: Uint32Array
  /** For each place in the label array, its place by weight, and back. */
  private ranking: {
    readonly edges: object
    readonly ranks: Uint32Array
    readonly places: Uint32Array
  } | null = null
  private touched: ReadonlySet<number> = new Set()
  private active: { interaction: object; indexes: ReadonlySet<number> } | null =
    null

  constructor(
    private readonly labels: readonly RenderLabel[],
    readonly nodes: readonly RenderNode[]
  ) {
    const count = labels.length
    const unplaced: number[] = []
    const owners = (this.owners = new Array<RenderNode | undefined>(count).fill(
      undefined
    ))
    const values = (this.values = new Float64Array(count * LABEL_FIELDS))
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity,
      size = 0,
      cursor = 0
    for (let i = 0; i < count; i++) {
      const label = labels[i]
      if (!label.style.visible || !label.text) continue
      let owner: RenderNode | undefined
      if (label.ownerType === 'node') {
        // The engine lists labels in node order, which saves most lookups.
        const end = Math.min(nodes.length, cursor + 8)
        let next = cursor
        while (next < end && nodes[next].key !== label.ownerKey) next++
        if (next < end) owner = nodes[(cursor = next)]
        else owner = renderNodesByKey(nodes).get(label.ownerKey)
      }
      if (owner && (!owner.style.visible || owner.style.opacity <= 0)) continue
      if (
        !owner ||
        !isPlainNodeLabel(label) ||
        !readLabelFields(label, owner, values, i * LABEL_FIELDS)
      ) {
        unplaced.push(i)
        continue
      }
      owners[i] = owner
      const { x, y } = label.position
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      size++
    }
    const width = maxX - minX || 1,
      height = maxY - minY || 1
    const step = Math.max(
      Math.sqrt(((width * height) / Math.max(1, size)) * LABELS_PER_CELL),
      Math.max(width, height) / 1024
    )
    const columns = size ? Math.floor(width / step) + 1 : 0
    const rows = size ? Math.floor(height / step) + 1 : 0
    const starts = (this.starts = new Uint32Array(columns * rows + 1))
    const order = (this.order = new Uint32Array(size))
    const cells = (this.cells = new Float64Array(columns * rows * CELL_FIELDS))
    this.bits = new Uint32Array((count + 31) >>> 5)
    this.found = new Uint32Array(count)
    const cellOf = new Uint32Array(count)
    for (let i = 0; i < count; i++) {
      if (!owners[i]) continue
      const from = i * LABEL_FIELDS
      const x = values[from],
        y = values[from + 1]
      const cell =
        Math.floor((y - minY) / step) * columns + Math.floor((x - minX) / step)
      cellOf[i] = cell
      const at = cell * CELL_FIELDS
      if (starts[cell]++ === 0) {
        cells[at] = cells[at + 2] = x
        cells[at + 1] = cells[at + 3] = y
      }
      if (x < cells[at]) cells[at] = x
      if (y < cells[at + 1]) cells[at + 1] = y
      for (let field = 0; field < LABEL_FIELDS; field++)
        if (values[from + field] > cells[at + 2 + field])
          cells[at + 2 + field] = values[from + field]
    }
    this.rest = this.unplaced = unplaced
    // Counting sort. Filling from the back leaves each start in place.
    let sum = 0
    for (let cell = 0; cell < starts.length; cell++)
      starts[cell] = sum += starts[cell]
    for (let i = count - 1; i >= 0; i--)
      if (owners[i]) order[--starts[cellOf[i]]] = i
  }

  /** Switches to other arrays with the same base records. */
  update(
    { changed: labels }: RecordChanges<RenderLabel>,
    { changed: nodes }: RecordChanges<RenderNode>
  ): void {
    if (labels === this.changedLabels && nodes === this.changedNodes) return
    this.changedLabels = labels
    this.changedNodes = nodes
    this.active = null
    const { owners, values, replaced } = this
    for (const [at, old] of replaced) {
      owners[at] = old.owner
      values.set(old.values, at * LABEL_FIELDS)
      this.blocks?.sizes.fill(0, at * 3, at * 3 + 3)
    }
    replaced.clear()
    const places = new Set(labels.keys())
    for (const place of nodes.keys())
      for (const at of this.labelsOf(this.nodes[place].key)) places.add(at)
    for (const at of places) {
      this.blocks?.sizes.fill(0, at * 3, at * 3 + 3)
      const owner = owners[at]
      if (!owner) continue
      const from = at * LABEL_FIELDS,
        to = from + LABEL_FIELDS
      replaced.set(at, { owner, values: values.slice(from, to) })
      owners[at] = undefined
      values.fill(0, from, to)
    }
    this.touched = new Set(places)
    // Includes labels that were hidden before.
    for (const at of places) if (this.isUnplaced(at)) places.delete(at)
    this.rest = places.size > 0 ? [...this.unplaced, ...places] : this.unplaced
  }

  /** Binary search, because the list is in label order. */
  private isUnplaced(at: number): boolean {
    let low = 0,
      high = this.unplaced.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (this.unplaced[middle] < at) low = middle + 1
      else high = middle
    }
    return this.unplaced[low] === at
  }

  private labelsOf(nodeKey: string): readonly number[] {
    let known = this.labelsByNode
    if (!known) {
      const groups = new Map<string, number[]>()
      this.labels.forEach(({ ownerType, ownerKey }, at) => {
        if (ownerType !== 'node') return
        const group = groups.get(ownerKey)
        if (group) group.push(at)
        else groups.set(ownerKey, [at])
      })
      known = this.labelsByNode = groups
    }
    return known.get(nodeKey) ?? []
  }

  /**
   * Width and height of the blocks measured so far, and their offset from the
   * node's border, by position. They are zero until measured, and start over
   * with a new layout cache or new options.
   */
  measured(cache: object, options: string): Float64Array {
    if (this.blocks?.cache !== cache || this.blocks.options !== options) {
      const sizes =
        this.blocks?.sizes.fill(0) ?? new Float64Array(this.labels.length * 3)
      this.blocks = { cache, options, sizes }
    }
    return this.blocks.sizes
  }

  /**
   * Sorted positions of the indexed labels that may be on screen, if `ordinary`
   * labels show, without `hidden` and with `extra` ones.
   */
  select(
    view: LabelView,
    ordinary: boolean,
    hidden: Iterable<number>,
    extra: Iterable<number>
  ): Uint32Array {
    const { bits, found, cells, starts, order } = this
    if (ordinary)
      for (let cell = 0; cell + 1 < starts.length; cell++) {
        const at = cell * CELL_FIELDS
        const end = starts[cell + 1]
        if (starts[cell] < end && !view.outside(cells, at + 2, at))
          for (let i = starts[cell]; i < end; i++)
            bits[order[i] >>> 5] |= 1 << (order[i] & 31)
      }
    for (const index of this.replaced.keys())
      bits[index >>> 5] &= ~(1 << (index & 31))
    for (const index of hidden) bits[index >>> 5] &= ~(1 << (index & 31))
    for (const index of extra) bits[index >>> 5] |= 1 << (index & 31)
    return found.subarray(0, readBits(bits, found))
  }

  /**
   * Puts selected positions in the order in which labels get their place. The
   * order of the original labels is kept, so a frame only reads it.
   */
  byWeight(
    selected: ArrayLike<number>,
    labels: readonly RenderLabel[],
    nodes: readonly RenderNode[],
    edges: readonly RenderEdge[]
  ): Uint32Array {
    const { base } = recordChanges(edges)
    if (this.ranking?.edges !== base) {
      const weigh = createLabelWeights(this.nodes, edges)
      const places = sortByWeight(Array.from(this.labels.keys()), (at) =>
        weigh(this.labels[at], this.owners[at])
      )
      const ranks = new Uint32Array(places.length)
      places.forEach((at, rank) => (ranks[at] = rank))
      this.ranking = { edges: base, ranks, places }
    }
    const { ranks, places } = this.ranking
    const weigh = createLabelWeights(nodes, edges)
    const weighBase = createLabelWeights(this.nodes, edges)
    const moved = new Set<number>()
    for (const at of this.touched)
      if (compareLabelWeights(weigh(labels[at]), weighBase(this.labels[at])))
        moved.add(at)
    const { bits } = this
    const late: number[] = []
    for (let i = 0; i < selected.length; i++) {
      const at = selected[i]
      if (moved.has(at)) late.push(at)
      else bits[ranks[at] >>> 5] |= 1 << (ranks[at] & 31)
    }
    const sorted = new Uint32Array(selected.length)
    let count = readBits(bits, sorted)
    for (let i = 0; i < count; i++) sorted[i] = places[sorted[i]]
    for (const at of late) {
      const weight = weigh(labels[at])
      let low = 0,
        high = count
      while (low < high) {
        const middle = (low + high) >>> 1
        const other = sorted[middle]
        if (
          (compareLabelWeights(weigh(labels[other]), weight) || other - at) < 0
        )
          low = middle + 1
        else high = middle
      }
      sorted.copyWithin(low + 1, low, count++)
      sorted[low] = at
    }
    return sorted
  }

  /** Indexed labels of nodes with an interaction state. */
  activeLabels(
    interaction: RenderSnapshot['interaction']
  ): ReadonlySet<number> {
    if (this.active?.interaction === interaction) return this.active.indexes
    const ids = new Set<GraphId | null>([
      interaction.hoveredNodeId,
      interaction.focusedNodeId,
      interaction.draggingNodeId,
      ...interaction.selectedNodeIds,
      ...interaction.highlightedNodeIds
    ])
    ids.delete(null)
    const indexes = new Set<number>()
    if (ids.size)
      for (let i = 0; i < this.labels.length; i++)
        if (this.owners[i] && ids.has(this.labels[i].ownerId)) indexes.add(i)
    this.active = Object.values(interaction).every(Object.isFrozen)
      ? { interaction, indexes }
      : null
    return indexes
  }
}

/** Moves the numbers of all set bits into a list, and returns their count. */
function readBits(bits: Uint32Array, into: Uint32Array): number {
  let count = 0
  for (let word = 0; word < bits.length; word++) {
    for (let left = bits[word]; left; left &= left - 1)
      into[count++] = word * 32 + 31 - Math.clz32(left & -left)
    bits[word] = 0
  }
  return count
}

const indexes = new WeakMap<object, LabelIndex | object>()

/**
 * The index of these arrays, or null. An animation brings new arrays with every
 * frame, so the index waits until the same ones, or changes of them, come back.
 */
export function labelIndexOf(
  labels: readonly RenderLabel[],
  nodes: readonly RenderNode[]
): LabelIndex | null {
  if (!arePreparedRecords(labels) || !arePreparedRecords(nodes)) return null
  const labelChanges = recordChanges(labels)
  const nodeChanges = recordChanges(nodes)
  const { base } = labelChanges
  let index = indexes.get(base)
  if (!(index instanceof LabelIndex) || index.nodes !== nodeChanges.base) {
    if (index !== nodeChanges.base) {
      indexes.set(base, nodeChanges.base)
      return null
    }
    index = new LabelIndex(base, nodeChanges.base)
    indexes.set(base, index)
  }
  const found = index as LabelIndex
  found.update(labelChanges, nodeChanges)
  return found
}
