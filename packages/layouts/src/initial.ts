import { getSourceNodeSize, type Point } from '@graphspotlight/core'
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum
} from 'd3-force'

import { placeTree, turnBranches } from './branches.js'
import { compact, scaleOf } from './compact.js'
import {
  arrangeByDistance,
  buildNeighbors,
  findComponents,
  createRandom,
  type Neighbors
} from './distance-positions.js'
import {
  makeRoomForLabels,
  MAX_EDGES_WITH_LABELS,
  MAX_LABELED_NODES,
  type LabelRoomOptions
} from './edge-label-room.js'
import { applyClusterForces, applyFlatForces } from './flat-forces.js'
import { updateLocally } from './local-update.js'
import { arrangeByMerging } from './multilevel-positions.js'
import { alignWithPrevious } from './previous-positions.js'
import { runInSlices } from './slices.js'
import { canEvenOut, evenOut } from './even-out.js'
import { fanLeaves } from './fan-leaves.js'
import { uncross } from './uncross.js'
import { fitShapeToView } from './view-shape.js'
import {
  createForceLayout,
  createSeededRandom,
  fallbackPosition,
  type ResolvedForceLayoutOptions
} from './force.js'
import type {
  GraphLayout,
  LayoutInput,
  LayoutResult,
  LayoutRunContext,
  LayoutSize
} from './types.js'

/** Room between the circles around two linked nodes. */
const LINK_GAP = 22
/** Room around a node that has its own size. */
const NODE_GAP = 8
/** A node that has no size of its own. */
const USUAL_NODE_SIZE = { width: 32, height: 32 }
/** The forces settle linked nodes slightly farther apart than their target. */
const START_STRETCH = 1.2
/** After the forces, links in new pictures are about this much longer. */
const AIRY_STRETCH = 1.5
/** Separate parts that grew into each other move apart in such steps. */
const PART_GROWTH = 0.05
const MOST_PART_GROWTH = 4
/** Forces in which busy nodes push harder. They take most crossings away. */
const UNFOLDING = { iterations: 200, gravity: 0.3, linLog: false }
/** These forces have no lengths of their own. They expect links about this long. */
const UNFOLDING_LENGTH = 20
/** The nodes start in good places, so the forces only have to refine them. */
const REFINING = {
  ticks: 40,
  centerStrength: 0.02,
  startAlpha: 1,
  finalAlpha: 1e-4
}
/** Beyond this size, fewer steps keep the wait bearable. */
const FULL_TICK_NODES = 5000
const MIN_TICKS = 8
/** How many simple steps to take before the caller may pause the work. */
const ITEMS_PER_TURN = 8192
/** Beyond this size, a faster method with other results takes over. */
const LARGE_NODE_COUNT = 2000
/** A graph with fewer links per node than this is close to a tree. */
const TREE_DENSITY = 1.1
/** Larger trees start from merged neighbors, which takes less time. */
const FULL_TREE_NODES = 5000
/** The neighbors of such a node would start on top of each other. */
const CROWDED_NODE = 200
const FULL_LARGE_TICK_NODES = 25_000
const MIN_LARGE_TICKS = 20
/** Only the last steps have to keep nodes from touching. */
const COLLISION_TICKS = 8
/** Placed nodes are a starting point, but new ones have to find their way. */
const REARRANGING = {
  ticks: 120,
  centerStrength: 0.08,
  startAlpha: 1,
  finalAlpha: 0.063
}
/** Nodes that belong near their earlier places only move to make room. */
const SETTLING = {
  ticks: 40,
  centerStrength: 0.08,
  startAlpha: 0.05,
  finalAlpha: 0.005
}

const REFINING_LARGE = {
  ticks: 40,
  centerStrength: 0.01,
  startAlpha: 0.3,
  finalAlpha: 0.01
}
/** With fewer placed nodes than this, a large graph is arranged anew. */
const MIN_PLACED_SHARE = 0.1
const REARRANGING_LARGE = { ...REFINING_LARGE, startAlpha: 0.6 }
/** Every update runs again, so stronger forces would stretch the graph. */
const SETTLING_LARGE = { ...REFINING_LARGE, startAlpha: 0.08 }

const ORIGIN: Point = { x: 0, y: 0 }

interface Body extends SimulationNodeDatum {
  readonly radius: number
}

