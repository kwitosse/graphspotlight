import {
  getSourceNodeSize,
  type InternalGraphId,
  type Point
} from '@graphspotlight/core'

import { buildNeighbors, type Neighbors } from './distance-positions.js'
import { createInitialLayout } from './initial.js'
import { alignWithPrevious } from './previous-positions.js'
import { isDue, runInSlices, type Work } from './slices.js'
import { countCrossings } from './tidy.js'
import {
  runLayout,
  type GraphLayout,
  type LayoutInput,
  type LayoutNodePosition,
  type LayoutRunContext
} from './types.js'

/** Smaller parts have little to gain. */
const SMALLEST_PART = 8
/** Several parts share a step until all nodes moved this far on average. */
const SHARED_MOVE = 0.3
/** A new arrangement has to be better by this much. */
const WORTH_IT = 0.95
/** How many crossings more a better arrangement may have, per crossing. */
const MORE_CROSSINGS = 1.1
/** The same per node, because a part can have almost no crossings before. */
const CROSSINGS_PER_NODE = 0.05
/** How much worse the distances of an untangled part may fit. */
const MORE_ERROR = 0.02
/** What one crossing per edge counts, next to distances that fit badly. */
const CROSSING_COST = 0.1
/** Distances from this many nodes stand in for those from all. */
const MOST_SOURCES = 100
/** A part may push others aside that have fewer nodes than this share. */
const LIGHTER = 0.6
/** Room for a node that has no size of its own. */
const DEFAULT_SIZE = { width: 32, height: 32 }
/** From this ratio of its sides, a node is long. */
const LONG = 1.3
/** Room between the nodes of different parts. */
const GAP = 12
/** Edges count as a row of points this far apart. */
const LINE_STEP = 16
/** How far a part looks for a free place, in mean edge lengths. */
const PART_REACH = 12
const PUSHED_REACH = 40
const REACH_STEP = 0.25

export interface TidyPartsLayoutOptions {
  /**
   * How far all nodes may move on average in one run, as a share of the mean
   * edge length. Parts that would need more stay as they are. No limit unless
   * you set one.
   */
  readonly maxMove?: number
}

/** What one run has changed. */
export interface TidyPartsReport {
  /**
   * How far the picture is from an ideal one, where 0 is best: how badly the
   * distances in it fit those in the graph, from 0 to 1, plus a tenth of the
   * crossings per edge.
   */
  readonly costBefore: number
  /** Equal to `costBefore` when the run found nothing better. */
  readonly costAfter: number
}

export interface TidyPartsLayout<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphLayout<NodeData, EdgeData> {
  /** About the last run that is complete. */
  readonly report: TidyPartsReport | undefined
}

/** Nodes that edges connect, as positions in `snapshot.nodes`. */
interface Part {
  readonly nodes: readonly number[]
  readonly edges: LayoutInput['edges']
  /** The same edges, as positions in `snapshot.nodes`. */
  readonly links: readonly (readonly [number, number])[]
  readonly neighbors: Neighbors
  /** A pinned node is in it. */
  readonly isFixed: boolean
  quality: Quality
}

interface Quality {
  /** How badly drawn distances fit the number of links between nodes. */
  readonly error: number
  readonly crossings: number
  /** Both together. */
  readonly cost: number
}

/**
 * Improves a picture that has changed many times. Small updates keep nodes
 * where people know them, but after many of them the distances in the picture
 * fit the graph worse than in a new one. This arranges one connected part of
 * the graph again with `layout`, turns it to its earlier direction, and leaves
 * it where it was. Small parts share a run. All other nodes stay, apart from
 * smaller parts in the way. A part only changes when its distances or
 * its crossings get better, and neither gets much worse.
 *
 * Run it again for the next step. Parts with a pinned node stay as they are,
 * and so does a graph with open groups. It has the name of `layout`, so both
 * follow the same picture in an engine. Leave `layout` out for the automatic
 * layout.
 */
