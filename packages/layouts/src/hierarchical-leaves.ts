import type { Point } from '@graphspotlight/core'

import type { GroupBranch } from './hierarchical-groups.js'
import type { PreviousPicture } from './hierarchical-previous.js'

/** World units before a block where its edges turn into it, at most. */
const MAX_ENTRY = 10

interface LeafNode {
  readonly key: string
}

interface LeafEdge {
  readonly key: string
  readonly sourceKey: string
  readonly targetKey: string
}

interface LeafBox {
  readonly width: number
  readonly height: number
}

/** Many leaves of one node, which the layout places as one large node. */
export interface LeafBlock {
  readonly key: string
  readonly parentKey: string
  /** Whether the edges lead from the parent to the leaves. */
  readonly outward: boolean
  readonly leafKeys: readonly string[]
  readonly edgeKeys: readonly string[]
  readonly width: number
  readonly height: number
  /** Centers of the leaf boxes, from the center of the block. */
  readonly places: ReadonlyMap<string, Point>
  /** Where the edge of a leaf runs between two columns, across the layers. */
  readonly channels: ReadonlyMap<string, number>
}

export interface LeafBlockOptions {
  readonly perLayer: number
  readonly horizontal: boolean
  /** -1 when the edges run against the axis, from bottom to top for example. */
  readonly forward: 1 | -1
  readonly nodeSpacing: number
  readonly groups: GroupBranch | undefined
  readonly previous: PreviousPicture | undefined
  /** Nodes that cannot be in a block, because a rule names them. */
  readonly isBound: (key: string) => boolean
  /** An edge with a label needs its own room. */
  readonly hasLabel: (edgeKey: string) => boolean
}

/** Finds nodes with more leaves than fit in a layer and arranges the leaves. */
export function createLeafBlocks(
  nodes: readonly LeafNode[],
  edges: readonly LeafEdge[],
  boxes: ReadonlyMap<string, LeafBox>,
  options: LeafBlockOptions
): LeafBlock[] {
  const { perLayer, groups, previous, isBound, hasLabel } = options
  const edgesOf = new Map(nodes.map(({ key }) => [key, [] as LeafEdge[]]))
  for (const edge of edges) {
    edgesOf.get(edge.sourceKey)!.push(edge)
    edgesOf.get(edge.targetKey)!.push(edge)
  }
  const groupOf = new Map<string, GroupBranch>()
  const collect = (branch: GroupBranch): void => {
    for (const key of branch.nodeKeys) groupOf.set(key, branch)
    branch.groups.forEach(collect)
  }
  if (groups !== undefined) collect(groups)

  const families = new Map<
    string,
    Map<GroupBranch | undefined, { key: string; edge: LeafEdge }[]>
  >()
  for (const { key } of nodes) {
    const own = edgesOf.get(key)!
    if (own.length !== 1 || isBound(key) || hasLabel(own[0].key)) continue
    const [edge] = own
    const outward = edge.targetKey === key
    const family = JSON.stringify([
      outward ? edge.sourceKey : edge.targetKey,
      outward
    ])
    const byGroup = families.get(family) ?? new Map()
    families.set(family, byGroup)
    const leaves = byGroup.get(groupOf.get(key)) ?? []
    byGroup.set(groupOf.get(key), leaves)
    leaves.push({ key, edge })
  }

  const blocks: LeafBlock[] = []
  for (const byGroup of families.values())
    for (const leaves of byGroup.values()) {
      if (leaves.length <= perLayer) continue
      const [{ edge }] = leaves
      const outward = edge.targetKey === leaves[0].key
      const away = outward ? 1 : -1
      if (previous !== undefined) sortLikeBefore(leaves, previous, away)
      blocks.push({
        key: `leaves ${blocks.length} of ${outward ? edge.sourceKey : edge.targetKey}\u0000`,
        parentKey: outward ? edge.sourceKey : edge.targetKey,
        outward,
        leafKeys: leaves.map(({ key }) => key),
        edgeKeys: leaves.map((leaf) => leaf.edge.key),
        ...arrange(
          leaves.map(({ key }) => key),
          boxes,
          away * options.forward,
          options
        )
      })
    }
  return blocks
}

/** Known leaves keep their order row by row. New ones follow at the end. */
function sortLikeBefore(
  leaves: { readonly key: string }[],
  previous: PreviousPicture,
  away: number
): void {
  const places = leaves.map(({ key }) => ({
    key,
    along: previous.along(key),
    across: previous.across(key)
  }))
  const order = new Map(
    places
      .sort((a, b) => {
        if (a.along === undefined || b.along === undefined)
          return Number(a.along === undefined) - Number(b.along === undefined)
        const rows = (a.along - b.along) * away
        return Math.abs(rows) > 1e-3 ? rows : a.across! - b.across!
      })
      .map(({ key }, at) => [key, at])
  )
  leaves.sort((a, b) => order.get(a.key)! - order.get(b.key)!)
}

/**
 * Fills rows from the parent outward. Every two columns share a channel, in
 * which the edges run to their row.
 */
