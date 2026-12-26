import { validateFiniteNumber } from './utils.js'
import type { LayoutGroup, LayoutPadding } from './types.js'

/** Room between the box of a group and whatever is next to it. */
const BOX_GAP = 20

/** Passes that shorten edges between groups, alternately down and up. */
const SWEEPS = 12

/** A node box that Dagre placed. Its center moves in place. */
export interface GroupedBox {
  x: number
  y: number
  readonly width: number
  readonly height: number
}

/** An open group with at least one node, or the space around all groups. */
export interface GroupBranch {
  /** Empty for the space around all groups. */
  readonly id: string
  readonly padding: LayoutPadding
  readonly groups: GroupBranch[]
  /** Nodes that are in this group, but in none of the groups inside it. */
  readonly nodeKeys: string[]
}

const NO_ROOM: LayoutPadding = { top: 0, right: 0, bottom: 0, left: 0 }

/**
 * Sorts nodes into their innermost group. Unknown nodes and parents are left
 * out. Returns undefined when no group has a node.
 */
export function createGroupTree(
  groups: readonly LayoutGroup[] | undefined,
  nodes: readonly { readonly key: string }[]
): GroupBranch | undefined {
  if (!groups?.length) return undefined
  const byId = new Map(groups.map((group) => [group.id, group]))
  if (byId.size < groups.length)
    throw new Error('Layout group ids must be unique.')
  const owners = new Map<string, { group: LayoutGroup; depth: number }>()
  for (const group of groups) {
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const room = group.padding[side]
      validateFiniteNumber(room, `Layout group ${side} padding`)
      if (room < 0)
        throw new RangeError(
          `Layout group ${side} padding must not be negative.`
        )
    }
    let depth = 0
    for (
      let outer = parentOf(group);
      outer !== undefined;
      outer = parentOf(outer)
    )
      if (++depth > groups.length)
        throw new Error('Layout group parents form a cycle.')
    for (const key of group.nodeKeys)
      if (depth >= (owners.get(key)?.depth ?? 0))
        owners.set(key, { group, depth })
  }
  const root: GroupBranch = {
    id: '',
    padding: NO_ROOM,
    groups: [],
    nodeKeys: []
  }
  const branches = new Map<string, GroupBranch>()
  const branchOf = (group: LayoutGroup | undefined): GroupBranch => {
    if (group === undefined) return root
    let branch = branches.get(group.id)
    if (branch === undefined) {
      branch = {
        id: group.id,
        padding: group.padding,
        groups: [],
        nodeKeys: []
      }
      branches.set(group.id, branch)
      branchOf(parentOf(group)).groups.push(branch)
    }
    return branch
  }
  for (const { key } of nodes)
    branchOf(owners.get(key)?.group).nodeKeys.push(key)
  return branches.size > 0 ? root : undefined

  function parentOf({ parentId }: LayoutGroup): LayoutGroup | undefined {
    return parentId === undefined ? undefined : byId.get(parentId)
  }
}

/** A node or a whole group, which moves across the ranks as one piece. */
interface Unit {
  readonly nodes: readonly PlacedNode[]
  /** The ranks that it touches. */
  readonly first: number
  readonly last: number
  /** Its box across the ranks, with the room of a group. */
  low: number
  high: number
  /** Distance to keep on both sides. */
  readonly margin: number
}

interface PlacedNode {
  readonly box: GroupedBox
  readonly rank: number
}

/**
 * Moves the nodes that Dagre placed until no group box overlaps another box or
 * a node outside the group. Ranks keep their order, and so do the nodes of a
 * rank as far as possible. Each group moves as one piece, so edges that are
 * straight inside a group stay straight.
 */
