import {
  getSourceNodeSize,
  type GraphEdge,
  type GraphNode,
  type Point
} from '@graphspotlight/core'

import { createLayoutAbortError } from '../abort-error.js'
import { freezeLayoutGeometrySnapshot } from '../geometry.js'
import type { TreeLayoutDirection } from '../tree.js'
import type {
  GraphLayout,
  LayoutCapabilities,
  LayoutEdgeRoute,
  LayoutGroup,
  LayoutInput,
  LayoutNodeGeometry,
  LayoutResult,
  LayoutRunContext,
  LayoutSize
} from '../types.js'
import {
  boundsFromGeometryBoxes,
  boundsFromPoints,
  freezeLayoutResult
} from '../utils.js'

/**
 * A value of each node: the name of a field in its data, or a function. With a
 * field name, two layouts can be compared, so an inline layout in React does not
 * arrange the graph again on every render.
 */
export type NodeField<N, Value> =
  | (unknown extends N ? string : keyof N & string)
  | ((node: GraphNode<N>) => Value)

/** The edge version of `NodeField`. */
export type EdgeField<E, Value> =
  | (unknown extends E ? string : keyof E & string)
  | ((edge: GraphEdge<E>) => Value)

/** Options that all of these layouts share. */
export interface ArrangementOptions {
  /** The middle of the finished picture. Default `{ x: 0, y: 0 }`. */
  readonly center?: Point
  /** Smallest space between two nodes. */
  readonly nodeGap?: number
}

/** An area that belongs to a lane, column, group or node. Draw it behind the graph. */
export interface LayoutRegion {
  /** The value that the nodes in this area share, or the ID of a node. */
  readonly id: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** Set for a round area. */
  readonly radius?: number
  /** 0 for an outer area, 1 for one inside it, and so on. */
  readonly depth: number
}

/** A layout that finishes in the same call. */
export interface DirectLayout<N = unknown, E = unknown> extends GraphLayout<
  N,
  E
> {
  run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext): LayoutResult
}

/** A layout that also reports the areas it made room for. */
export interface RegionLayout<N = unknown, E = unknown> extends DirectLayout<
  N,
  E
> {
  /** The areas of the last run, outer ones first. Empty before the first run. */
  getRegions(): readonly LayoutRegion[]
}

/** A layout that works in short steps, so that the page stays responsive. */
export interface SteppedLayout<N = unknown, E = unknown> extends GraphLayout<
  N,
  E
> {
  run(
    snapshot: LayoutInput<N, E>,
    context?: LayoutRunContext
  ): Promise<LayoutResult>
}

export interface Link<E> {
  readonly source: number
  readonly target: number
  readonly edge: GraphEdge<E>
}

/**
 * What an arrangement works on. Nodes are numbers in input order. It writes the
 * middle of each padded node into `x` and `y`.
 */
export interface Draft<N, E> {
  readonly nodes: readonly GraphNode<N>[]
  /** All edges between two different nodes. */
  readonly links: readonly Link<E>[]
  /** The measured size and padding of each node. */
  readonly boxes: readonly LayoutNodeGeometry[]
  /** The open groups. Empty for layouts without `groups`. */
  readonly groups: readonly LayoutGroup[]
  /** All edges that lead from a node back to itself. */
  readonly loops: readonly Link<E>[]
  /** Sizes with padding. */
  readonly width: Float64Array
  readonly height: Float64Array
  readonly x: Float64Array
  readonly y: Float64Array
  /** Sizes of the names, for a layout with the `labelRoom` capability. */
  readonly names: ReadonlyMap<number, LayoutSize>
  /** The way out of the picture as an angle, for nodes at its border. */
  readonly outward: Map<number, number>
  /** Sizes that the layout gives to nodes instead of taking theirs. */
  readonly sizes: Map<number, LayoutSize>
  /** Makes the picture at least large enough for this box. */
  cover(left: number, top: number, width: number, height: number): void
  /** Adds an area, in the same coordinates as `x` and `y`. */
  region(region: LayoutRegion): void
  /** Bends an edge. The points include both ends. Ignored unless requested. */
  route(link: Link<E>, points: Point[]): void
  /** False when nobody asked for routes. */
  readonly wantsRoutes: boolean
  indexOf(id: unknown): number
}

/** Room for a node that nobody has measured. Most built-in nodes fit into it. */
const DEFAULT_SIZE = 40
/** How long a layout may work before the page gets a turn. */
const TURN_MS = 12

type Box = [left: number, top: number, width: number, height: number]
const NO_PADDING = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 })

interface ArrangementSettings {
  readonly name: string
  readonly options: ArrangementOptions
  /** True for layouts that bend edges. */
  readonly routes?: boolean
  /** True for layouts that keep open groups apart. */
  readonly groups?: boolean
  /** Keeps the coordinates that `place` wrote instead of centering them. */
  readonly keepsOrigin?: boolean
  /** Calls `place` for a graph without nodes too, for areas that stay visible. */
  readonly placesNothing?: boolean
}

