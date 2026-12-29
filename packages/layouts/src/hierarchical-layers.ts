import type { Point } from '@graphspotlight/core'
import type { graphlib } from '@dagrejs/dagre'

import { placeAcross } from './hierarchical-across.js'
import {
  BOX_GAP,
  findOwners,
  placeGroups,
  type GroupOwners,
  type GroupLayerOptions
} from './hierarchical-group-layers.js'
import type { OrderTree } from './hierarchical-group-order.js'
import type { GroupBranch } from './hierarchical-groups.js'
import { guessPlaces } from './hierarchical-order.js'
import { isDue, type Work } from './slices.js'
import type { LayoutPadding } from './types.js'

/** A node of the picture, or a place that an edge takes on its way. */
export interface LayerNode {
  readonly key: string
  width: number
  height: number
  rank: number
  order: number
  x: number
  y: number
  /** Set for the places of an edge. `orderRanks` reads it. */
  readonly edgeObj?: LayerEdge
  readonly isDummy: boolean
  readonly room?: LayoutPadding | undefined
}

export interface EdgeLabel {
  readonly weight: number
  readonly width?: number
  readonly height?: number
  points?: readonly Point[]
}

export interface LayerEdge {
  readonly v: string
  readonly w: string
  readonly source: LayerNode
  readonly target: LayerNode
  readonly weight: number
  readonly minlen: number
  /** The edge of the input, which gets the points. */
  readonly label?: EdgeLabel
  readonly isReversed?: boolean
}

export interface LayerSteps {
  /** Gives every node a `rank`. */
  readonly rank: (graph: graphlib.Graph) => Work
  /**
   * Gives every node its place in the rank as `order`. With `tree`, it can also
   * give them one order for all ranks and return `true`.
   */
  readonly order: (graph: graphlib.Graph, tree?: OrderTree) => Work<boolean>
  /** Open groups, each of which gets a box of its own. */
  readonly groups?: LayerGroups | undefined
  /**
   * Gives every node its `x` and `y` around pinned nodes. The picture then stays
   * where these places are.
   */
  readonly place?: PlaceLayers | undefined
}

/** `ways` tell which places in the layers belong to which edge. */
export type PlaceLayers = (
  layers: readonly (readonly LayerNode[])[],
  ways: readonly LayerWay[]
) => Work

export interface LayerWay {
  readonly edge: LayerEdge
  readonly places: readonly LayerNode[]
}

export interface LayerGroups extends Pick<
  GroupLayerOptions,
  'nodeKey' | 'previousPlace' | 'order'
> {
  readonly tree: GroupBranch
  /** Whether groups may move to other ranks to get out of the way of edges. */
  readonly apart: boolean
}

/** Dagre reserves this next to an edge without a label, so next to a loop. */
const LOOP_ROOM = 10

/**
 * Places a connected graph without groups in layers, like Dagre with the same
 * steps for ranks and order, apart from the shorter edges of `placeAcross`.
 * Dagre looks up every value in objects by key and copies the graph several
 * times. Here the nodes and edges stay in lists, which is much faster.
 *
 * Reads and writes the same fields of the graph as `layout` from Dagre. Edge
 * labels have to be centered.
 */
