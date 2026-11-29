import type { GraphBounds, GraphNode, Point } from '@graphspotlight/core'
import {
  freezeLayoutGeometrySnapshot,
  type GraphLayout,
  type LayoutGeometrySnapshot,
  type LayoutInput,
  type LayoutNodeGeometry,
  type LayoutNodePosition,
  type LayoutResult,
  type LayoutRunContext
} from '@graphspotlight/layouts'

/** Application-owned teaching code; these factories are not Graphora package exports. */
export interface LaneLayoutOptions<N> {
  readonly lane: (node: GraphNode<N>) => string
  readonly order: (node: GraphNode<N>) => number
  readonly origin?: Readonly<Point>
  readonly rowGap?: number
  readonly laneGap?: number
  readonly fixedNodeKeys?: readonly string[]
  readonly controlledNodeKeys?: readonly string[]
  readonly maxNodes?: number
}

interface Options<N> {
  readonly lane: LaneLayoutOptions<N>['lane']
  readonly order: LaneLayoutOptions<N>['order']
  readonly origin: Readonly<Point>
  readonly rowGap: number
  readonly laneGap: number
  readonly pins: ReadonlySet<string>
  readonly maxNodes: number
}
interface Row<N> {
  readonly node: GraphNode<N>
  readonly lane: string
  readonly order: number
  readonly geometry: LayoutNodeGeometry
  readonly width: number
  readonly height: number
}

/** Minimal legacy one-argument layout with an explicit 80x40 application preset. */
export function createAccessorLaneLayout<N>(input: LaneLayoutOptions<N>) {
  const options = normalize(input)
  return Object.freeze({
    name: 'app-accessor-lanes',
    run(snapshot: LayoutInput<N>) {
      return finish(steps(snapshot, undefined, options, false))
    }
  } satisfies GraphLayout<N>)
}

/** Same domain arrangement using actual world-space bodies and asymmetric padding. */
export function createMeasuredLaneLayout<N>(input: LaneLayoutOptions<N>) {
  const options = normalize(input)
  return Object.freeze({
    name: 'app-measured-lanes',
    capabilities: Object.freeze({ nodeGeometry: 'required' as const }),
    run(snapshot: LayoutInput<N>, context?: LayoutRunContext) {
      return finish(steps(snapshot, context, options, true))
    }
  } satisfies GraphLayout<N>)
}

/** The application supplies yielding; no global loop, Worker or shared run state. */
export function createAsyncMeasuredLaneLayout<N>(
  input: LaneLayoutOptions<N>,
  yieldControl: () => Promise<void>
) {
  const options = normalize(input)
  if (typeof yieldControl !== 'function')
    throw new TypeError('Custom layout requires an application yield function.')
  return Object.freeze({
    name: 'app-async-measured-lanes',
    capabilities: Object.freeze({
      nodeGeometry: 'required' as const,
      abortSignal: true
    }),
    async run(
      snapshot: LayoutInput<N>,
      context?: LayoutRunContext
    ): Promise<LayoutResult> {
      const iterator = steps(snapshot, context, options, true)
      let count = 0
      for (;;) {
        checkSignal(context)
        const next = iterator.next()
        if (next.done) return next.value
        // Yield after the first record too, so small jobs are genuinely cooperative.
        if (count++ % 128 === 0) {
          await yieldControl()
          checkSignal(context)
        }
      }
    }
  } satisfies GraphLayout<N>)
}

function normalize<N>(input: LaneLayoutOptions<N>): Options<N> {
  if (typeof input.lane !== 'function' || typeof input.order !== 'function')
    throw new TypeError('Custom layout requires lane and order accessors.')
  const maxNodes = input.maxNodes ?? 10000
  if (!Number.isSafeInteger(maxNodes) || maxNodes < 1 || maxNodes > 100000)
    throw new RangeError(
      'Custom layout maxNodes must be an integer from 1 to 100000.'
    )
  if (
    (input.fixedNodeKeys?.length ?? 0) +
      (input.controlledNodeKeys?.length ?? 0) >
    100000
  )
    throw new RangeError('Custom layout pin input budget exceeded.')
  const pins = new Set([
    ...(input.fixedNodeKeys ?? []),
    ...(input.controlledNodeKeys ?? [])
  ])
  if ([...pins].some((key) => typeof key !== 'string'))
    throw new TypeError('Custom layout pin keys must be strings.')
  const origin = Object.freeze(point(input.origin ?? { x: 0, y: 0 }, 'origin'))
  const rowGap = input.rowGap ?? 24,
    laneGap = input.laneGap ?? 64
  for (const gap of [rowGap, laneGap])
    if (!Number.isFinite(gap) || gap < 0)
      throw new RangeError('Custom layout gaps must be finite and nonnegative.')
  return Object.freeze({
    lane: input.lane,
    order: input.order,
    origin,
    rowGap,
    laneGap,
    pins,
    maxNodes
  })
}

function geometryFor<N>(
  snapshot: LayoutInput<N>,
  context: LayoutRunContext | undefined,
  measured: boolean
): LayoutGeometrySnapshot | undefined {
  if (!measured) return undefined
  const supplied = context?.geometry
  if (!supplied)
    throw new Error('Custom measured layout requires node geometry.')
  if (
    supplied.nodes.length !== snapshot.nodes.length ||
    supplied.labels.length > 100000
  )
    throw new RangeError(
      'Custom layout geometry coverage/input budget mismatch.'
    )
  const geometry = freezeLayoutGeometrySnapshot(supplied)
  if (
    geometry.provenance.graphVersion !== snapshot.version ||
    geometry.provenance.view?.id !== snapshot.view?.id ||
    geometry.provenance.view?.version !== snapshot.view?.version
  )
    throw new Error('Custom layout geometry belongs to another graph/view.')
  return geometry
}