export function createTidyPartsLayout<NodeData = unknown, EdgeData = unknown>(
  layout: GraphLayout<NodeData, EdgeData> = createInitialLayout(),
  { maxMove = Infinity }: TidyPartsLayoutOptions = {}
): TidyPartsLayout<NodeData, EdgeData> {
  if (typeof layout?.run !== 'function')
    throw new TypeError(
      'createTidyPartsLayout needs a layout such as createInitialLayout().'
    )
  if (!(maxMove > 0)) throw new RangeError('maxMove must be a positive number.')
  let report: TidyPartsReport | undefined
  /** Parts that found nothing better, with their distances at that time. */
  const settled = new Map<string, number>()
  return {
    name: layout.name,
    capabilities: {
      abortSignal: true,
      nodeGeometry: 'optional',
      labelRoom: layout.capabilities?.labelRoom === true,
      previousPositions: true,
      groups: true
    },
    get report() {
      return report
    },
    async run(snapshot, context = {}) {
      const { nodes } = snapshot
      const work = <Result>(steps: Work<Result>) =>
        runInSlices(steps, context.signal, 'Tidying up was cancelled.')
      const before = new Map<string, Point>(
        context.previousPositions?.map(({ key, position }) => [key, position])
      )
      const places = nodes.map(
        ({ key, position }) => before.get(key) ?? position ?? undefined
      )
      const finish = (points: readonly Point[]) => {
        const positions = nodes.map(({ id, key }, index) => ({
          id,
          key,
          position: points[index]!
        }))
        return {
          positions,
          bounds: boundsOf(points),
          ...(context.geometry && { provenance: context.geometry.provenance })
        }
      }
      if (places.includes(undefined))
        throw new Error(
          'createTidyPartsLayout improves a picture, so every node needs a position. Run another layout first.'
        )
      let now = places as Point[]
      const fixed = new Set<string>(context.fixedNodes?.map(({ key }) => key))
      const parts = await work(findParts(snapshot, fixed))
      for (const part of parts)
        part.quality = await work(judge(part, now, snapshot))
      const costOf = () =>
        parts.reduce(
          (sum, { quality, nodes }) => sum + quality.cost * nodes.length,
          0
        ) / Math.max(1, nodes.length)
      const costBefore = costOf()
      const unit = meanLength(snapshot, now)
      const sizes = sizesOf(snapshot, context)
      let moved = 0
      const worst = parts
        .filter(
          (part) =>
            !context.groups?.length &&
            !part.isFixed &&
            part.nodes.length >= SMALLEST_PART &&
            settled.get(describe(part, snapshot)) !== part.quality.cost
        )
        .sort(
          (a, b) =>
            b.quality.cost * b.nodes.length - a.quality.cost * a.nodes.length
        )
      for (const part of worst) {
        const { positions } = await runLayout(
          layout,
          partOf(part, snapshot),
          contextOf(part, snapshot, context)
        )
        const next = await work(
          exchange(part, parts, positions, now, sizes, snapshot, unit)
        )
        const move = next ? meanMove(now, next.places) / unit : 0
        if (!next || move > maxMove) {
          settled.set(describe(part, snapshot), part.quality.cost)
          continue
        }
        if (moved > 0 && moved + move > Math.min(maxMove, SHARED_MOVE)) break
        now = next.places
        part.quality = next.quality
        moved += move
        if (moved >= SHARED_MOVE) break
      }
      report = { costBefore, costAfter: moved > 0 ? costOf() : costBefore }
      return finish(now)
    }
  }
}

function describe({ nodes, edges }: Part, snapshot: LayoutInput): string {
  return `${snapshot.nodes[nodes[0]!]!.key} ${nodes.length} ${edges.length}`
}

