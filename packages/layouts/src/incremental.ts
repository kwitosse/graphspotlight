import type { GraphBounds, GraphId, Point } from '@graphspotlight/core'
import {
  forceCollide,
  forceLink,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
  type SimulationLinkDatum
} from 'd3-force'
import {
  createLayoutAbortError,
  type LayoutAbortReason
} from './abort-error.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import type {
  GraphLayout,
  LayoutInput,
  LayoutResult,
  LayoutRunContext,
  LayoutViewIdentity
} from './types.js'
import {
  boundsFromGeometryBoxes,
  freezeLayoutResult,
  validatePoint
} from './utils.js'

export interface IncrementalLayoutRegion {
  readonly nodeKeys: readonly string[]
  readonly bounds: GraphBounds
}
export interface IncrementalLayoutOptions {
  readonly movableNodeKeys?: readonly string[]
  readonly fixedNodeKeys?: readonly string[]
  /** Coordinates controlled by the application always win over movable keys. */
  readonly controlledNodeKeys?: readonly string[]
  readonly stabilityStrength?: number
  readonly iterations?: number
  readonly linkDistance?: number
  readonly collisionRadius?: number
  readonly origin?: Point
  readonly regions?: readonly IncrementalLayoutRegion[]
}
interface Body extends SimulationNodeDatum {
  readonly id: GraphId
  readonly key: string
  readonly anchor: Point
  readonly movable: boolean
  readonly size: { width: number; height: number }
  readonly padding: { top: number; right: number; bottom: number; left: number }
  readonly radius: number
  readonly region?: { minX: number; minY: number; maxX: number; maxY: number }
}
type Link = SimulationLinkDatum<Body>

/** Locally refine released nodes under exact fixed neighbors, without source mutation. */
export class IncrementalLayout<N = unknown, E = unknown> implements GraphLayout<
  N,
  E