export interface InitialLayoutOptions {
  /**
   * Where the nodes were before, by node key. The new result stays close to
   * them, so that people recognize the picture. Nodes still move to make room
   * for changes. Pass positions from an earlier run of this layout, because a
   * very different arrangement is a poor start.
   */
  readonly previousPositions?: ReadonlyMap<string, Point>
  /**
   * Nodes that are in `previousPositions` and whose links or sizes changed
   * since then, by node key. New and removed nodes need no mention. After a
   * small change, only nodes near it move.
   */
  readonly changedNodeKeys?: Iterable<string>
  /**
   * The size of the view that will show the result. The picture is turned and
   * its separate parts are packed so that they fill this shape. Neither happens
   * when some nodes are pinned or already have positions, or with
   * `previousPositions`.
   */
  readonly viewSize?: LayoutSize
  /**
   * How close together the nodes are, from 0 (airy, the default) to 1 (compact).
   * Nodes never overlap because of it. A compact picture shows larger nodes in
   * the same view, but more lines run behind nodes. Use the same value for
   * `previousPositions`. When nodes already have positions, 0 spreads them out
   * again after a compact picture.
   */
  readonly compactness?: number
}

/**
 * The layout that a graph gets when the application chooses none. It places
 * nodes by their distance in the graph, then refines the result with forces
 * that keep room for labels and for nodes with their own size. When some nodes
 * already have positions, it starts from those instead.
 *
 * The same graph and options always get the same result. The work is split into
 * short slices, so the page keeps responding while a large graph is arranged.
 */
export function createInitialLayout<NodeData = unknown, EdgeData = unknown>({
  previousPositions,
  changedNodeKeys,
  viewSize,
  compactness
}: InitialLayoutOptions = {}): GraphLayout<NodeData, EdgeData> {
  if (viewSize && !(viewSize.width > 0 && viewSize.height > 0))
    throw new RangeError('The view size must be larger than zero.')
  if (compactness !== undefined && !(compactness >= 0 && compactness <= 1))
    throw new RangeError('compactness must be a number from 0 to 1.')
  const changed = changedNodeKeys && new Set(changedNodeKeys)
  return Object.freeze({
    name: 'force',
    ...(!previousPositions && {
      configurationKey: [
        'initial',
        ...(viewSize ? [`${viewSize.width}x${viewSize.height}`] : []),
        ...(compactness ? [compactness] : [])
      ].join(':')
    }),
    capabilities: Object.freeze({
      abortSignal: true,
      nodeGeometry: 'optional' as const,
      labelRoom: true
    }),
    async run(
      input: LayoutInput<NodeData, EdgeData>,
      context?: LayoutRunContext
    ) {
      const previous =
        previousPositions &&
        input.nodes.map(({ key }) => previousPositions.get(key))
      return runInSlices(
        arrangeResult(
          input,
          context,
          previous,
          previousPositions && { positions: previousPositions, changed },
          viewSize,
          compactness
        ),
        context?.signal,
        'The initial layout was cancelled.'
      )
    }
  })
}

interface Arranged {
  readonly points: Point[]
  /** Only nodes near a change moved. */
  readonly isLocal?: boolean | undefined
}

interface PreviousPicture {
  readonly positions: ReadonlyMap<string, Point>
  readonly changed: ReadonlySet<string> | undefined
}