function prepare<N, E>(
  { name, routes, groups }: ArrangementSettings,
  snapshot: LayoutInput<N, E>,
  context: LayoutRunContext | undefined
) {
  const { nodes, edges } = snapshot
  const request = context?.output
  if (request?.labelPlacements === 'required')
    throw new Error(`The ${name} layout does not place labels.`)
  if (request?.edgeRoutes === 'required' && !routes)
    throw new Error(`The ${name} layout does not route edges.`)
  const geometry =
    context?.geometry && freezeLayoutGeometrySnapshot(context.geometry)
  const measured = new Map(geometry?.nodes.map((node) => [node.key, node]))
  const boxes = nodes.map(
    ({ id, key, attributes }): LayoutNodeGeometry =>
      measured.get(key) ?? {
        id,
        key,
        size: getSourceNodeSize(attributes) ?? {
          width: DEFAULT_SIZE,
          height: DEFAULT_SIZE
        },
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      }
  )
  const byKey = new Map(nodes.map(({ key }, index) => [key, index]))
  let byId: Map<string, number> | undefined
  const links: Link<E>[] = []
  const loops: Link<E>[] = []
  for (const edge of edges) {
    const source = byKey.get(edge.sourceKey)
    const target = byKey.get(edge.targetKey)
    if (source !== undefined && target !== undefined)
      (source === target ? loops : links).push({ source, target, edge })
  }
  const regions: LayoutRegion[] = []
  const paths: { link: Link<E>; points: Point[] }[] = []
  const covered: Box[] = []
  const wantsRoutes =
    routes === true && (request?.edgeRoutes ?? 'ignore') !== 'ignore'
  const draft: Draft<N, E> = {
    nodes,
    links,
    boxes,
    groups: (groups && context?.groups) || [],
    loops,
    width: Float64Array.from(
      boxes,
      ({ size, padding }) => size.width + padding.left + padding.right
    ),
    height: Float64Array.from(
      boxes,
      ({ size, padding }) => size.height + padding.top + padding.bottom
    ),
    x: new Float64Array(nodes.length),
    y: new Float64Array(nodes.length),
    names: new Map(
      context?.labelSizes?.flatMap(({ ownerType, ownerKey, size }) => {
        const node = ownerType === 'node' ? byKey.get(ownerKey) : undefined
        return node === undefined ? [] : [[node, size]]
      })
    ),
    outward: new Map(),
    sizes: new Map(),
    cover: (...box) => void covered.push(box),
    region: (region) => void regions.push(region),
    route: (link, points) => {
      if (wantsRoutes) paths.push({ link, points })
    },
    wantsRoutes,
    indexOf(id) {
      byId ??= new Map(nodes.map((node, index) => [String(node.id), index]))
      return byId.get(String(id)) ?? -1
    }
  }
  return { draft, boxes, geometry, regions, paths, covered }
}

function finish<N, E>(
  { name, options, keepsOrigin }: ArrangementSettings,
  {
    draft,
    boxes,
    geometry,
    regions,
    paths,
    covered
  }: ReturnType<typeof prepare<N, E>>
): {
  result: LayoutResult
  regions: readonly LayoutRegion[]
  moved: Point
} {
  const { nodes, width, height, x, y, wantsRoutes } = draft
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const cover = (...[left, top, w, h]: Box) => {
    minX = Math.min(minX, left)
    minY = Math.min(minY, top)
    maxX = Math.max(maxX, left + w)
    maxY = Math.max(maxY, top + h)
  }
  nodes.forEach((_, index) =>
    cover(
      x[index]! - width[index]! / 2,
      y[index]! - height[index]! / 2,
      width[index]!,
      height[index]!
    )
  )
  for (const region of regions)
    cover(region.x, region.y, region.width, region.height)
  for (const box of covered) cover(...box)
  if (nodes.length > 0 && !Number.isFinite(minX + minY + maxX + maxY))
    throw new RangeError(`The ${name} layout needs finite numbers.`)
  const { center = { x: 0, y: 0 } } = options
  const moveX = keepsOrigin ? center.x : center.x - (minX + maxX) / 2
  const moveY = keepsOrigin ? center.y : center.y - (minY + maxY) / 2
  const placed = nodes.map(({ id, key }, index) => {
    const nodeSize = draft.sizes.get(index)
    const { size, padding } = nodeSize
      ? { size: nodeSize, padding: NO_PADDING }
      : boxes[index]!
    return {
      id,
      key,
      size,
      padding,
      outward: draft.outward.get(index),
      position: {
        x: x[index]! + moveX + (padding.left - padding.right) / 2,
        y: y[index]! + moveY + (padding.top - padding.bottom) / 2
      }
    }
  })
  const arranged = freezeLayoutResult(
    placed,
    covered.length === 0
      ? boundsFromGeometryBoxes(placed)
      : boundsFromPoints([
          { x: minX + moveX, y: minY + moveY },
          { x: maxX + moveX, y: maxY + moveY }
        ]),
    geometry?.provenance
  )
  const result =
    draft.sizes.size === 0
      ? arranged
      : Object.freeze({
          ...arranged,
          positions: Object.freeze(
            arranged.positions.map((node, index) =>
              Object.freeze({ ...node, nodeSize: draft.sizes.get(index) })
            )
          )
        })
  const routes = paths.map(({ link, points }): LayoutEdgeRoute =>
    Object.freeze({
      id: link.edge.id,
      key: link.edge.key,
      kind: 'polyline',
      points: Object.freeze(
        points.map((point, index) =>
          // The ends must equal the node positions, without rounding errors.
          index === 0
            ? result.positions[link.source]!.position
            : index === points.length - 1
              ? result.positions[link.target]!.position
              : Object.freeze({ x: point.x + moveX, y: point.y + moveY })
        )
      )
    })
  )
  return {
    result: wantsRoutes
      ? Object.freeze({
          ...result,
          edgeRoutes: Object.freeze({
            mode: 'replace' as const,
            items: Object.freeze(routes)
          })
        })
      : result,
    moved: { x: moveX, y: moveY },
    regions: Object.freeze(
      regions
        .sort((a, b) => a.depth - b.depth)
        .map((region) =>
          Object.freeze({
            ...region,
            x: region.x + moveX,
            y: region.y + moveY
          })
        )
    )
  }
}