function* findParts(
  { nodes, edges }: LayoutInput,
  fixed: ReadonlySet<string>
): Work<Part[]> {
  const indexOf = new Map(nodes.map(({ key }, index) => [key, index]))
  const all = buildNeighbors(
    nodes.length,
    edges.map(({ sourceKey, targetKey }) => [
      indexOf.get(sourceKey)!,
      indexOf.get(targetKey)!
    ])
  )
  const partOf = new Int32Array(nodes.length).fill(-1)
  const members: number[][] = []
  for (let first = 0; first < nodes.length; first++) {
    if (isDue()) yield
    if (partOf[first]! >= 0) continue
    const list = [first]
    partOf[first] = members.length
    for (const node of list)
      for (let at = all.offsets[node]!; at < all.offsets[node + 1]!; at++) {
        const other = all.targets[at]!
        if (partOf[other]! >= 0) continue
        partOf[other] = members.length
        list.push(other)
      }
    members.push(list)
  }
  const inside: LayoutInput['edges'][number][][] = members.map(() => [])
  for (const edge of edges)
    inside[partOf[indexOf.get(edge.sourceKey)!]!]!.push(edge)
  return members.map((list, index) => ({
    nodes: list,
    edges: inside[index]!,
    links: inside[index]!.map(({ sourceKey, targetKey }) => [
      indexOf.get(sourceKey)!,
      indexOf.get(targetKey)!
    ]),
    neighbors: all,
    isFixed: list.some((node) => fixed.has(nodes[node]!.key)),
    quality: { error: 0, crossings: 0, cost: 0 }
  }))
}

/** The part alone, as if nobody had arranged it before. */
function partOf<NodeData, EdgeData>(
  { nodes, edges }: Part,
  snapshot: LayoutInput<NodeData, EdgeData>
): LayoutInput<NodeData, EdgeData> {
  return {
    ...snapshot,
    nodes: nodes.map((node) => ({ ...snapshot.nodes[node]!, position: null })),
    edges: edges as LayoutInput<NodeData, EdgeData>['edges']
  }
}

function contextOf(
  { nodes, edges }: Part,
  snapshot: LayoutInput,
  { geometry, labelSizes, closedGroups, signal }: LayoutRunContext
): LayoutRunContext {
  const keys = new Set<string>([
    ...nodes.map((node) => snapshot.nodes[node]!.key),
    ...edges.map(({ key }) => key)
  ])
  return {
    ...(geometry && {
      geometry: {
        ...geometry,
        nodes: geometry.nodes.filter(({ key }) => keys.has(key))
      }
    }),
    ...(labelSizes && { labelSizes }),
    ...(closedGroups && {
      closedGroups: closedGroups.filter(({ nodeKey }) => keys.has(nodeKey))
    }),
    ...(signal && { signal })
  }
}

/**
 * How badly drawn distances fit the number of links between nodes, at the scale
 * that fits best.
 */
function* distanceError(
  { nodes, neighbors: { offsets, targets } }: Part,
  places: ArrayLike<Point>
): Work<number> {
  const sources = Math.min(MOST_SOURCES, nodes.length)
  let sum = 0
  let squares = 0
  let pairs = 0
  for (let source = 0; source < sources; source++) {
    if (isDue()) yield
    const first = nodes[Math.floor((source * nodes.length) / sources)]!
    const links = new Map([[first, 0]])
    for (const [node, steps] of links) {
      for (let at = offsets[node]!; at < offsets[node + 1]!; at++)
        if (!links.has(targets[at]!)) links.set(targets[at]!, steps + 1)
      if (node === first) continue
      const ratio = distance(places[node]!, places[first]!) / steps
      sum += ratio
      squares += ratio * ratio
      pairs++
    }
  }
  return squares === 0 ? 0 : 1 - (sum * sum) / (squares * pairs)
}

function* judge(
  part: Part,
  places: readonly Point[],
  snapshot: LayoutInput
): Work<Quality> {
  const error = yield* distanceError(part, places)
  const { total } = yield* countCrossings(part.edges, {
    positions: part.nodes.map((node) => ({
      id: snapshot.nodes[node]!.id,
      key: snapshot.nodes[node]!.key,
      position: places[node]!
    })),
    bounds: null
  })
  const cost = error + (CROSSING_COST * total) / Math.max(1, part.edges.length)
  return { error, crossings: total, cost }
}