export function separateGroups(
  tree: GroupBranch,
  boxes: ReadonlyMap<string, GroupedBox>,
  edges: readonly { readonly sourceKey: string; readonly targetKey: string }[],
  options: {
    readonly horizontal: boolean
    readonly rankSpacing: number
    readonly nodeSpacing: number
  }
): void {
  const { horizontal, rankSpacing, nodeSpacing } = options
  const [along, across] = horizontal
    ? (['x', 'y'] as const)
    : (['y', 'x'] as const)
  const [length, breadth] = horizontal
    ? (['width', 'height'] as const)
    : (['height', 'width'] as const)
  const [start, end, low, high] = horizontal
    ? (['left', 'right', 'top', 'bottom'] as const)
    : (['top', 'bottom', 'left', 'right'] as const)

  // Dagre centers the nodes of a rank on one line.
  const ranks: { boxes: GroupedBox[]; before: number; after: number }[] = []
  const rankOf = new Map<GroupedBox, number>()
  let line = -Infinity
  for (const box of [...boxes.values()].sort((a, b) => a[along] - b[along])) {
    if (box[along] - line > 1e-3) ranks.push({ boxes: [], before: 0, after: 0 })
    line = box[along]
    ranks[ranks.length - 1].boxes.push(box)
    rankOf.set(box, ranks.length - 1)
  }

  const orders = new Map<GroupBranch, readonly number[]>()
  arrange(tree)
  straighten()

  // Boxes that end in one rank and start in the next one need room for both.
  let position = 0
  ranks.forEach(({ boxes, before }, index) => {
    const half = Math.max(...boxes.map((box) => box[length])) / 2
    if (index > 0) {
      const room = ranks[index - 1].after + before
      position += Math.max(rankSpacing, room > 0 ? room + BOX_GAP : 0)
    }
    for (const box of boxes) box[along] = position + half
    position += 2 * half
  })

  function arrange(branch: GroupBranch): Unit {
    const units = branch.groups.map(arrange)
    for (const key of branch.nodeKeys) {
      const box = boxes.get(key)!
      const rank = rankOf.get(box)!
      units.push({
        nodes: [{ box, rank }],
        first: rank,
        last: rank,
        low: box[across] - box[breadth] / 2,
        high: box[across] + box[breadth] / 2,
        margin: nodeSpacing / 2
      })
    }
    const order = orders.get(branch) ?? inOrder(units)
    orders.set(branch, order)
    spread(order.map((index) => units[index]))
    const nodes = units.flatMap((unit) => unit.nodes)
    const first = Math.min(...units.map((unit) => unit.first))
    const last = Math.max(...units.map((unit) => unit.last))
    const { padding } = branch
    ranks[first].before = Math.max(ranks[first].before, padding[start])
    ranks[last].after = Math.max(ranks[last].after, padding[end])
    let from = Infinity
    let to = -Infinity
    for (const unit of units) {
      from = Math.min(from, unit.low)
      to = Math.max(to, unit.high)
    }
    // Boxes are measured from their nodes, not from the boxes inside them.
    for (const { box } of nodes) {
      from = Math.min(from, box[across] - box[breadth] / 2 - padding[low])
      to = Math.max(to, box[across] + box[breadth] / 2 + padding[high])
    }
    return { nodes, first, last, low: from, high: to, margin: BOX_GAP / 2 }
  }

  /**
   * Pulls connected nodes toward one line, rank by rank, and makes room again.
   * The orders stay, so this only shortens edges. The best picture wins.
   */
  function straighten(): void {
    const all = [...boxes.values()]
    const links = new Map(all.map((box) => [box, [] as GroupedBox[]]))
    const pairs: [GroupedBox, GroupedBox][] = []
    for (const { sourceKey, targetKey } of edges) {
      const source = boxes.get(sourceKey)!
      const target = boxes.get(targetKey)!
      if (source === target) continue
      pairs.push([source, target])
      links.get(source)!.push(target)
      links.get(target)!.push(source)
    }
    const lengthOfEdges = () =>
      pairs.reduce((sum, [a, b]) => sum + Math.abs(a[across] - b[across]), 0)
    let shortest = lengthOfEdges()
    let best = all.map((box) => box[across])
    for (let sweep = 0; sweep < SWEEPS; sweep++) {
      const down = sweep % 2 === 0
      for (const rank of down ? ranks : [...ranks].reverse())
        for (const box of rank.boxes) {
          const near = links
            .get(box)!
            .filter((other) => rankOf.get(other)! < rankOf.get(box)! === down)
            .map((other) => other[across])
            .sort((a, b) => a - b)
          if (near.length > 0)
            box[across] =
              (near[(near.length - 1) >> 1] + near[near.length >> 1]) / 2
        }
      arrange(tree)
      const total = lengthOfEdges()
      if (total < shortest) {
        shortest = total
        best = all.map((box) => box[across])
      }
    }
    all.forEach((box, index) => {
      box[across] = best[index]
    })
  }

  /** One order for all ranks, as close as possible to that of every rank. */
  function inOrder(units: readonly Unit[]): number[] {
    const middle = new Map(
      units.map((unit) => [
        unit,
        unit.nodes.reduce((sum, { box }) => sum + box[across], 0) /
          unit.nodes.length
      ])
    )
    const rows = new Map<number, { unit: Unit; at: number }[]>()
    for (const unit of units)
      for (const { box, rank } of unit.nodes) {
        const row = rows.get(rank) ?? []
        row.push({ unit, at: box[across] })
        rows.set(rank, row)
      }
    const before = new Map(units.map((unit) => [unit, new Set<Unit>()]))
    for (const row of rows.values()) {
      row.sort((a, b) => a.at - b.at)
      for (let index = 1; index < row.length; index++)
        before.get(row[index].unit)!.add(row[index - 1].unit)
    }
    const order = new Set<Unit>()
    const open = [...units].sort((a, b) => middle.get(b)! - middle.get(a)!)
    const seen = new Set<Unit>()
    // Everything that comes before a unit in some rank goes first. In a circle,
    // the one that was reached first loses.
    while (open.length > 0) {
      const unit = open[open.length - 1]
      const waiting = seen.has(unit)
        ? []
        : [...before.get(unit)!].filter((other) => !seen.has(other))
      seen.add(unit)
      if (waiting.length > 0)
        open.push(...waiting.sort((a, b) => middle.get(b)! - middle.get(a)!))
      else {
        open.pop()
        order.add(unit)
      }
    }
    const indexes = new Map(units.map((unit, index) => [unit, index]))
    return [...order].map((unit) => indexes.get(unit)!)
  }

  /**
   * Makes room between units that share a rank. Moving only up or only down is
   * always enough, and so is the middle of both, which moves the least.
   */
  function spread(units: readonly Unit[]): void {
    const down = push(units, 1)
    const up = push([...units].reverse(), -1)
    units.forEach((unit) => {
      const by = (down.get(unit)! + up.get(unit)!) / 2
      if (by === 0) return
      unit.low += by
      unit.high += by
      for (const { box } of unit.nodes) box[across] += by
    })
  }

  function push(units: readonly Unit[], direction: 1 | -1): Map<Unit, number> {
    const taken = ranks.map(() => -Infinity)
    return new Map(
      units.map((unit) => {
        const near = direction > 0 ? unit.low : -unit.high
        let from = near
        for (let rank = unit.first; rank <= unit.last; rank++)
          from = Math.max(from, taken[rank] + unit.margin)
        const to = from + unit.high - unit.low + unit.margin
        for (let rank = unit.first; rank <= unit.last; rank++) taken[rank] = to
        return [unit, (from - near) * direction]
      })
    )
  }
}