function* arrangeResult(
  input: LayoutInput,
  context: LayoutRunContext | undefined,
  previous: readonly (Point | undefined)[] | undefined,
  picture: PreviousPicture | undefined,
  viewSize: LayoutSize | undefined,
  compactness: number | undefined
): Generator<void, LayoutResult> {
  const arranged =
    compactness === undefined
      ? yield* arrange(input, context, previous, picture)
      : yield* arrangeCompact(input, context, previous, picture, compactness)
  const isNew =
    !previous &&
    !context?.fixedNodes &&
    input.nodes.every(({ position }) => position === null)
  const view = isNew ? viewSize : undefined
  const aligned = view
    ? yield* fillView(input, context, arranged.points, view)
    : previous && !context?.fixedNodes && !arranged.isLocal
      ? alignWithPrevious(arranged.points, previous)
      : arranged.points
  const points = yield* fitLabels(input, context, aligned, {
    isNew,
    keepsPlaces: arranged.isLocal,
    view: viewSize
  })
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { x, y } of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw new Error('The initial layout produced a non-finite position.')
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  yield
  return {
    positions: yield* mapInTurns(input.nodes, ({ id, key }, index) => ({
      id,
      key,
      position: points[index]!
    })),
    bounds:
      points.length === 0
        ? null
        : { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
    ...(context?.geometry && { provenance: context.geometry.provenance })
  }
}

/**
 * The forces only know the usual distances. So they get earlier positions as
 * they would be in an airy picture, and the result comes closer together.
 */
function* arrangeCompact(
  input: LayoutInput,
  context: LayoutRunContext | undefined,
  previous: readonly (Point | undefined)[] | undefined,
  picture: PreviousPicture | undefined,
  compactness: number
): Generator<void, Arranged> {
  const fixedNodes = context?.fixedNodes
  // Nodes that are placed need not come from a picture that is as compact.
  const stretch =
    picture || fixedNodes
      ? 1 / scaleOf(compactness)
      : missingLength(input, context)
  const widen = ({ x, y }: Point): Point => ({ x: x * stretch, y: y * stretch })
  const nodes = yield* mapInTurns(input.nodes, (node) =>
    node.position ? { ...node, position: widen(node.position) } : node
  )
  const places =
    picture &&
    new Map(
      yield* mapInTurns(
        [...picture.positions],
        ([key, place]) => [key, widen(place)] as const
      )
    )
  const { points, isLocal } = yield* arrange(
    { ...input, nodes },
    (fixedNodes && {
      ...context,
      fixedNodes: fixedNodes.map((node) => ({
        ...node,
        position: widen(node.position)
      }))
    }) ||
      context,
    previous?.map((place) => place && widen(place)),
    places && { positions: places, changed: picture?.changed },
    true
  )
  if (compactness === 0) return { points, isLocal }
  const rests = new Map<number, Point>()
  const pinned = new Map<number, Point>()
  const pins = new Map(fixedNodes?.map(({ key, position }) => [key, position]))
  for (const [index, { key }] of input.nodes.entries()) {
    const pin = pins.get(key)
    if (pin) pinned.set(index, pin)
    else if (isLocal) {
      const wide = places?.get(key)
      const point = points[index]!
      if (wide && wide.x === point.x && wide.y === point.y)
        rests.set(index, picture!.positions.get(key)!)
    }
  }
  yield
  return {
    points: yield* compact(
      points,
      nodeBodies(input.nodes, context, true),
      compactness,
      rests,
      pinned
    ),
    isLocal
  }
}

/** How much longer the links between placed nodes are in an airy picture. */
function missingLength(
  { nodes, edges }: LayoutInput,
  context: LayoutRunContext | undefined
): number {
  const bodies = nodeBodies(nodes, context)
  let now = 0
  let usual = 0
  for (const [source, target] of linksBetween(nodes, edges)) {
    const a = nodes[source]!.position
    const b = nodes[target]!.position
    if (!a || !b || source === target) continue
    now += Math.hypot(a.x - b.x, a.y - b.y)
    for (const { width, height } of [bodies[source]!, bodies[target]!])
      usual += Math.hypot(width, height) / 2 + NODE_GAP
    usual += LINK_GAP
  }
  return now > 0 ? Math.max(1, (AIRY_STRETCH * usual) / now) : 1
}

/** Turns and packs a new picture so that it fills the view. */
function* fillView(
  { nodes, edges }: LayoutInput,
  context: LayoutRunContext | undefined,
  points: Point[],
  view: LayoutSize
): Generator<void, Point[]> {
  if (points.length < 2) return points
  const links = linksBetween(nodes, edges)
  const bodies = nodeBodies(nodes, context)
  const { points: turned, zoom } = yield* fitShapeToView(
    points,
    links,
    bodies,
    view
  )
  const names = new Map<string, LayoutSize>()
  if (nodes.length <= MAX_LABELED_NODES)
    for (const { ownerType, ownerKey, size } of context?.labelSizes ?? [])
      if (ownerType === 'node') names.set(ownerKey, size)
  if (names.size === 0) return turned
  // Names keep their size on screen. How large they are in the picture is known
  // only now, and they can change which turn is the best.
  const withNames = bodies.map(({ width, height }, index) => {
    const name = names.get(nodes[index]!.key)
    return name
      ? {
          width: Math.max(width, name.width / zoom),
          height: height + (2 * name.height) / zoom
        }
      : { width, height }
  })
  return (yield* fitShapeToView(points, links, withNames, view)).points
}

function linksBetween(
  nodes: LayoutInput['nodes'],
  edges: LayoutInput['edges']
): (readonly [number, number])[] {
  const indexes = new Map(nodes.map(({ key }, index) => [key, index]))
  return edges.flatMap(({ sourceKey, targetKey }) => {
    const source = indexes.get(sourceKey)
    const target = indexes.get(targetKey)
    return source === undefined || target === undefined
      ? []
      : [[source, target] as const]
  })
}

function nodeBodies(
  nodes: LayoutInput['nodes'],
  context: LayoutRunContext | undefined,
  withPadding = false
): LayoutSize[] {
  const measured = new Map(
    context?.geometry?.nodes.map(({ key, size, padding }) => [
      key,
      withPadding
        ? {
            width: size.width + padding.left + padding.right,
            height: size.height + padding.top + padding.bottom
          }
        : size
    ])
  )
  return nodes.map(
    ({ key, attributes }) =>
      measured.get(key) ?? getSourceNodeSize(attributes) ?? USUAL_NODE_SIZE
  )
}

/** Makes room for labels in a graph that is small enough to show them all. */
function* fitLabels(
  { nodes, edges }: LayoutInput,
  context: LayoutRunContext | undefined,
  points: Point[],
  {
    keepsPlaces,
    ...options
  }: LabelRoomOptions & {
    /** Only nodes near a change moved. Names are no reason to move others. */
    readonly keepsPlaces?: boolean
  }
): Generator<void, Point[]> {
  const { labelSizes, fixedNodes } = context ?? {}
  if (!labelSizes || fixedNodes || nodes.length > MAX_LABELED_NODES)
    return points
  const names = new Map<string, LayoutSize>()
  const labels = new Map<string, LayoutSize>()
  for (const { ownerType, ownerKey, size } of labelSizes)
    (ownerType === 'node' ? names : labels).set(ownerKey, size)
  if (edges.length > MAX_EDGES_WITH_LABELS) labels.clear()
  if (keepsPlaces && labels.size === 0) return points
  const indexes = new Map(nodes.map(({ key }, index) => [key, index]))
  return yield* makeRoomForLabels(
    points,
    nodeBodies(nodes, context).map(({ width, height }, index) => ({
      width,
      height,
      name: names.get(nodes[index]!.key)
    })),
    edges.flatMap(({ key, sourceKey, targetKey }) => {
      const source = indexes.get(sourceKey)
      const target = indexes.get(targetKey)
      const label = labels.get(key)
      return source === undefined || target === undefined || !label
        ? []
        : [{ source, target, label }]
    }),
    linksBetween(nodes, edges),
    options
  )
}

/** Like `map`, but lets the caller pause between chunks of items. */
function* mapInTurns<Item, Result>(
  items: readonly Item[],
  map: (item: Item, index: number) => Result
): Generator<void, Result[]> {
  const results: Result[] = []
  for (const [index, item] of items.entries()) {
    results.push(map(item, index))
    if (index % ITEMS_PER_TURN === ITEMS_PER_TURN - 1) yield
  }
  return results
}

function* arrange(
  input: LayoutInput,
  context: LayoutRunContext | undefined,
  previous: readonly (Point | undefined)[] | undefined,
  picture: PreviousPicture | undefined,
  /** Whether placed nodes keep the distances of a new picture. */
  keepsRoom = false
): Generator<void, Arranged> {
  const { nodes } = input
  if (nodes.length === 0) return { points: [] }
  if (nodes.length === 1) return { points: [{ x: 0, y: 0 }] }
  const { options } = createForceLayout({ spacing: 'labels' })
  const indexes = new Map<string, number>()
  yield* mapInTurns(nodes, ({ key }, index) => indexes.set(key, index))
  const measured = new Map(
    context?.geometry?.nodes.map((node) => [node.key, node])
  )
  const radii = yield* mapInTurns(nodes, ({ key, attributes }) => {
    const body = measured.get(key)
    const size = body
      ? {
          width: body.size.width + body.padding.left + body.padding.right,
          height: body.size.height + body.padding.top + body.padding.bottom
        }
      : getSourceNodeSize(attributes)
    return size
      ? Math.max(
          options.collisionRadius,
          Math.hypot(size.width, size.height) / 2 + NODE_GAP
        )
      : options.collisionRadius
  })
  const links: [number, number][] = []
  yield* mapInTurns(input.edges, ({ sourceKey, targetKey }) => {
    const source = indexes.get(sourceKey)
    const target = indexes.get(targetKey)
    if (source !== undefined && target !== undefined && source !== target)
      links.push([source, target])
  })
  const distances = yield* mapInTurns(
    links,
    ([source, target]) => radii[source]! + radii[target]! + LINK_GAP
  )

  const isLarge = nodes.length > LARGE_NODE_COUNT
  if (
    picture &&
    !context?.fixedNodes &&
    nodes.every(({ position }) => position === null)
  ) {
    const lengths = Float64Array.from(distances)
    yield
    const points = yield* updateLocally({
      keys: nodes.map(({ key }) => key),
      links,
      lengths: isLarge
        ? yield* makeRoomAroundBusyNodes(nodes.length, links, radii, lengths)
        : lengths,
      radii,
      charge: options.chargeStrength,
      centerStrength: isLarge
        ? SETTLING_LARGE.centerStrength
        : REFINING.centerStrength,
      previous: picture.positions,
      changed: picture.changed
    })
    if (points) return { points, isLocal: true }
  }
  if (isLarge)
    return {
      points: yield* arrangeLarge(
        nodes,
        links,
        radii,
        Float64Array.from(distances),
        options,
        previous,
        keepsRoom
      )
    }

  const pins = new Map<number, Point>()
  for (const { key, position } of context?.fixedNodes ?? []) {
    const index = indexes.get(key)
    if (index !== undefined) pins.set(index, position)
  }
  const placed = nodes.some(({ position }) => position !== null)
  const usual =
    START_STRETCH *
    (distances.length === 0
      ? options.linkDistance
      : distances.reduce((sum, value) => sum + value, 0) / distances.length)
  const start = placed
    ? nodes.map(
        ({ position }, index) =>
          position ?? fallbackPosition(index, nodes.length, options)
      )
    : yield* arrangeByDistance(
        nodes.length,
        links,
        usual,
        previous,
        undefined,
        undefined,
        pins.size > 0
          ? undefined
          : (part, neighbors, x, y) => unfold(part, neighbors, x, y, usual)
      )

  // Between many circles, turned branches cross as many lines as before.
  const turnsBranches =
    !placed &&
    !previous &&
    pins.size === 0 &&
    links.length < nodes.length * TREE_DENSITY
  if (turnsBranches) yield* turnBranchesOf(start, links, radii, usual, false)
  const center = pins.size > 0 ? moveToPins(start, pins, placed) : ORIGIN
  // The other nodes have to find their way around the pinned ones.
  const settles = !placed && pins.size === 0
  const phase =
    settles || (keepsRoom && !previous)
      ? REFINING
      : previous
        ? SETTLING
        : REARRANGING
  const ticks = Math.max(
    MIN_TICKS,
    Math.round(phase.ticks * Math.min(1, FULL_TICK_NODES / nodes.length))
  )
  if (settles) {
    const x = Float64Array.from(start, (point) => point.x)
    const y = Float64Array.from(start, (point) => point.y)
    yield* applyFlatForces(
      {
        x,
        y,
        mass: new Float64Array(nodes.length).fill(1),
        radius: Float64Array.from(radii)
      },
      {
        source: Uint32Array.from(links, (link) => link[0]),
        target: Uint32Array.from(links, (link) => link[1]),
        weight: new Float64Array(links.length).fill(1),
        length: Float64Array.from(distances)
      },
      {
        ...phase,
        ticks,
        charge: options.chargeStrength,
        collisionTicks: ticks
      }
    )
    yield* evenOutParts(x, y, links, radii, nodeBodies(nodes, context))
    const points = start.map((_, node) => ({ x: x[node]!, y: y[node]! }))
    if (turnsBranches) yield* turnBranchesOf(points, links, radii, usual, true)
    yield* fanLeavesOf(points, links, radii)
    return { points }
  }
  const bodies: Body[] = start.map(({ x, y }, index) => {
    const pin = pins.get(index)
    return {
      x,
      y,
      radius: radii[index]!,
      ...(pin && { fx: pin.x, fy: pin.y })
    }
  })
  const simulation = forceSimulation(bodies)
    .stop()
    .randomSource(createSeededRandom(options.seed))
    .alpha(phase.startAlpha)
    .alphaDecay(1 - Math.pow(phase.finalAlpha / phase.startAlpha, 1 / ticks))
    .force(
      'link',
      forceLink<Body, { source: number; target: number }>(
        links.map(([source, target]) => ({ source, target }))
      ).distance((_link, index) => distances[index]!)
    )
    .force('charge', forceManyBody().strength(options.chargeStrength))
    .force('x', forceX(center.x).strength(phase.centerStrength))
    .force('y', forceY(center.y).strength(phase.centerStrength))
    .force(
      'collision',
      forceCollide<Body>(({ radius }) => radius).strength(0.7)
    )
  for (let tick = 0; tick < ticks; tick++) {
    simulation.tick()
    yield
  }
  return { points: bodies.map(({ x, y }) => ({ x: x!, y: y! })) }
}

function* fanLeavesOf(
  points: Point[],
  links: readonly (readonly [number, number])[],
  radii: readonly number[]
): Generator<void, void> {
  const x = Float64Array.from(points, (point) => point.x)
  const y = Float64Array.from(points, (point) => point.y)
  const neighbors = buildNeighbors(points.length, links)
  yield* fanLeaves(neighbors, links, radii, NODE_GAP, LINK_GAP, x, y)
  for (const index of points.keys())
    points[index] = { x: x[index]!, y: y[index]! }
}

/** Improves every connected part and keeps the parts apart. */
function* evenOutParts(
  x: Float64Array,
  y: Float64Array,
  links: readonly (readonly [number, number])[],
  radii: readonly number[],
  sizes: readonly LayoutSize[]
): Generator<void, void> {
  const neighbors = buildNeighbors(x.length, links)
  const parts = findComponents(x.length, neighbors)
  const partOf = new Uint32Array(x.length)
  const middles: Point[] = []
  for (const [index, part] of parts.entries()) {
    const middleOf = (): Point => ({
      x: averageOf(part.map((node) => x[node]!)),
      y: averageOf(part.map((node) => y[node]!))
    })
    const middle = middleOf()
    if (canEvenOut(part, neighbors)) {
      const before = part.map((node) => ({ x: x[node]!, y: y[node]! }))
      yield* uncross(part, neighbors, x, y)
      // Only this step makes the room that nodes lost while they moved.
      if (!(yield* evenOut(part, neighbors, radii, sizes, x, y)))
        for (const [index, node] of part.entries()) {
          x[node] = before[index]!.x
          y[node] = before[index]!.y
        }
    }
    const moved = middleOf()
    for (const node of part) {
      partOf[node] = index
      x[node]! += middle.x - moved.x
      y[node]! += middle.y - moved.y
    }
    middles.push(middle)
  }
  if (parts.length === 1) return
  let growth = 1
  while (growth < MOST_PART_GROWTH && partsTouch(x, y, partOf, sizes)) {
    for (const [index, middle] of middles.entries())
      for (const node of parts[index]!) {
        x[node]! += PART_GROWTH * middle.x
        y[node]! += PART_GROWTH * middle.y
      }
    growth += PART_GROWTH
    yield
  }
}

/** Whether nodes of different parts are too close to each other. */
function partsTouch(
  x: Float64Array,
  y: Float64Array,
  partOf: Uint32Array,
  sizes: readonly LayoutSize[]
): boolean {
  const widest = sizes.reduce((most, { width }) => Math.max(most, width), 0)
  const order = Uint32Array.from(x.keys()).sort((a, b) => x[a]! - x[b]!)
  for (const [at, node] of order.entries())
    for (let next = at + 1; next < order.length; next++) {
      const other = order[next]!
      const apart = x[other]! - x[node]!
      if (apart >= widest + NODE_GAP) break
      const { width, height } = sizes[node]!
      const size = sizes[other]!
      if (
        partOf[node] !== partOf[other] &&
        apart < (width + size.width) / 2 + NODE_GAP &&
        Math.abs(y[node]! - y[other]!) < (height + size.height) / 2 + NODE_GAP
      )
        return true
    }
  return false
}

function* turnBranchesOf(
  points: Point[],
  links: readonly (readonly [number, number])[],
  radii: readonly number[],
  usual: number,
  keepsApart: boolean
): Generator<void, void> {
  const x = Float64Array.from(points, (point) => point.x)
  const y = Float64Array.from(points, (point) => point.y)
  yield* turnBranches(links, radii, usual, x, y, keepsApart)
  for (const index of points.keys())
    points[index] = { x: x[index]!, y: y[index]! }
}

/**
 * Distances alone put the leaves of a node on top of each other and leave
 * branches crossed. Moves the nodes of a connected part so that they spread out.
 */
function* unfold(
  nodes: readonly number[],
  { offsets, targets }: Neighbors,
  x: Float64Array,
  y: Float64Array,
  /** How long links are, before and after. */
  usual: number
): Generator<void, void> {
  // So few nodes have no crossing to lose.
  if (nodes.length < 4) return
  placeTree(nodes, { offsets, targets }, usual, x, y)
  const places = new Map(nodes.map((node, place) => [node, place]))
  const mass = new Float64Array(nodes.length)
  const source: number[] = []
  const target: number[] = []
  for (const [place, node] of nodes.entries()) {
    // With the number of links itself, links between busy nodes get too long.
    mass[place] = Math.sqrt(offsets[node + 1]! - offsets[node]! + 1)
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++)
      if (targets[at]! > node) {
        source.push(place)
        target.push(places.get(targets[at]!)!)
      }
  }
  const scale = UNFOLDING_LENGTH / usual
  const partX = Float64Array.from(nodes, (node) => x[node]! * scale)
  const partY = Float64Array.from(nodes, (node) => y[node]! * scale)
  yield* applyClusterForces(
    { x: partX, y: partY, mass, radius: new Float64Array(nodes.length) },
    {
      source: Uint32Array.from(source),
      target: Uint32Array.from(target),
      weight: new Float64Array(source.length).fill(1)
    },
    UNFOLDING
  )
  let length = 0
  for (const [link, from] of source.entries())
    length +=
      Math.hypot(
        partX[from]! - partX[target[link]!]!,
        partY[from]! - partY[target[link]!]!
      ) / source.length
  const back = usual / (length || UNFOLDING_LENGTH)
  for (const [place, node] of nodes.entries()) {
    x[node] = partX[place]! * back
    y[node] = partY[place]! * back
  }
}