/** The picture with a new arrangement of this part, if that is better. */
function* exchange(
  part: Part,
  parts: readonly Part[],
  positions: readonly LayoutNodePosition[],
  now: readonly Point[],
  sizes: readonly Size[],
  snapshot: LayoutInput,
  unit: number
): Work<{ readonly places: Point[]; readonly quality: Quality } | undefined> {
  const found = new Map(positions.map(({ key, position }) => [key, position]))
  const align = part.nodes.some((node) => isLong(sizes[node]!))
    ? flipToPrevious
    : alignWithPrevious
  const aligned = align(
    part.nodes.map((node) => found.get(snapshot.nodes[node]!.key)!),
    part.nodes.map((node) => now[node]!)
  )
  const places = [...now]
  part.nodes.forEach((node, index) => {
    places[node] = aligned[index]!
  })
  const old = part.quality
  const quality = yield* judge(part, places, snapshot)
  if (
    quality.cost >= old.cost * WORTH_IT ||
    quality.error > old.error + MORE_ERROR ||
    quality.crossings >
      old.crossings * MORE_CROSSINGS + part.nodes.length * CROSSINGS_PER_NODE
  )
    return undefined
  // Large parts keep their place. This one goes around them, and smaller ones
  // around it.
  const waiting = new Set([part])
  const largest = part.nodes.length * LIGHTER
  const free = new Occupied(
    parts.filter((other) => other !== part),
    places,
    sizes
  )
  const pushed = yield* free.settle(part, PART_REACH, unit, largest)
  if (!pushed) return undefined
  for (const other of pushed) waiting.add(other)
  const taken = new Occupied(
    parts.filter((other) => other === part || !waiting.has(other)),
    places,
    sizes
  )
  for (const other of [...pushed].sort(
    (a, b) => b.nodes.length - a.nodes.length
  )) {
    if (!(yield* taken.settle(other, PUSHED_REACH, unit, 0))) return undefined
    taken.add(other)
  }
  return { places, quality }
}

/** Such nodes would cover each other in an arrangement that is turned. */
const isLong = ({ width, height }: Size) =>
  Math.max(width, height) > LONG * Math.min(width, height)

/** Mirrors and moves an arrangement to where its nodes were, without a turn. */
function flipToPrevious(
  points: readonly Point[],
  previous: readonly Point[]
): Point[] {
  const [from, to] = [middle(points), middle(previous)]
  let along = 0
  let down = 0
  points.forEach(({ x, y }, index) => {
    along += (x - from.x) * (previous[index]!.x - to.x)
    down += (y - from.y) * (previous[index]!.y - to.y)
  })
  const [flipX, flipY] = [along < 0 ? -1 : 1, down < 0 ? -1 : 1]
  return points.map(({ x, y }) => ({
    x: to.x + (x - from.x) * flipX,
    y: to.y + (y - from.y) * flipY
  }))
}

function middle(points: readonly Point[]): Point {
  let [x, y] = [0, 0]
  for (const point of points) {
    x += point.x
    y += point.y
  }
  return { x: x / points.length, y: y / points.length }
}

interface Size {
  readonly width: number
  readonly height: number
}

interface Body extends Size {
  readonly x: number
  readonly y: number
}

/** Which nodes and edges are where, in square cells. */
class Occupied {
  private readonly cells = new Map<string, [body: Body, part: Part][]>()
  private readonly cell: number

  constructor(
    parts: readonly Part[],
    private readonly places: Point[],
    private readonly sizes: readonly Size[]
  ) {
    this.cell = sizes.reduce(
      (most, { width, height }) => Math.max(most, width, height),
      1
    )
    for (const part of parts) this.add(part)
  }

  add(part: Part): void {
    for (const body of this.bodiesOf(part)) {
      const { x, y } = body
      const key = `${Math.floor(x / this.cell)} ${Math.floor(y / this.cell)}`
      const list = this.cells.get(key)
      if (list) list.push([body, part])
      else this.cells.set(key, [[body, part]])
    }
  }

