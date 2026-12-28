import { groupedPairs } from './hierarchical-order.js'
import { keepPairs, type RulePair } from './hierarchical-rules.js'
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
  /**
   * For a group that is one box here: the room for its border, which the box
   * includes. The groups around it have room for that border as well.
   */
  readonly room?: LayoutPadding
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

/** The boxes of all groups, measured from the nodes in them. */
export function groupFrames(
  tree: GroupBranch,
  boxes: readonly {
    readonly key: string
    readonly box: { readonly x: number; readonly y: number }
    readonly boxSize: { readonly width: number; readonly height: number }
  }[],
  rooms?: ReadonlyMap<string, LayoutPadding>
) {
  const byKey = new Map(boxes.map((box) => [box.key, box]))
  return tree.groups.flatMap(frames)

  function frames(branch: GroupBranch): {
    box: { x: number; y: number }
    boxSize: { width: number; height: number }
    nodeKeys: Set<string>
  }[] {
    const inner = branch.groups.flatMap(frames)
    const nodeKeys = new Set(branch.nodeKeys)
    for (const frame of inner)
      for (const key of frame.nodeKeys) nodeKeys.add(key)
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const key of nodeKeys) {
      const { box, boxSize } = byKey.get(key)!
      const room = rooms?.get(key) ?? NO_ROOM
      const { padding } = branch
      const side = (name: keyof LayoutPadding) =>
        Math.max(0, padding[name] - room[name])
      left = Math.min(left, box.x - boxSize.width / 2 - side('left'))
      right = Math.max(right, box.x + boxSize.width / 2 + side('right'))
      top = Math.min(top, box.y - boxSize.height / 2 - side('top'))
      bottom = Math.max(bottom, box.y + boxSize.height / 2 + side('bottom'))
    }
    const box = { x: (left + right) / 2, y: (top + bottom) / 2 }
    const boxSize = { width: right - left, height: bottom - top }
    return [{ box, boxSize, nodeKeys }, ...inner]
  }
}

/** A node, a whole group, or the place where the main path passes a rank. */
type UnitId = string | GroupBranch | PathPlace

interface PathPlace {
  readonly rank: number
  readonly across: number
}

