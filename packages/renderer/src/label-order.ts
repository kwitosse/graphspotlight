import type { RenderEdge, RenderLabel, RenderNode } from './contract.js'
import { renderNodesByKey } from './edge-geometry.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import { nodeExtent } from './node-shapes.js'
import { recordChanges } from './record-changes.js'
import type { ViewportSize } from './viewport.js'

/** What decides which of two labels gets its place first. */
export interface LabelWeight {
  readonly priority: number
  readonly isEdge: boolean
  /** Size of the node, in graph units. */
  readonly size: number
  /** Number of edges at the node. */
  readonly edges: number
}

type EdgeCounts = ReadonlyMap<string, number>
const edgeCounts = new WeakMap<object, EdgeCounts>()

function countEdges(edges: readonly RenderEdge[]): EdgeCounts {
  // A changed edge keeps its two nodes, so the original records will do.
  const { base } = recordChanges(edges)
  let counts = edgeCounts.get(base)
  if (counts) return counts
  const result = new Map<string, number>()
  for (const { sourceKey, targetKey } of base) {
    result.set(sourceKey, (result.get(sourceKey) ?? 0) + 1)
    if (targetKey !== sourceKey)
      result.set(targetKey, (result.get(targetKey) ?? 0) + 1)
  }
  counts = result
  if (arePreparedRecords(base)) edgeCounts.set(base, counts)
  return counts
}

/** The side of a square that is as large as the body. */
export function nodeLabelSize(node: RenderNode): number {
  const { x, y } = nodeExtent(node)
  return 2 * Math.sqrt(x * y)
}

/** Weighs labels by their style, the size of their node and its edges. */
export function createLabelWeights(
  nodes: readonly RenderNode[],
  edges: readonly RenderEdge[]
) {
  const counts = countEdges(edges)
  let byKey: ReturnType<typeof renderNodesByKey> | undefined
  return (label: RenderLabel, owner?: RenderNode): LabelWeight => {
    const priority = label.style.priority ?? 0
    if (label.ownerType === 'edge')
      return { priority, isEdge: true, size: 0, edges: 0 }
    const node =
      owner ?? (byKey ??= renderNodesByKey(nodes)).get(label.ownerKey)
    return {
      priority,
      isEdge: false,
      size: node ? nodeLabelSize(node) : 0,
      edges: counts.get(label.ownerKey) ?? 0
    }
  }
}

/** Negative if the label with weight `a` goes first. */
export function compareLabelWeights(a: LabelWeight, b: LabelWeight): number {
  return (
    b.priority - a.priority ||
    Number(a.isEdge) - Number(b.isEdge) ||
    b.size - a.size ||
    b.edges - a.edges
  )
}

/** Sorts places in a list of labels, and keeps the order of equal ones. */
export function sortByWeight(
  places: ArrayLike<number>,
  weightOf: (place: number) => LabelWeight
): Uint32Array {
  const count = places.length
  const weights = Array.from(places, weightOf)
  // Most graphs have few priorities and sizes. One number per label then says
  // it all, and sorting numbers is many times faster than calling a function.
  const groups = new Map<string, { weight: LabelWeight; rank: number }>()
  const groupOf = new Array<{ rank: number }>(count)
  let most = 0
  for (let i = 0; i < count; i++) {
    const weight = weights[i]
    most = Math.max(most, weight.edges)
    const before = weights[i - 1]
    if (
      before?.priority === weight.priority &&
      before.isEdge === weight.isEdge &&
      before.size === weight.size
    ) {
      groupOf[i] = groupOf[i - 1]
      continue
    }
    const key = `${weight.priority} ${weight.isEdge} ${weight.size}`
    let group = groups.get(key)
    if (!group) groups.set(key, (group = { weight, rank: 0 }))
    groupOf[i] = group
  }
  ;[...groups.values()]
    .sort((a, b) => compareLabelWeights(a.weight, b.weight))
    .forEach((group, rank) => (group.rank = rank))
  const step = most + 1
  if (groups.size * step * count > Number.MAX_SAFE_INTEGER)
    return Uint32Array.from(
      Array.from(weights.keys())
        .sort((a, b) => compareLabelWeights(weights[a], weights[b]) || a - b)
        .map((i) => places[i])
    )
  const keys = new Float64Array(count)
  for (let i = 0; i < count; i++)
    keys[i] = (groupOf[i].rank * step + most - weights[i].edges) * count + i
  keys.sort()
  const sorted = new Uint32Array(count)
  for (let i = 0; i < count; i++) sorted[i] = places[keys[i] % count]
  return sorted
}

/** From this size on screen, in CSS pixels, every node may show its name. */
const LARGE_NODE = 10
/** With only tiny nodes, one name for about this many square pixels. */
const AREA_PER_NAME = 90_000
const FEWEST_NAMES = 3

/**
 * Below the usual zoom limit of names, large nodes keep theirs. Of the small
 * ones, only the most important show their name: a few while all are tiny, and
 * more the larger they are drawn.
 */
export class SmallNodeNames {
  private count = 0
  private readonly few: number

  constructor({ width, height }: ViewportSize) {
    this.few = (width * height) / AREA_PER_NAME
  }

  isLarge(size: number): boolean {
    return size >= LARGE_NODE
  }

  /** Whether a node drawn at this size may show its name, too. */
  allows(size: number): boolean {
    return (
      this.isLarge(size) ||
      this.count < Math.max(FEWEST_NAMES, this.few / (1 - size / LARGE_NODE))
    )
  }

  /** Tells that a node of this size shows its name. */
  add(size: number): void {
    if (!this.isLarge(size)) this.count++
  }
}