export function* layoutLayers(graph: graphlib.Graph, steps: LayerSteps): Work {
  const { rankdir, ranksep, nodesep, edgesep } = graph.graph() as {
    rankdir: string
    ranksep: number
    nodesep: number
    edgesep: number
  }
  const horizontal = rankdir === 'LR' || rankdir === 'RL'
  const backward = rankdir === 'BT' || rankdir === 'RL'

  // From here on, ranks follow each other from top to bottom.
  const inputs = new Map<string, LayerNode>()
  for (const key of graph.nodes() as string[]) {
    const { width, height, room } = graph.node(key)
    inputs.set(key, {
      ...createNode(key, 0),
      room,
      width: horizontal ? height : width,
      height: horizontal ? width : height
    })
  }
  if (isDue()) yield
  const nodes = [...inputs.values()]
  const loops = new Map<LayerNode, EdgeLabel[]>()
  const forward: LayerEdge[] = []
  for (const edge of graph.edges()) {
    const { v, w } = edge
    const label: EdgeLabel = graph.edge(edge)
    const source = inputs.get(v)!
    const target = inputs.get(w)!
    if (source === target)
      loops.set(source, [...(loops.get(source) ?? []), label])
    // A rank between two ranks leaves room for edge labels.
    else
      forward.push({
        v,
        w,
        source,
        target,
        weight: label.weight,
        minlen: 2,
        label
      })
  }

  if (isDue()) yield
  const edges = withoutCycles(nodes, forward)
  if (isDue()) yield
  yield* rankConnected(
    nodes,
    edges,
    steps.rank,
    steps.groups?.apart && separateRanks(nodes, edges, steps.groups)
  )
  if (isDue()) yield
  const { places, steps: links, ways } = splitLongEdges(edges, horizontal)
  const all = [...nodes, ...places]
  if (isDue()) yield
  const layered = asGraph(all, links)
  if (isDue()) yield
  const { groups } = steps
  const owners = groups && findOwners(all, ways, groups.tree, groups.nodeKey)
  if (isDue()) yield
  const isOrdered = yield* steps.order(layered, owners && toTree(owners))
  if (isDue()) yield
  if (groups !== undefined)
    yield* placeGroups(all, links, ways, owners!, {
      ...groups,
      isOrdered,
      nodeGap: nodesep,
      edgeGap: edgesep,
      sides: horizontal ? ['top', 'bottom'] : ['left', 'right'],
      guessedPlaces:
        groups.previousPlace && guessPlaces(layered, groups.previousPlace)
    })
  const layers = toLayers(all)
  yield* steps.place?.(layers, ways) ?? []
  const loopPlaces = insertLoops(layers, loops)

  const rooms =
    groups &&
    roomForGroups(
      nodes,
      groups,
      layers.length,
      horizontal
        ? backward
          ? ['right', 'left']
          : ['left', 'right']
        : backward
          ? ['bottom', 'top']
          : ['top', 'bottom']
    )
  let y = 0
  /** Where the last node ends, and the last box of a group. */
  let nodeEnd = -Infinity
  let groupEnd = -Infinity
  if (steps.place === undefined)
    layers.forEach((layer, rank) => {
      let height = 0
      for (const node of layer) height = Math.max(height, node.height)
      const { before, after } = rooms?.[rank] ?? NO_ROOM
      // Whatever comes after a group stays out of its box, and the other way
      // round. Bends may be next to it.
      if (layer.some(({ isDummy }) => !isDummy)) {
        const last = before > 0 ? Math.max(nodeEnd, groupEnd) : groupEnd
        y = Math.max(y, last + BOX_GAP + before)
        nodeEnd = y + height
      }
      for (const node of layer) node.y = y + height / 2
      y += height
      if (after > 0) groupEnd = Math.max(groupEnd, y + after)
      y += ranksep / 2
    })
  if (groups === undefined && steps.place === undefined)
    yield* placeAcross(layers, links, {
      nodeGap: nodesep,
      edgeGap: edgesep
    })
  else
    for (const { place, owner } of loopPlaces) {
      place.x = owner.x + owner.width / 2 + LOOP_ROOM
      place.y = owner.y
    }
  if (isDue()) yield

  // Back to the direction of the picture, with the left upper corner at zero.
  const turn = ({ x, y }: Point): Point => {
    const along = backward ? -y : y
    return horizontal ? { x: along, y: x } : { x, y: along }
  }
  let left = Infinity
  let top = Infinity
  const include = (node: LayerNode, aside = 0, size = 1): Point => {
    const { x, y } = turn({ x: node.x + aside, y: node.y })
    const [width, height] = horizontal
      ? [node.height, node.width]
      : [node.width, node.height]
    left = Math.min(left, x - (size * width) / 2)
    top = Math.min(top, y - (size * height) / 2)
    return { x, y }
  }
  const boxes = new Map(
    nodes.map((node) => [node, { ...include(node), node }] as const)
  )
  for (const node of places) if (hasSize(node)) include(node)
  for (const { place } of loopPlaces) include(place, LOOP_ROOM, 0)
  if (steps.place) left = top = 0
  const move = ({ x, y }: Point) => ({ x: x - left, y: y - top })

  for (const [node, middle] of boxes) {
    const output = graph.node(node.key)
    const { x, y } = move(middle)
    output.x = x
    output.y = y
    output.rank = node.rank
    output.order = node.order
  }
  if (isDue()) yield
  for (const { edge, places } of ways) {
    const points = places.map((place) => move(turn(place)))
    const [source, target] = [edge.source, edge.target].map((node) =>
      graph.node(node.key)
    )
    points.unshift(borderPoint(source, points[0] ?? target))
    points.push(borderPoint(target, points[points.length - 1] ?? source))
    edge.label!.points = edge.isReversed ? points.reverse() : points
  }
  for (const { place, owner, label } of loopPlaces) {
    const { x, y } = place
    const halfWidth = owner.width / 2
    const halfHeight = owner.height / 2
    label.points = [
      { x: x + halfWidth, y: y - halfHeight },
      { x: x + halfWidth, y: y - halfHeight },
      { x, y },
      { x: x - halfWidth, y: y + halfHeight },
      { x: x - halfWidth, y: y + halfHeight },
      { x, y },
      { x, y }
    ].map((point) => move(turn(point)))
  }
}