/** Something that moves across the ranks as one piece. */
interface Unit {
  readonly id: UnitId
  readonly nodes: readonly PlacedNode[]
  /** The ranks that it touches. */
  readonly first: number
  readonly last: number
  /** Its box across the ranks, with the room of a group. */
  low: number
  high: number
  /** Distance to keep on both sides. */
  readonly margin: number
  /** Where the main path runs through it. */
  line?: number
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
    /** Leaves the distances between the ranks as they are. */
    readonly keepRanks?: boolean
    /** Nodes that keep this order wherever they share a rank. */
    readonly order?: readonly (readonly string[])[]
    /** Nodes whose centers go on one straight line along the ranks. */
    readonly path?: {
      readonly keys: readonly string[]
      /** Distance from the center of a box to the center of its node. */
      readonly offset: (key: string) => number
      /** Room on both sides of the line where it passes a rank. */
      readonly room: number
    }
  }
): void {
  const { horizontal, rankSpacing, nodeSpacing, order = [], path } = options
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
  const parents = new Map<UnitId, GroupBranch>()
  const collectParents = (branch: GroupBranch): void => {
    for (const key of branch.nodeKeys)
      if (branch !== tree) parents.set(key, branch)
    for (const group of branch.groups) {
      if (branch !== tree) parents.set(group, branch)
      collectParents(group)
    }
  }
  if (order.length > 0 || path !== undefined) collectParents(tree)
  const pairs: readonly RulePair<UnitId>[] = groupedPairs<UnitId>(
    order,
    (id) => parents.get(id),
    (id) => rankOf.get(boxes.get(id as string)!)!
  )
  const onPath = new Set<string>()
  /** Places between the nodes of the path, by the group that they are in. */
  const passed = new Map<GroupBranch, PathPlace[]>()
  if (path !== undefined) choosePath(path.keys)
  arrange(tree)
  straighten()

  // Boxes that end in one rank and start in the next one need room for both.
  let position = 0
  if (options.keepRanks) return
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
        id: key,
        nodes: [{ box, rank }],
        first: rank,
        last: rank,
        low: box[across] - box[breadth] / 2,
        high: box[across] + box[breadth] / 2,
        margin: nodeSpacing / 2,
        ...(onPath.has(key) && { line: box[across] + path!.offset(key) })
      })
    }
    for (const place of passed.get(branch) ?? [])
      units.push({
        id: place,
        nodes: [],
        first: place.rank,
        last: place.rank,
        low: place.across,
        high: place.across,
        margin: path!.room,
        line: place.across
      })
    const order = orders.get(branch) ?? inOrder(units)
    orders.set(branch, order)
    const sorted = order.map((index) => units[index])
    spread(sorted)
    const line = alignPath(sorted)
    const nodes = units.flatMap((unit) => unit.nodes)
    const first = Math.min(...units.map((unit) => unit.first))
    const last = Math.max(...units.map((unit) => unit.last))
    const { padding } = branch
    /** What the boxes of a rank do not include yet. */
    const missing = (rank: number, side: typeof start | typeof end) =>
      Math.max(
        ...nodes.flatMap(({ box, rank: own }) =>
          own === rank ? padding[side] - (box.room?.[side] ?? 0) : []
        ),
        0
      )
    ranks[first].before = Math.max(ranks[first].before, missing(first, start))
    ranks[last].after = Math.max(ranks[last].after, missing(last, end))
    let from = Infinity
    let to = -Infinity
    for (const unit of units) {
      from = Math.min(from, unit.low)
      to = Math.max(to, unit.high)
    }
    // Boxes are measured from their nodes, not from the boxes inside them.
    for (const { box } of nodes) {
      const { room = NO_ROOM } = box
      from = Math.min(
        from,
        box[across] - box[breadth] / 2 - Math.max(0, padding[low] - room[low])
      )
      to = Math.max(
        to,
        box[across] + box[breadth] / 2 + Math.max(0, padding[high] - room[high])
      )
    }
    return {
      id: branch,
      nodes,
      first,
      last,
      low: from,
      high: to,
      margin: BOX_GAP / 2,
      ...(line !== undefined && { line })
    }
  }

  /** Finds the nodes of the path and the places where it passes other ranks. */
  function choosePath(keys: readonly string[]): void {
    const nodeAt = new Map<number, string>()
    for (const key of keys) {
      const rank = rankOf.get(boxes.get(key)!)!
      // Of two nodes in one rank, only one can be on the line.
      if (nodeAt.has(rank)) continue
      nodeAt.set(rank, key)
      onPath.add(key)
    }
    const used = [...nodeAt.keys()].sort((a, b) => a - b)
    const groupsAround = (key: string): GroupBranch[] => {
      const around: GroupBranch[] = []
      for (let id: UnitId | undefined = key; id !== undefined;) {
        id = parents.get(id)
        around.push((id as GroupBranch | undefined) ?? tree)
      }
      return around
    }
    used.slice(1).forEach((next, index) => {
      const last = used[index]
      if (next - last < 2) return
      const [from, to] = [last, next].map((rank) => nodeAt.get(rank)!)
      const inside = new Set(groupsAround(to))
      const branch = groupsAround(from).find((group) => inside.has(group))!
      const start = boxes.get(from)![across]
      const step = (boxes.get(to)![across] - start) / (next - last)
      const places = passed.get(branch) ?? []
      passed.set(branch, places)
      for (let rank = last + 1; rank < next; rank++)
        places.push({ rank, across: start + step * (rank - last) })
    })
  }

  /**
   * Puts everything on the path on one line and moves the rest out of the way,
   * without a change to the order. Returns the place of the line.
   */
  function alignPath(units: readonly Unit[]): number | undefined {
    const onLine = unitsOnLine(units)
    if (onLine.size === 0) return undefined
    const lines = [...onLine]
      .flatMap((unit) => (unit.nodes.length > 0 ? unit.line! : []))
      .sort((a, b) => a - b)
    const line = (lines[(lines.length - 1) >> 1] + lines[lines.length >> 1]) / 2
    for (const unit of onLine) moveUnit(unit, line - unit.line!)
    const middle = units.findIndex((unit) => onLine.has(unit))
    for (const direction of [-1, 1] as const) {
      const rest =
        direction > 0 ? units.slice(middle) : units.slice(0, middle).reverse()
      const taken = ranks.map(() => -Infinity)
      const edgeOf = (unit: Unit) =>
        (direction > 0 ? unit.high : -unit.low) + unit.margin
      const take = (unit: Unit, to: number) => {
        for (let rank = unit.first; rank <= unit.last; rank++) taken[rank] = to
      }
      for (const unit of onLine) take(unit, edgeOf(unit))
      for (const unit of rest) {
        if (onLine.has(unit)) continue
        const near = direction > 0 ? unit.low : -unit.high
        let from = near
        for (let rank = unit.first; rank <= unit.last; rank++)
          from = Math.max(from, taken[rank] + unit.margin)
        moveUnit(unit, (from - near) * direction)
        take(unit, edgeOf(unit))
      }
    }
    return line
  }

  /** Units on the path that do not share a rank, those with nodes first. */
  function unitsOnLine(units: readonly Unit[]): Set<Unit> {
    const taken = new Set<number>()
    const chosen = new Set<Unit>()
    const open = units.filter((unit) => unit.line !== undefined)
    open.sort((a, b) => Number(b.nodes.length > 0) - Number(a.nodes.length > 0))
    for (const unit of open) {
      let isFree = true
      for (let rank = unit.first; rank <= unit.last; rank++)
        if (taken.has(rank)) isFree = false
      if (!isFree) continue
      for (let rank = unit.first; rank <= unit.last; rank++) taken.add(rank)
      chosen.add(unit)
    }
    return chosen
  }

  function moveUnit(unit: Unit, by: number): void {
    if (by === 0) return
    unit.low += by
    unit.high += by
    if (unit.line !== undefined) unit.line += by
    for (const { box } of unit.nodes) box[across] += by
  }

  /**
   * Moves everything that is on the path between what stays on its left and
   * what stays on its right, which includes whole groups.
   */
  function splitAtPath(units: readonly Unit[]): Unit[] {
    const onLine = unitsOnLine(units)
    if (onLine.size === 0) return [...units]
    const places = new Map(units.map((unit, at) => [unit, at]))
    const middles = [...onLine].map((unit) => places.get(unit)!)
    middles.sort((a, b) => a - b)
    const middle = middles[middles.length >> 1]
    const isBefore = (unit: Unit): boolean => {
      let votes = 0
      for (const other of onLine)
        if (other.first <= unit.last && unit.first <= other.last)
          votes += places.get(unit)! < places.get(other)! ? 1 : -1
      return votes === 0 ? places.get(unit)! < middle : votes > 0
    }
    const rest = units.filter((unit) => !onLine.has(unit))
    const before = new Set(rest.filter(isBefore))
    return [...before, ...onLine, ...rest.filter((unit) => !before.has(unit))]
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
    const line = new Set([...onPath].map((key) => boxes.get(key)!))
    const lengthOfEdges = () =>
      pairs.reduce((sum, [a, b]) => sum + Math.abs(a[across] - b[across]), 0)
    let shortest = lengthOfEdges()
    let best = all.map((box) => box[across])
    for (let sweep = 0; sweep < SWEEPS; sweep++) {
      const down = sweep % 2 === 0
      for (const rank of down ? ranks : [...ranks].reverse())
        for (const box of rank.boxes) {
          if (line.has(box)) continue
          const near = links
            .get(box)!
            .filter((other) =>
              down
                ? rankOf.get(other)! < rankOf.get(box)!
                : rankOf.get(other)! > rankOf.get(box)!
            )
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
        unit.nodes.length === 0
          ? unit.low
          : unit.nodes.reduce((sum, { box }) => sum + box[across], 0) /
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
    for (const unit of units)
      if (unit.nodes.length === 0 && rows.has(unit.first))
        rows.get(unit.first)!.push({ unit, at: unit.low })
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
    const byId = new Map(units.map((unit) => [unit.id, unit]))
    const wanted = pairs.flatMap(([a, b]): RulePair<Unit>[] => {
      const [first, second] = [byId.get(a), byId.get(b)]
      return first && second ? [[first, second]] : []
    })
    return splitAtPath(keepPairs([...order], wanted)).map((unit) =>
      indexes.get(unit)!
    )
  }

  /**
   * Makes room between units that share a rank. Moving only up or only down is
   * always enough, and so is the middle of both, which moves the least.
   */
  function spread(units: readonly Unit[]): void {
    const down = push(units, 1)
    const up = push([...units].reverse(), -1)
    units.forEach((unit) => {
      moveUnit(unit, (down.get(unit)! + up.get(unit)!) / 2)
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