function describe(settings: ArrangementSettings) {
  const { name, options, routes, groups } = settings
  gap(options.nodeGap ?? 0, 'nodeGap')
  if (options.center && !Number.isFinite(options.center.x + options.center.y))
    throw new RangeError('center needs finite numbers.')
  // A copy, so that later changes to the given object have no effect.
  const values = Object.freeze({ ...options }) as Record<string, unknown>
  return {
    settings: { ...settings, options: values as ArrangementOptions },
    name,
    // Functions cannot be compared.
    configurationKey: Object.values(values).some(
      (value) => typeof value === 'function'
    )
      ? undefined
      : JSON.stringify(values),
    capabilities: Object.freeze({
      nodeGeometry: 'optional',
      edgeRoutes: routes === true,
      ...(routes ? { edgeRoutesByDefault: true } : {}),
      ...(groups ? { groups: true, measuresNodes: true } : {}),
      labelPlacements: false
    }) satisfies LayoutCapabilities as LayoutCapabilities
  }
}

/** Builds a layout around a function that writes positions. */
export function arrangement<N, E>(
  given: ArrangementSettings,
  /** Returns what else to do once the picture has moved to its center. */
  place: (draft: Draft<N, E>) => void | ((moved: Point) => void)
): RegionLayout<N, E> {
  const { settings, ...shared } = describe(given)
  let regions: readonly LayoutRegion[] = Object.freeze([])
  return Object.freeze({
    ...shared,
    getRegions: () => regions,
    run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext) {
      const work = prepare(settings, snapshot, context)
      const last =
        work.draft.nodes.length > 0 || settings.placesNothing
          ? place(work.draft)
          : undefined
      const done = finish(settings, work)
      regions = done.regions
      last?.(done.moved)
      return done.result
    }
  })
}

/** The same for a function that takes long and yields often. */
export function steppedArrangement<N, E>(
  given: ArrangementSettings,
  place: (
    draft: Draft<N, E>,
    signal?: AbortSignal
  ) => Generator<void, void> | AsyncGenerator<void, void>
): SteppedLayout<N, E> {
  const { settings, capabilities, ...shared } = describe(given)
  return Object.freeze({
    ...shared,
    capabilities: Object.freeze({ ...capabilities, abortSignal: true }),
    async run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext) {
      const work = prepare(settings, snapshot, context)
      if (work.draft.nodes.length > 0) {
        const steps = place(work.draft, context?.signal)
        let turn = performance.now()
        for (;;) {
          const step = steps.next()
          if ((step instanceof Promise ? await step : step).done) break
          if (performance.now() - turn < TURN_MS) continue
          await new Promise<void>((resolve) => setTimeout(resolve, 0))
          if (context?.signal?.aborted)
            throw createLayoutAbortError(
              `The ${settings.name} layout was cancelled.`,
              'superseded'
            )
          turn = performance.now()
        }
      }
      return finish(settings, work).result
    }
  })
}

/** Reads a field or calls a function for every node. */
export function readField<N, Value>(
  nodes: readonly GraphNode<N>[],
  field: NodeField<N, Value>
): Value[] {
  return nodes.map((node) =>
    typeof field === 'function'
      ? field(node)
      : ((node.data as Record<string, unknown> | undefined)?.[field] as Value)
  )
}