/**
 * Puts the pinned nodes in place and, unless the others have places already,
 * brings the picture to them. Returns its middle.
 */
function moveToPins(
  points: Point[],
  pins: ReadonlyMap<number, Point>,
  placed: boolean
): Point {
  const move = { x: 0, y: 0 }
  if (!placed)
    for (const [index, pin] of pins) {
      move.x += (pin.x - points[index]!.x) / pins.size
      move.y += (pin.y - points[index]!.y) / pins.size
    }
  for (const [index, { x, y }] of points.entries())
    points[index] = pins.get(index) ?? { x: x + move.x, y: y + move.y }
  return {
    x: averageOf(points.map(({ x }) => x)),
    y: averageOf(points.map(({ y }) => y))
  }
}

/** The same steps for graphs that would keep the page waiting. */
function* arrangeLarge(
  nodes: LayoutInput['nodes'],
  links: readonly (readonly [number, number])[],
  radii: readonly number[],
  distances: Float64Array,
  { linkDistance, chargeStrength }: ResolvedForceLayoutOptions,
  previous: readonly (Point | undefined)[] | undefined,
  keepsRoom: boolean
): Generator<void, Point[]> {
  const count = nodes.length
  const placed = isUsefulStart(nodes)
  const usual = START_STRETCH * (averageOf(distances) || linkDistance)
  const start = placed
    ? yield* placeNearNeighbors(nodes, links)
    : yield* arrangeByDistance(
        count,
        links,
        usual,
        previous,
        (part, neighbors, x, y) =>
          part.length <= FULL_TREE_NODES &&
          part.every(
            (node) =>
              neighbors.offsets[node + 1]! - neighbors.offsets[node]! <
              CROWDED_NODE
          ) &&
          placeTree(part, neighbors, usual, x, y)
            ? unfold(part, neighbors, x, y, usual)
            : arrangeByMerging(
                part,
                neighbors,
                radii,
                LINK_GAP,
                chargeStrength,
                x,
                y
              )
      )
  yield
  const x = Float64Array.from(start, (point) => point.x)
  const y = Float64Array.from(start, (point) => point.y)
  yield
  const source = Uint32Array.from(links, (link) => link[0])
  const target = Uint32Array.from(links, (link) => link[1])
  yield
  const length = yield* makeRoomAroundBusyNodes(count, links, radii, distances)
  yield
  const phase =
    placed && !keepsRoom
      ? REARRANGING_LARGE
      : previous
        ? SETTLING_LARGE
        : REFINING_LARGE
  yield* applyFlatForces(
    {
      x,
      y,
      mass: new Float64Array(count).fill(1),
      radius: Float64Array.from(radii)
    },
    {
      source,
      target,
      weight: new Float64Array(links.length).fill(1),
      length
    },
    {
      ...phase,
      ticks: Math.max(
        MIN_LARGE_TICKS,
        Math.round(phase.ticks * Math.min(1, FULL_LARGE_TICK_NODES / count))
      ),
      charge: chargeStrength,
      collisionTicks: COLLISION_TICKS
    }
  )
  return start.map((_, node) => ({ x: x[node]!, y: y[node]! }))
}