function arrange(
  keys: readonly string[],
  boxes: ReadonlyMap<string, LeafBox>,
  away: number,
  { perLayer, horizontal, nodeSpacing }: LeafBlockOptions
): Pick<LeafBlock, 'width' | 'height' | 'places' | 'channels'> {
  const sizeOf = (key: string) => {
    const { width, height } = boxes.get(key)!
    return horizontal
      ? { along: width, across: height }
      : { along: height, across: width }
  }
  // Rows of about the same length, so that no leaf is alone in the last one.
  const count = Math.ceil(keys.length / Math.ceil(keys.length / perLayer))
  const columns: number[] = []
  const rows: number[] = []
  keys.forEach((key, index) => {
    const { along, across } = sizeOf(key)
    const column = index % count
    const row = Math.floor(index / count)
    columns[column] = Math.max(columns[column] ?? 0, across)
    rows[row] = Math.max(rows[row] ?? 0, along)
  })
  // A single column has its channel on one side. The same room on the other
  // side keeps the block in the middle below its parent.
  const side = count === 1 ? nodeSpacing / 2 : 0
  const centersOf = (sizes: readonly number[], gap: number, start: number) => {
    let end = start - gap
    const centers = sizes.map((size) => {
      const center = end + gap + size / 2
      end = center + size / 2
      return center
    })
    return { centers, end }
  }
  const across = centersOf(columns, nodeSpacing, side)
  const along = centersOf(rows, nodeSpacing / 2, 0)
  const breadth = across.end + side
  const length = along.end
  const places = new Map<string, Point>()
  const channels = new Map<string, number>()
  keys.forEach((key, index) => {
    const column = index % count
    const row = Math.floor(index / count)
    const x = across.centers[column] - breadth / 2
    const y = (along.centers[row] - length / 2) * away
    places.set(key, horizontal ? { x: y, y: x } : { x, y })
    // The channel of a pair lies between its columns. A last column without a
    // partner uses the gap before it.
    const isFirst = column % 2 === 0 && column + 1 < count
    channels.set(
      key,
      isFirst
        ? x + columns[column] / 2 + nodeSpacing / 2
        : x - columns[column] / 2 - (count === 1 ? side : nodeSpacing / 2)
    )
  })
  return {
    width: horizontal ? length : breadth,
    height: horizontal ? breadth : length,
    places,
    channels
  }
}

/** Replaces the leaves in blocks with one node and one edge for each block. */
export function foldLeaves<N extends LeafNode, E extends LeafEdge>(
  nodes: readonly N[],
  edges: readonly E[],
  blocks: readonly LeafBlock[]
): { nodes: (N | LeafNode)[]; edges: (E | LeafEdge)[] } {
  const blockOf = new Map(
    blocks.flatMap((block) => block.leafKeys.map((key) => [key, block]))
  )
  const seen = new Set<LeafBlock>()
  const isFirst = (block: LeafBlock) => !seen.has(block) && seen.add(block)
  const foldedNodes = nodes.flatMap((node): (N | LeafNode)[] => {
    const block = blockOf.get(node.key)
    if (block === undefined) return [node]
    return isFirst(block) ? [{ key: block.key }] : []
  })
  seen.clear()
  const foldedEdges = edges.flatMap((edge): (E | LeafEdge)[] => {
    const block = blockOf.get(edge.targetKey) ?? blockOf.get(edge.sourceKey)
    if (block === undefined) return [edge]
    const { key, parentKey, outward } = block
    return isFirst(block)
      ? [
          {
            key,
            sourceKey: outward ? parentKey : key,
            targetKey: outward ? key : parentKey
          }
        ]
      : []
  })
  return { nodes: foldedNodes, edges: foldedEdges }
}

/** The same groups with blocks in the place of their leaves. */
export function foldGroups(
  branch: GroupBranch,
  blocks: readonly LeafBlock[]
): GroupBranch {
  const blockOf = new Map(
    blocks.flatMap(({ key, leafKeys }) => leafKeys.map((leaf) => [leaf, key]))
  )
  const fold = ({
    id,
    padding,
    groups,
    nodeKeys
  }: GroupBranch): GroupBranch => ({
    id,
    padding,
    groups: groups.map(fold),
    nodeKeys: [...new Set(nodeKeys.map((key) => blockOf.get(key) ?? key))]
  })
  return fold(branch)
}

/** A block is where its known leaves were. */
export function foldPrevious(
  previous: PreviousPicture,
  blocks: readonly LeafBlock[]
): PreviousPicture {
  const leavesOf = new Map(blocks.map(({ key, leafKeys }) => [key, leafKeys]))
  const middle =
    (place: (key: string) => number | undefined) =>
    (key: string): number | undefined => {
      const leaves = leavesOf.get(key)
      if (leaves === undefined) return place(key)
      const known = leaves.flatMap((leaf) => place(leaf) ?? [])
      return known.length > 0
        ? known.reduce((sum, value) => sum + value, 0) / known.length
        : undefined
    }
  return {
    ...previous,
    across: middle(previous.across),
    along: middle(previous.along)
  }
}

/**
 * Continues a route that leads from the parent to a channel of the block.
 * Returns the points from the parent to the center of the leaf.
 */
export function enterBlock(
  route: readonly Point[],
  block: {
    readonly center: Point
    readonly width: number
    readonly height: number
  },
  channel: number,
  leaf: Point,
  { horizontal, rankSpacing }: { horizontal: boolean; rankSpacing: number }
): Point[] {
  const before = route[route.length - 2]
  const half = (horizontal ? block.width : block.height) / 2
  const [center, from, end] = horizontal
    ? [block.center.x, before.x, leaf.x]
    : [block.center.y, before.y, leaf.y]
  const across = (horizontal ? block.center.y : block.center.x) + channel
  const entry =
    center -
    Math.sign(center - from) * (half + Math.min(MAX_ENTRY, rankSpacing / 4))
  const point = (along: number): Point =>
    horizontal ? { x: along, y: across } : { x: across, y: along }
  return [...route.slice(0, -1), point(entry), point(end), leaf]
}