const NO_ROOM = { before: 0, after: 0 }

/** The groups as numbers, for the search. */
function toTree({ branches, owner }: GroupOwners): OrderTree {
  const numbers = new Map(branches.map((branch, at) => [branch, at]))
  return {
    ownerOf: Int32Array.from(owner, (branch) => numbers.get(branch)!),
    parentOf: Int32Array.from(branches, ({ parent }) =>
      parent ? numbers.get(parent)! : -1
    ),
    first: Int32Array.from(branches, ({ first }) => first),
    last: Int32Array.from(branches, ({ last }) => last)
  }
}

/** The space that the borders of groups take before and after each rank. */
function roomForGroups(
  nodes: readonly LayerNode[],
  { tree, nodeKey }: LayerGroups,
  rankCount: number,
  [start, end]: readonly [keyof LayoutPadding, keyof LayoutPadding]
) {
  const rooms = Array.from({ length: rankCount }, () => ({ ...NO_ROOM }))
  const byKey = new Map(nodes.map((node) => [nodeKey(node.key), node]))
  const visit = (branch: GroupBranch): LayerNode[] => {
    const inside = [
      ...branch.nodeKeys.map((key) => byKey.get(key)!),
      ...branch.groups.flatMap(visit)
    ]
    let first = Infinity
    let last = -Infinity
    for (const { rank } of inside) {
      first = Math.min(first, rank)
      last = Math.max(last, rank)
    }
    for (const { rank, room } of inside) {
      const { padding } = branch
      if (rank === first)
        rooms[rank].before = Math.max(
          rooms[rank].before,
          padding[start] - (room?.[start] ?? 0)
        )
      if (rank === last)
        rooms[rank].after = Math.max(
          rooms[rank].after,
          padding[end] - (room?.[end] ?? 0)
        )
    }
    return inside
  }
  visit(tree)
  return rooms
}

function createNode(key: string, rank: number, edgeObj?: LayerEdge): LayerNode {
  return {
    key,
    width: 0,
    height: 0,
    rank,
    order: 0,
    x: 0,
    y: 0,
    isDummy: edgeObj !== undefined,
    ...(edgeObj && { edgeObj })
  }
}

function hasSize({ width, height }: { width?: number; height?: number }) {
  return Boolean(width && height)
}

/** The part of a Dagre graph that the steps for ranks and order use. */
function asGraph(
  nodes: readonly LayerNode[],
  edges: readonly LayerEdge[]
): graphlib.Graph {
  const byKey = new Map(nodes.map((node) => [node.key, node]))
  return {
    graph: () => ({ nodeRankFactor: 1 }),
    nodes: () => nodes.map(({ key }) => key),
    node: (key: string) => byKey.get(key),
    edges: () => edges,
    edge: (edge: LayerEdge) => edge
  } as unknown as graphlib.Graph
}

/** Turns the edges around that lead back to a node on the way to them. */
function withoutCycles(
  nodes: readonly LayerNode[],
  edges: readonly LayerEdge[]
): LayerEdge[] {
  const leaving = new Map(nodes.map((node) => [node, [] as LayerEdge[]]))
  const hasEntering = new Set<LayerNode>()
  for (const edge of edges) {
    leaving.get(edge.source)!.push(edge)
    hasEntering.add(edge.target)
  }
  const back = new Set<LayerEdge>()
  const seen = new Set<LayerNode>()
  const onTheWay = new Set<LayerNode>()
  const visit = (first: LayerNode): void => {
    if (seen.has(first)) return
    seen.add(first)
    onTheWay.add(first)
    const path = [{ node: first, next: 0 }]
    while (path.length > 0) {
      const step = path[path.length - 1]
      const edge = leaving.get(step.node)![step.next++]
      if (edge === undefined) {
        onTheWay.delete(step.node)
        path.pop()
      } else if (onTheWay.has(edge.target)) back.add(edge)
      else if (!seen.has(edge.target)) {
        seen.add(edge.target)
        onTheWay.add(edge.target)
        path.push({ node: edge.target, next: 0 })
      }
    }
  }
  for (const node of nodes) if (!hasEntering.has(node)) visit(node)
  for (const node of nodes) visit(node)
  return [
    ...edges.filter((edge) => !back.has(edge)),
    ...[...back].map((edge) => ({
      ...edge,
      v: edge.w,
      w: edge.v,
      source: edge.target,
      target: edge.source,
      isReversed: true
    }))
  ]
}