> {
  readonly name = 'incremental'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'optional' as const,
    abortSignal: true
  })
  private options: IncrementalLayoutOptions
  private activeRun?: { stopped?: LayoutAbortReason }
  private resumePendingChunk?: () => void
  private disposed = false
  constructor(options: IncrementalLayoutOptions = {}) {
    this.options = normalize(options)
  }
  setOptions(options: IncrementalLayoutOptions): void {
    this.assertActive()
    const candidate = normalize(options)
    this.cancel()
    this.options = candidate
  }
  cancel(): void {
    this.stop('cancelled')
  }
  dispose(): void {
    this.stop('destroyed')
    this.disposed = true
  }
  private stop(reason: LayoutAbortReason): void {
    if (this.activeRun) this.activeRun.stopped = reason
    this.activeRun = undefined
    this.resumePendingChunk?.()
  }
  async run(
    snapshot: LayoutInput<N, E>,
    context?: LayoutRunContext
  ): Promise<LayoutResult> {
    this.assertActive()
    const signal = context?.signal
    if (signal?.aborted)
      throw createLayoutAbortError(
        'Incremental layout was cancelled or superseded.',
        'cancelled'
      )
    this.stop('superseded')
    const run: { stopped?: LayoutAbortReason } = (this.activeRun = {})
    const assertCurrent = (): void => {
      if (run.stopped || signal?.aborted)
        throw createLayoutAbortError(
          'Incremental layout was cancelled or superseded.',
          run.stopped ?? 'cancelled'
        )
    }
    const options = this.options
    const geometry =
      context?.geometry === undefined
        ? undefined
        : freezeLayoutGeometrySnapshot(context.geometry)
    const view = (
      snapshot as LayoutInput<N, E> & { readonly view?: LayoutViewIdentity }
    ).view
    if (
      geometry !== undefined &&
      (geometry.provenance.view?.id !== view?.id ||
        geometry.provenance.view?.version !== view?.version)
    )
      throw new Error('Incremental geometry belongs to a different graph view.')
    if (
      geometry !== undefined &&
      geometry.provenance.graphVersion !== snapshot.version
    )
      throw new Error(
        'Incremental geometry belongs to a different graph version.'
      )
    const geometryByKey = new Map(
      geometry?.nodes.map((node) => [node.key, node])
    )
    const explicitMovable =
      options.movableNodeKeys === undefined
        ? undefined
        : new Set(options.movableNodeKeys)
    const fixed = new Set([
      ...(options.fixedNodeKeys ?? []),
      ...(options.controlledNodeKeys ?? []),
      ...(context?.fixedNodes?.map(({ key }) => key) ?? [])
    ])
    const nodeByKey = new Map(snapshot.nodes.map((node) => [node.key, node]))
    for (const measured of geometry?.nodes ?? []) {
      if (nodeByKey.get(measured.key)?.id !== measured.id)
        throw new Error(
          'Incremental geometry references an unknown visible node.'
        )
    }
    const adjacency = new Map(
      snapshot.nodes.map((node) => [node.key, [] as string[]])
    )
    for (const edge of snapshot.edges) {
      if (!adjacency.has(edge.sourceKey) || !adjacency.has(edge.targetKey))
        throw new Error(
          'Incremental edge endpoints must belong to the visible snapshot.'
        )
      adjacency.get(edge.sourceKey)!.push(edge.targetKey)
      if (edge.sourceKey !== edge.targetKey)
        adjacency.get(edge.targetKey)!.push(edge.sourceKey)
    }
    const seeded = new Map<string, Point>()
    const queue: string[] = []
    for (const node of snapshot.nodes) {
      if (node.position !== null) {
        validatePoint(node.position, 'Incremental source position')
        seeded.set(node.key, { ...node.position })
        queue.push(node.key)
      } else if (
        fixed.has(node.key) ||
        (explicitMovable !== undefined && !explicitMovable.has(node.key))
      )
        throw new Error(`Fixed node ${node.key} requires an explicit position.`)
    }
    let spiral = 0
    const seed = (key: string): void => {
      const positioned = adjacency.get(key)!.flatMap((neighbor) => {
        const position = seeded.get(neighbor)
        return position === undefined ? [] : [position]
      })
      const center =
        positioned.length === 0
          ? options.origin!
          : {
              x: positioned.reduce(
                (sum, p) => sum + p.x / positioned.length,
                0
              ),
              y: positioned.reduce((sum, p) => sum + p.y / positioned.length, 0)
            }
      const angle = spiral++ * 2.399963229728653
      const radius =
        options.linkDistance! *
        (positioned.length === 0 ? Math.sqrt(spiral) : 0.65)
      const point = {
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius
      }
      validatePoint(point, 'Incremental seeded position')
      seeded.set(key, point)
      queue.push(key)
    }
    for (let index = 0; index < queue.length; index++)
      for (const neighbor of adjacency.get(queue[index])!)
        if (!seeded.has(neighbor)) seed(neighbor)
    for (const node of snapshot.nodes)
      if (!seeded.has(node.key)) {
        seed(node.key)
        for (let index = queue.length - 1; index < queue.length; index++)
          for (const neighbor of adjacency.get(queue[index])!)
            if (!seeded.has(neighbor)) seed(neighbor)
      }
    const regionByKey = new Map<
      string,
      { minX: number; minY: number; maxX: number; maxY: number }
    >()
    for (const region of options.regions ?? [])
      for (const key of region.nodeKeys) {
        if (!nodeByKey.has(key)) continue
        const old = regionByKey.get(key),
          bounds = region.bounds
        regionByKey.set(key, {
          minX: Math.max(old?.minX ?? -Infinity, bounds.minX),
          minY: Math.max(old?.minY ?? -Infinity, bounds.minY),
          maxX: Math.min(old?.maxX ?? Infinity, bounds.maxX),
          maxY: Math.min(old?.maxY ?? Infinity, bounds.maxY)
        })
      }
    const bodies: Body[] = snapshot.nodes.map((node) => {
      const point = seeded.get(node.key)!
      const measured = geometryByKey.get(node.key)
      const size = measured?.size ?? {
        width: options.collisionRadius! * 2,
        height: options.collisionRadius! * 2
      }
      const padding = measured?.padding ?? {
        top: 0,
        right: 0,
        bottom: 0,
        left: 0
      }
      const outer = regionByKey.get(node.key)
      const region =
        outer === undefined
          ? undefined
          : {
              minX: outer.minX + size.width / 2 + padding.left,
              minY: outer.minY + size.height / 2 + padding.top,
              maxX: outer.maxX - size.width / 2 - padding.right,
              maxY: outer.maxY - size.height / 2 - padding.bottom
            }
      const movable =
        !fixed.has(node.key) &&
        (explicitMovable?.has(node.key) ??
          (node.position === null || node.needsLayout))
      if (
        region !== undefined &&
        (region.minX > region.maxX || region.minY > region.maxY)
      )
        throw new Error(`Incremental region cannot contain node ${node.key}.`)
      if (
        !movable &&
        region !== undefined &&
        (point.x < region.minX ||
          point.x > region.maxX ||
          point.y < region.minY ||
          point.y > region.maxY)
      )
        throw new Error(`Fixed node ${node.key} lies outside its region.`)
      return {
        id: node.id,
        key: node.key,
        anchor: { ...point },
        movable,
        size,
        padding,
        radius:
          measured === undefined
            ? options.collisionRadius!
            : Math.max(
                options.collisionRadius!,
                Math.hypot(
                  size.width + padding.left + padding.right,
                  size.height + padding.top + padding.bottom
                ) / 2
              ),
        region,
        x: point.x,
        y: point.y,
        ...(movable ? {} : { fx: point.x, fy: point.y })
      }
    })
    const movableBodies = bodies.filter((body) => body.movable)
    const constrainedBodies = movableBodies.filter(
      (body): body is Body & Required<Pick<Body, 'region'>> =>
        body.region !== undefined
    )
    // Every D3 tick restores fixed positions exactly. With no movable
    // bodies there is no solver state used by the result.
    const simulation =
      movableBodies.length === 0
        ? undefined
        : createIncrementalSimulation(bodies, snapshot.edges, options)
    try {
      await this.yieldChunk(signal)
      assertCurrent()
      if (simulation !== undefined)
        for (let tick = 0; tick < options.iterations!; tick++) {
          if (tick > 0 && tick % 8 === 0) {
            assertCurrent()
            await this.yieldChunk(signal)
            assertCurrent()
          }
          simulation.tick()
          for (const body of constrainedBodies) {
            body.x = Math.max(
              body.region.minX,
              Math.min(body.region.maxX, body.x!)
            )
            body.y = Math.max(
              body.region.minY,
              Math.min(body.region.maxY, body.y!)
            )
          }
        }
      assertCurrent()
      for (const body of bodies)
        validatePoint({ x: body.x!, y: body.y! }, 'Incremental result')
      const bounds = boundsFromGeometryBoxes(
        bodies.map((body) => ({
          ...body,
          position: { x: body.x!, y: body.y! }
        }))
      )
      if (
        bounds !== null &&
        Object.values(bounds).some((value) => !Number.isFinite(value))
      )
        throw new Error('Incremental result bounds exceed finite coordinates.')
      return freezeLayoutResult(
        movableBodies.map((body) => ({
          id: body.id,
          key: body.key,
          position: { x: body.x!, y: body.y! }
        })),
        bounds,
        geometry?.provenance
      )
    } finally {
      simulation?.stop()
    }
  }
  private yieldChunk(signal?: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const resume = (): void => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', resume)
        this.resumePendingChunk = undefined
        resolve()
      }
      const timer = setTimeout(resume, 0)
      this.resumePendingChunk = resume
      signal?.addEventListener('abort', resume, { once: true })
    })
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('Incremental layout has been disposed.')
  }
}