/** The neighbors of a busy node need a circle around it that holds them all. */
function* makeRoomAroundBusyNodes(
  count: number,
  links: readonly (readonly [number, number])[],
  radii: readonly number[],
  distances: Float64Array
): Generator<void, Float64Array> {
  const degree = countNeighbors(count, links)
  yield
  return distances.map((distance, link) => {
    const [a, b] = links[link]!
    const room = Math.max(radii[a]!, radii[b]!)
    return Math.max(
      distance,
      room * Math.sqrt(Math.max(degree[a]!, degree[b]!))
    )
  })
}

/** Several links between the same two nodes count once. */
function countNeighbors(
  nodeCount: number,
  links: readonly (readonly [number, number])[]
): Uint32Array {
  const { offsets, targets } = buildNeighbors(nodeCount, links)
  const counts = new Uint32Array(nodeCount)
  // The last node that counted each neighbor, plus one.
  const seen = new Uint32Array(nodeCount)
  for (let node = 0; node < nodeCount; node++)
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
      const neighbor = targets[at]!
      if (seen[neighbor] === node + 1) continue
      seen[neighbor] = node + 1
      counts[node]!++
    }
  return counts
}

/** A few placed nodes, or a pile of them, say too little about the others. */
function isUsefulStart(nodes: LayoutInput['nodes']): boolean {
  let placed = 0
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { position } of nodes) {
    if (!position) continue
    placed++
    minX = Math.min(minX, position.x)
    minY = Math.min(minY, position.y)
    maxX = Math.max(maxX, position.x)
    maxY = Math.max(maxY, position.y)
  }
  return (
    placed >= nodes.length * MIN_PLACED_SHARE &&
    maxX - minX + maxY - minY >= Math.sqrt(placed) * LINK_GAP
  )
}