function* steps<N>(
  snapshot: LayoutInput<N>,
  context: LayoutRunContext | undefined,
  options: Options<N>,
  measured: boolean
): Generator<void, LayoutResult> {
  checkSignal(context)
  if (snapshot.nodes.length > options.maxNodes)
    throw new RangeError('Custom layout node input budget exceeded.')
  const geometry = geometryFor(snapshot, context, measured)
  const measuredByKey = new Map(geometry?.nodes.map((node) => [node.key, node]))
  const seen = new Set<string>(),
    rows: Row<N>[] = [],
    widths = new Map<string, number>()
  for (const node of snapshot.nodes) {
    checkSignal(context)
    if (
      typeof node.key !== 'string' ||
      node.key !== String(node.id) ||
      seen.has(node.key)
    )
      throw new Error(
        'Custom layout input has duplicate/mismatched node identity.'
      )
    seen.add(node.key)
    const body = geometry
      ? measuredByKey.get(node.key)
      : {
          id: node.id,
          key: node.key,
          size: { width: 80, height: 40 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 }
        }
    if (!body || body.id !== node.id)
      throw new Error(
        `Custom layout geometry has unknown owner ${JSON.stringify(node.id)}.`
      )
    const lane = options.lane(node),
      order = options.order(node)
    checkSignal(context)
    if (typeof lane !== 'string' || !Number.isFinite(order))
      throw new Error(
        `Custom layout domain accessors must return a string lane and finite order for ${JSON.stringify(node.id)}.`
      )
    const width = finite(
        body.size.width + body.padding.left + body.padding.right
      ),
      height = finite(body.size.height + body.padding.top + body.padding.bottom)
    rows.push({ node, lane, order, geometry: body, width, height })
    widths.set(lane, Math.max(widths.get(lane) ?? 0, width))
    if (options.pins.has(node.key) && node.position === null)
      throw new Error(
        `Custom layout pinned node ${JSON.stringify(node.id)} requires a position.`
      )
    yield
  }
  rows.sort(
    (a, b) =>
      compare(a.lane, b.lane) ||
      (a.order === b.order ? 0 : a.order < b.order ? -1 : 1) ||
      compare(a.node.key, b.node.key)
  )
  checkSignal(context)
  yield
  const positions: LayoutNodePosition[] = []
  let lane: string | undefined,
    left = options.origin.x,
    top = options.origin.y,
    bounds: GraphBounds | null = null
  for (const row of rows) {
    checkSignal(context)
    if (lane !== row.lane) {
      if (lane !== undefined)
        left = finite(left + widths.get(lane)! + options.laneGap)
      lane = row.lane
      top = options.origin.y
    }
    const body = row.geometry,
      pinned = options.pins.has(row.node.key)
    const position = Object.freeze(
      point(
        pinned
          ? row.node.position!
          : {
              x: finite(left + body.padding.left + body.size.width / 2),
              y: finite(top + body.padding.top + body.size.height / 2)
            },
        'result position'
      )
    )
    if (!pinned)
      positions.push(
        Object.freeze({ id: row.node.id, key: row.node.key, position })
      )
    const box = {
      minX: finite(position.x - body.size.width / 2 - body.padding.left),
      maxX: finite(position.x + body.size.width / 2 + body.padding.right),
      minY: finite(position.y - body.size.height / 2 - body.padding.top),
      maxY: finite(position.y + body.size.height / 2 + body.padding.bottom)
    }
    bounds = union(bounds, box)
    top = finite(top + row.height + options.rowGap)
    yield
  }
  checkSignal(context)
  return Object.freeze({
    positions: Object.freeze(positions),
    bounds: bounds === null ? null : Object.freeze(bounds),
    ...(geometry ? { provenance: geometry.provenance } : {})
  })
}

function union(
  previous: GraphBounds | null,
  box: Omit<GraphBounds, 'width' | 'height'>
): GraphBounds {
  const minX = previous ? Math.min(previous.minX, box.minX) : box.minX,
    maxX = previous ? Math.max(previous.maxX, box.maxX) : box.maxX,
    minY = previous ? Math.min(previous.minY, box.minY) : box.minY,
    maxY = previous ? Math.max(previous.maxY, box.maxY) : box.maxY
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: finite(maxX - minX),
    height: finite(maxY - minY)
  }
}
function finish(iterator: Generator<void, LayoutResult>): LayoutResult {
  for (;;) {
    const next = iterator.next()
    if (next.done) return next.value
  }
}
function compare(a: string, b: string): number {
  return a === b ? 0 : a < b ? -1 : 1
}
function finite(value: number): number {
  if (!Number.isFinite(value))
    throw new Error('Custom layout coordinates/bounds must remain finite.')
  return value
}
function point(value: Readonly<Point>, label: string): Point {
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y))
    throw new Error(`Custom layout ${label} must contain finite coordinates.`)
  return { x: value.x, y: value.y }
}
function checkSignal(context: LayoutRunContext | undefined): void {
  if (context?.signal?.aborted) throw new Error('Custom layout run aborted.')
}