function createIncrementalSimulation(
  bodies: Body[],
  edges: LayoutInput['edges'],
  options: IncrementalLayoutOptions
) {
  const links: Link[] = edges.map((edge) => ({
    source: edge.sourceKey,
    target: edge.targetKey
  }))
  let randomState = 1
  const random = (): number => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0
    return randomState / 4294967296
  }
  return forceSimulation<Body>(bodies)
    .stop()
    .randomSource(random)
    .force(
      'link',
      forceLink<Body, Link>(links)
        .id((node) => node.key)
        .distance(options.linkDistance!)
    )
    .force(
      'collision',
      forceCollide<Body>((node) => node.radius)
    )
    .force(
      'x',
      forceX<Body>((node) => node.anchor.x).strength(options.stabilityStrength!)
    )
    .force(
      'y',
      forceY<Body>((node) => node.anchor.y).strength(options.stabilityStrength!)
    )
}

/**
 * Creates a layout that rearranges a small part of the graph and keeps the
 * other nodes in place.
 */
export function createIncrementalLayout<N = unknown, E = unknown>(
  options: IncrementalLayoutOptions = {}
): IncrementalLayout<N, E> {
  return new IncrementalLayout<N, E>(options)
}

function normalize(
  options: IncrementalLayoutOptions
): IncrementalLayoutOptions {
  const iterations = options.iterations ?? 80,
    linkDistance = options.linkDistance ?? 70,
    collisionRadius = options.collisionRadius ?? 14,
    stabilityStrength = options.stabilityStrength ?? 0.2
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 10000)
    throw new Error('Incremental iterations must be between 1 and 10000.')
  if (
    !Number.isFinite(linkDistance) ||
    linkDistance <= 0 ||
    !Number.isFinite(collisionRadius) ||
    collisionRadius < 0 ||
    !Number.isFinite(stabilityStrength) ||
    stabilityStrength < 0 ||
    stabilityStrength > 1
  )
    throw new Error(
      'Invalid incremental distance, radius or stability strength.'
    )
  const origin = Object.freeze({ ...(options.origin ?? { x: 0, y: 0 }) })
  validatePoint(origin, 'Incremental origin')
  const keys = (
    values: readonly string[] | undefined
  ): readonly string[] | undefined => {
    if (values === undefined) return undefined
    if (
      !Array.isArray(values) ||
      values.some((value) => typeof value !== 'string')
    )
      throw new Error('Incremental node keys must be strings.')
    return Object.freeze([...new Set(values)])
  }
  const regions = Object.freeze(
    (options.regions ?? []).map((region) => {
      const bounds = Object.freeze({ ...region.bounds })
      if (
        Object.values(bounds).some((value) => !Number.isFinite(value)) ||
        bounds.minX > bounds.maxX ||
        bounds.minY > bounds.maxY ||
        bounds.width !== bounds.maxX - bounds.minX ||
        bounds.height !== bounds.maxY - bounds.minY
      )
        throw new Error('Invalid incremental region bounds.')
      return Object.freeze({ nodeKeys: keys(region.nodeKeys)!, bounds })
    })
  )
  return Object.freeze({
    iterations,
    linkDistance,
    collisionRadius,
    stabilityStrength,
    origin,
    regions,
    movableNodeKeys: keys(options.movableNodeKeys),
    fixedNodeKeys: keys(options.fixedNodeKeys),
    controlledNodeKeys: keys(options.controlledNodeKeys)
  })
}