/** Puts nodes without a position next to a neighbor that has one. */
function* placeNearNeighbors(
  nodes: LayoutInput['nodes'],
  links: readonly (readonly [number, number])[]
): Generator<void, Point[]> {
  const { offsets, targets } = buildNeighbors(nodes.length, links)
  yield
  const random = createRandom()
  const near = ({ x, y }: Point, reach: number): Point => ({
    x: x + (random() - 0.5) * reach,
    y: y + (random() - 0.5) * reach
  })
  const points: (Point | undefined)[] = yield* mapInTurns(
    nodes,
    ({ position }) =>
      // Nodes in exactly the same place would never come apart.
      position ? near(position, 1) : undefined
  )
  const queue = [...points.keys()].filter((node) => points[node])
  const known = queue.map((node) => points[node]!)
  const center = {
    x: averageOf(known.map(({ x }) => x)),
    y: averageOf(known.map(({ y }) => y))
  }
  yield
  yield* mapInTurns(queue, (node) => {
    for (let at = offsets[node]!; at < offsets[node + 1]!; at++) {
      const neighbor = targets[at]!
      if (points[neighbor]) continue
      points[neighbor] = near(points[node]!, 2 * LINK_GAP)
      queue.push(neighbor)
    }
  })
  const reach = LINK_GAP * 4 * Math.sqrt(nodes.length)
  return yield* mapInTurns(points, (point) => point ?? near(center, reach))
}

function averageOf(values: ArrayLike<number>): number {
  let sum = 0
  for (let index = 0; index < values.length; index++) sum += values[index]!
  return sum / Math.max(1, values.length)
}