  /** The nodes, and points along the edges between them. */
  private bodiesOf({ nodes, links }: Part): Body[] {
    const bodies = nodes.map((node) => ({
      ...this.places[node]!,
      ...this.sizes[node]!
    }))
    for (const [source, target] of links) {
      const [from, to] = [this.places[source]!, this.places[target]!]
      const count = Math.ceil(distance(from, to) / LINE_STEP)
      for (let at = 1; at < count; at++) {
        const share = at / count
        bodies.push({
          x: from.x + (to.x - from.x) * share,
          y: from.y + (to.y - from.y) * share,
          width: GAP,
          height: GAP
        })
      }
    }
    return bodies
  }

  /**
   * Moves a part to the closest place where it only touches parts with at most
   * this many nodes, and returns those. Undefined when there is no such place.
   */
  *settle(
    part: Part,
    reach: number,
    unit: number,
    largest: number
  ): Work<ReadonlySet<Part> | undefined> {
    const bodies = this.bodiesOf(part)
    for (let radius = 0; radius <= reach; radius += REACH_STEP) {
      const turns = Math.max(1, Math.ceil(radius * 12))
      for (let turn = 0; turn < turns; turn++) {
        if (isDue()) yield
        const angle = (turn / turns) * 2 * Math.PI
        const x = Math.cos(angle) * radius * unit
        const y = Math.sin(angle) * radius * unit
        const touched = this.touching(bodies, x, y, largest)
        if (!touched) continue
        if (radius > 0)
          for (const node of part.nodes) {
            const place = this.places[node]!
            this.places[node] = { x: place.x + x, y: place.y + y }
          }
        return touched
      }
    }
    return undefined
  }

  private touching(
    bodies: readonly Body[],
    dx: number,
    dy: number,
    largest: number
  ): Set<Part> | undefined {
    const touched = new Set<Part>()
    for (const { x: left, y: top, width, height } of bodies) {
      const x = left + dx
      const y = top + dy
      const column = Math.floor(x / this.cell)
      const row = Math.floor(y / this.cell)
      for (let i = column - 1; i <= column + 1; i++)
        for (let j = row - 1; j <= row + 1; j++)
          for (const [other, owner] of this.cells.get(`${i} ${j}`) ?? []) {
            if (
              Math.abs(other.x - x) * 2 >= width + other.width ||
              Math.abs(other.y - y) * 2 >= height + other.height
            )
              continue
            if (owner.isFixed || owner.nodes.length > largest) return undefined
            touched.add(owner)
          }
    }
    return touched
  }
}

function sizesOf(
  { nodes }: LayoutInput,
  { geometry }: LayoutRunContext
): readonly Size[] {
  const measured = new Map<InternalGraphId, Size>(
    geometry?.nodes.map(({ key, size, padding }) => [
      key,
      {
        width: size.width + 2 * Math.max(padding.left, padding.right),
        height: size.height + 2 * Math.max(padding.top, padding.bottom)
      }
    ])
  )
  return nodes.map((node) => {
    const { width, height } =
      measured.get(node.key) ??
      getSourceNodeSize(node.attributes) ??
      DEFAULT_SIZE
    return { width: width + GAP, height: height + GAP }
  })
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function meanMove(before: readonly Point[], after: readonly Point[]): number {
  return (
    after.reduce(
      (sum, place, index) => sum + distance(place, before[index]!),
      0
    ) / Math.max(1, after.length)
  )
}

function meanLength(
  { nodes, edges }: LayoutInput,
  places: readonly Point[]
): number {
  const placeOf = new Map(nodes.map(({ key }, index) => [key, places[index]!]))
  const sum = edges.reduce(
    (total, { sourceKey, targetKey }) =>
      total + distance(placeOf.get(sourceKey)!, placeOf.get(targetKey)!),
    0
  )
  return sum / Math.max(1, edges.length) || 1
}

function boundsOf(points: readonly Point[]) {
  if (points.length === 0) return null
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, y } of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}