/** An edge from one more node to all others connects every graph. */
function* rankConnected(
  nodes: readonly LayerNode[],
  edges: readonly LayerEdge[],
  rank: LayerSteps['rank'],
  fences: Fences | false = false
): Work {
  const root = createNode('_root', 0)
  yield* rank(
    asGraph(
      [...nodes, ...(fences ? fences.nodes : []), root],
      [
        ...edges,
        ...(fences ? fences.edges : []),
        ...nodes.map((target) => ({
          v: root.key,
          w: target.key,
          source: root,
          target,
          weight: 0,
          minlen: 1
        }))
      ]
    )
  )
  const first = nodes.reduce(
    (least, node) => Math.min(least, node.rank),
    Infinity
  )
  for (const node of nodes) node.rank -= first
}

interface Fences {
  readonly nodes: readonly LayerNode[]
  readonly edges: readonly LayerEdge[]
}

/**
 * Lets a group end before anything begins that its edges lead to. Then no edge
 * has to pass a group beside its own. Groups that lead to each other in a
 * circle share their ranks.
 */
function separateRanks(
  nodes: readonly LayerNode[],
  edges: readonly LayerEdge[],
  { tree, nodeKey }: LayerGroups
): Fences {
  const fences = { nodes: [] as LayerNode[], edges: [] as LayerEdge[] }
  const byKey = new Map(nodes.map((node) => [nodeKey(node.key), node]))
  type Unit = LayerNode | GroupBranch
  const parents = new Map<Unit, GroupBranch>()
  const sides = new Map<Unit, readonly [LayerNode, LayerNode]>()
  const connect = (source: LayerNode, target: LayerNode, minlen: number) =>
    fences.edges.push({
      v: source.key,
      w: target.key,
      source,
      target,
      weight: 0,
      minlen
    })
  const enter = (branch: GroupBranch): void => {
    const own = [0, 1].map(() =>
      createNode(`_g${fences.nodes.push(null!)}`, 0)
    ) as [LayerNode, LayerNode]
    fences.nodes.splice(-2, 2, ...own)
    sides.set(branch, own)
    for (const unit of [
      ...branch.nodeKeys.map((key) => byKey.get(key)!),
      ...branch.groups
    ]) {
      parents.set(unit, branch)
      if ('nodeKeys' in unit) enter(unit)
      else sides.set(unit, [unit, unit])
      const [first, last] = sides.get(unit)!
      connect(own[0], first, 0)
      connect(last, own[1], 0)
    }
  }
  enter(tree)
  const chainOf = (node: LayerNode): Unit[] => {
    const chain: Unit[] = []
    for (let at: Unit | undefined = node; at; at = parents.get(at))
      chain.push(at)
    return chain.reverse()
  }
  /** The units that edges lead to, inside every group. */
  const next = new Map<Unit, Set<Unit>>()
  for (const { source, target } of edges) {
    const [from, to] = [chainOf(source), chainOf(target)]
    let depth = 0
    while (from[depth] === to[depth]) depth += 1
    const known = next.get(from[depth])
    if (known) known.add(to[depth])
    else next.set(from[depth], new Set([to[depth]]))
  }
  const visit = (branch: GroupBranch): void => {
    const units: Unit[] = [
      ...branch.nodeKeys.map((key) => byKey.get(key)!),
      ...branch.groups
    ]
    const circles = findCircles(units, (unit) => next.get(unit) ?? [])
    const sizes = new Map<number, number>()
    for (const circle of circles.values())
      sizes.set(circle, (sizes.get(circle) ?? 0) + 1)
    for (const unit of units) {
      for (const other of next.get(unit) ?? [])
        if (circles.get(unit) !== circles.get(other))
          connect(sides.get(unit)![1], sides.get(other)![0], 2)
      // An edge could leave a group in a circle and come back to it.
      if ('nodeKeys' in unit && sizes.get(circles.get(unit)!) === 1) visit(unit)
    }
  }
  visit(tree)
  return fences
}

