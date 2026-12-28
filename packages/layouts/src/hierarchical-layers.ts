import type { Point } from '@graphspotlight/core'
import type { graphlib } from '@dagrejs/dagre'

import { placeAcross } from './hierarchical-across.js'
import { isDue, type Work } from './slices.js'

/** A node of the picture, or a place that an edge takes on its way. */
interface LayerNode {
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
}

interface EdgeLabel {
  readonly weight: number
  readonly width?: number
  readonly height?: number
  points?: readonly Point[]
}

interface LayerEdge {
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
  /** Gives every node its place in the rank as `order`. */
  readonly order: (graph: graphlib.Graph) => Work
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
    const { width, height } = graph.node(key)
    inputs.set(key, {
      ...createNode(key, 0),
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
  yield* rankConnected(nodes, edges, steps.rank)
  if (isDue()) yield
  const { places, steps: links, ways } = splitLongEdges(edges, horizontal)
  const all = [...nodes, ...places]
  if (isDue()) yield
  const layered = asGraph(all, links)
  if (isDue()) yield
  yield* steps.order(layered)
  if (isDue()) yield
  const layers = toLayers(all)
  const loopPlaces = insertLoops(layers, loops)

  let y = 0
  for (const layer of layers) {
    let height = 0
    for (const node of layer) height = Math.max(height, node.height)
    for (const node of layer) node.y = y + height / 2
    y += height + ranksep / 2
  }
  yield* placeAcross(layers, links, {
    nodeGap: nodesep,
    edgeGap: edgesep
  })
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
  rank: LayerSteps['rank']
): Work {
  const root = createNode('_root', 0)
  yield* rank(
    asGraph(
      [...nodes, root],
      [
        ...edges,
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