/** Reads a finite number of every node, or names the node that has none. */
export function readNumbers<N>(
  nodes: readonly GraphNode<N>[],
  field: NodeField<N, unknown>,
  label: string,
  convert: (value: unknown) => number = (value) =>
    typeof value === 'number' ? value : NaN
): Float64Array {
  return Float64Array.from(readField(nodes, field), (value, index) => {
    const number = convert(value)
    if (Number.isFinite(number)) return number
    throw new TypeError(
      `${label} of node ${String(nodes[index]!.id)} is not usable: ${String(value)}.`
    )
  })
}

export function gap(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0)
    throw new RangeError(`${label} must be a number of at least 0.`)
  return value
}

export function oneOf<Value>(
  value: Value,
  allowed: readonly Value[],
  label: string
): Value {
  if (!allowed.includes(value))
    throw new TypeError(`${label} must be one of: ${allowed.join(', ')}.`)
  return value
}

/** Node numbers in the order of a field, or in input order without one. */
export function sortedBy<N>(
  nodes: readonly GraphNode<N>[],
  field: NodeField<N, string | number> | undefined
): number[] {
  const order = nodes.map((_, index) => index)
  if (field === undefined) return order
  const values = readField(nodes, field)
  return order.sort((a, b) => compareValues(values[a], values[b]) || a - b)
}

/** Numbers before texts, and missing values last. */
export function compareValues(a: unknown, b: unknown): number {
  const missing = Number(a == null) - Number(b == null)
  if (missing !== 0 || a == null) return missing
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1
  return String(a) < String(b) ? -1 : a === b ? 0 : 1
}

/** How many links each node has. */
export function countLinks(draft: Draft<unknown, unknown>): Float64Array {
  const count = new Float64Array(draft.nodes.length)
  for (const { source, target } of draft.links) {
    count[source]!++
    count[target]!++
  }
  return count
}

export interface NodeGroups {
  readonly ids: readonly string[]
  /** The group of each node. */
  readonly of: Uint32Array
  readonly members: readonly number[][]
}

/**
 * Sorts nodes into groups with the same value. Groups follow `order` and then
 * the order in which they first appear. Nodes without a value share the last one.
 */
export function groupNodes<N>(
  nodes: readonly GraphNode<N>[],
  field: NodeField<N, unknown>,
  order: readonly (string | number)[] = []
): NodeGroups {
  const values = readField(nodes, field).map((value) =>
    value == null ? null : String(value)
  )
  const present = new Set(values)
  const ids = [...new Set([...order.map(String), ...values])].filter(
    (id) => id !== null && present.has(id)
  ) as string[]
  const at = new Map<string | null, number>(ids.map((id, index) => [id, index]))
  if (present.has(null)) {
    at.set(null, ids.length)
    ids.push('')
  }
  const members = ids.map((): number[] => [])
  const of = Uint32Array.from(values, (value) => at.get(value)!)
  of.forEach((group, node) => members[group]!.push(node))
  return { ids, of, members }
}

export function largest(values: Iterable<number>): number {
  let most = 0
  for (const value of values) if (value > most) most = value
  return most
}

/** Radius of the circle around a node. A round node is as wide as it is high. */
export function outerRadius(
  { width, height }: Draft<unknown, unknown>,
  node: number
): number {
  return width[node] === height[node]
    ? width[node]! / 2
    : Math.hypot(width[node]!, height[node]!) / 2
}

/**
 * Lets a layout think in `along` (the way it reads) and `across`. The returned
 * functions turn both into the chosen direction.
 */
export function axes(
  draft: Pick<Draft<unknown, unknown>, 'width' | 'height' | 'x' | 'y'>,
  direction: TreeLayoutDirection
) {
  const horizontal = direction === 'LR' || direction === 'RL'
  const sign = direction === 'RL' || direction === 'BT' ? -1 : 1
  return {
    alongSize: horizontal ? draft.width : draft.height,
    acrossSize: horizontal ? draft.height : draft.width,
    put(node: number, along: number, across: number) {
      draft.x[node] = horizontal ? along * sign : across
      draft.y[node] = horizontal ? across : along * sign
    },
    point: (along: number, across: number): Point =>
      horizontal
        ? { x: along * sign, y: across }
        : { x: across, y: along * sign },
    box(along: number, across: number, length: number, depth: number) {
      const start = sign < 0 ? -along - length : along
      return horizontal
        ? { x: start, y: across, width: length, height: depth }
        : { x: across, y: start, width: depth, height: length }
    }
  }
}
export const FLOW_DIRECTIONS: readonly TreeLayoutDirection[] = [
  'LR',
  'RL',
  'TB',
  'BT'
]