/** The same number for all that lead to each other (Tarjan). */
function findCircles<Unit>(
  units: readonly Unit[],
  next: (unit: Unit) => Iterable<Unit>
): Map<Unit, number> {
  const circles = new Map<Unit, number>()
  const seen = new Map<Unit, number>()
  const lowest = new Map<Unit, number>()
  const open: Unit[] = []
  for (const first of units) {
    if (seen.has(first)) continue
    const path: { unit: Unit; rest: Iterator<Unit> }[] = []
    const start = (unit: Unit): void => {
      seen.set(unit, seen.size)
      lowest.set(unit, seen.get(unit)!)
      open.push(unit)
      path.push({ unit, rest: next(unit)[Symbol.iterator]() })
    }
    start(first)
    while (path.length > 0) {
      const { unit, rest } = path[path.length - 1]
      const step = rest.next()
      if (!step.done) {
        if (!seen.has(step.value)) start(step.value)
        else if (!circles.has(step.value))
          lowest.set(unit, Math.min(lowest.get(unit)!, seen.get(step.value)!))
        continue
      }
      path.pop()
      const parent = path[path.length - 1]?.unit
      if (parent !== undefined)
        lowest.set(parent, Math.min(lowest.get(parent)!, lowest.get(unit)!))
      if (lowest.get(unit) !== seen.get(unit)) continue
      const circle = seen.get(unit)!
      let member: Unit
      do {
        member = open.pop()!
        circles.set(member, circle)
      } while (member !== unit)
    }
  }
  return circles
}

/** Gives every edge a place in each rank that it passes. */
function splitLongEdges(edges: readonly LayerEdge[], horizontal: boolean) {
  const places: LayerNode[] = []
  const steps: LayerEdge[] = []
  const ways: { edge: LayerEdge; places: LayerNode[] }[] = []
  for (const edge of edges) {
    const { source, target, weight, label } = edge
    const middle = (source.rank + target.rank) / 2
    const own: LayerNode[] = []
    let from = source
    const lead = (to: LayerNode) => {
      steps.push({
        v: from.key,
        w: to.key,
        source: from,
        target: to,
        weight,
        minlen: 1
      })
      from = to
    }
    for (let rank = source.rank + 1; rank < target.rank; rank += 1) {
      const place = createNode(`_d${places.length}`, rank, edge)
      if (rank === middle && hasSize(label!)) {
        place.width = horizontal ? label!.height! : label!.width!
        place.height = horizontal ? label!.width! : label!.height!
      }
      places.push(place)
      own.push(place)
      lead(place)
    }
    lead(target)
    ways.push({ edge, places: own })
  }
  return { places, steps, ways }
}

function toLayers(nodes: readonly LayerNode[]): LayerNode[][] {
  const layers: LayerNode[][] = []
  for (const node of nodes) (layers[node.rank] ??= [])[node.order] = node
  return Array.from(layers, (layer) => layer ?? [])
}

/** Every loop gets a place of its own next to its node. */
function insertLoops(
  layers: LayerNode[][],
  loops: ReadonlyMap<LayerNode, readonly EdgeLabel[]>
) {
  const inserted: { place: LayerNode; owner: LayerNode; label: EdgeLabel }[] =
    []
  if (loops.size === 0) return inserted
  layers.forEach((layer, rank) => {
    layers[rank] = layer.flatMap((owner) => [
      owner,
      ...(loops.get(owner) ?? []).map((label) => {
        const place = {
          ...createNode('', rank),
          width: LOOP_ROOM,
          isDummy: true
        }
        inserted.push({ place, owner, label })
        return place
      })
    ])
    layers[rank].forEach((node, order) => (node.order = order))
  })
  return inserted
}

/** Where a straight line from the center to a point leaves the box. */
function borderPoint(
  { x, y, width, height }: Point & { width: number; height: number },
  to: Point
): Point {
  const dx = to.x - x
  const dy = to.y - y
  const halfWidth = width / 2
  const halfHeight = height / 2
  if (Math.abs(dy) * halfWidth > Math.abs(dx) * halfHeight) {
    const down = dy < 0 ? -halfHeight : halfHeight
    return { x: x + (down * dx) / dy, y: y + down }
  }
  if (dx === 0) return { x, y }
  const right = dx < 0 ? -halfWidth : halfWidth
  return { x: x + right, y: y + (right * dy) / dx }
}
