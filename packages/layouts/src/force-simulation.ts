import { createLayoutAbortError } from './abort-error.js'
import { createProfileTick } from './force-mass.js'
import type { GraphId, InternalGraphId, Point } from '@graphspotlight/core'
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
  type SimulationLinkDatum
} from 'd3-force'
import {
  createForceLayout,
  createSeededRandom,
  fallbackPosition,
  type ForceLayoutOptions
} from './force.js'
import type {
  SimulationSource,
  SimulationFrame,
  SimulationStep,
  SimulationContext
} from './simulation.js'
import type { LayoutInput } from './types.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import {
  normalizeForceAccessors,
  compileForceProfile,
  validateForceProfile,
  assertCurrent,
  assertAccessorOptions,
  validateAccessorCoordinates,
  type CompiledForceProfile
} from './force-accessors.js'

export interface ForceSimulationOptions<N = unknown, E = unknown> extends Omit<
  ForceLayoutOptions<N, E>,
  'iterations'
> {
  readonly alphaMin?: number
  readonly alphaDecay?: number
  readonly velocityDecay?: number
  /** Use conservative circumcircles from captured measured bodies. No overlap guarantee. */
  readonly measuredCollision?: boolean
  readonly maxNodes?: number
  readonly maxEdges?: number
}
interface Node extends SimulationNodeDatum {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly radius: number
  readonly layoutIndex: number
}
type Link = SimulationLinkDatum<Node>

/** Manual ticks only: creating/rendering a source never installs an automatic timer. */
export function createForceSimulation<N = unknown, E = unknown>(
  options: ForceSimulationOptions<N, E> = {}
): SimulationSource<N, E> {
  return createForceSimulationSource(options)
}
/** Internal Worker bridge; not exported from the package entry point. */
export function createForceSimulationWithProfile(
  options: ForceSimulationOptions,
  profile: CompiledForceProfile
): SimulationSource {
  return createForceSimulationSource(options, profile)
}
function createForceSimulationSource<N, E>(
  options: ForceSimulationOptions<N, E>,
  suppliedProfile?: CompiledForceProfile
): SimulationSource<N, E> {
  const { accessors: provided, ...scalarOptions } = options
  const captured = normalizeForceAccessors(provided)
  const base = createForceLayout<N, E>(scalarOptions).options
  const alphaMin = options.alphaMin ?? 0.001
  const alphaDecay = options.alphaDecay ?? 1 - Math.pow(0.001, 1 / 300)
  const velocityDecay = options.velocityDecay ?? 0.4
  for (const [name, value] of Object.entries({
    alphaMin,
    alphaDecay,
    velocityDecay
  }))
    if (!Number.isFinite(value) || value <= 0 || value >= 1)
      throw new RangeError(`${name} must be between zero and one.`)
  const { maxNodes, maxEdges } = resolveForceSimulationBudgets(options)
  const accessors =
    captured === undefined
      ? undefined
      : normalizeForceAccessors({
          ...captured,
          maxNodes: Math.min(captured.maxNodes ?? maxNodes, maxNodes),
          maxEdges: Math.min(captured.maxEdges ?? maxEdges, maxEdges)
        })
  if (accessors !== undefined || suppliedProfile !== undefined)
    assertAccessorOptions(base)
  const measuredCollision = options.measuredCollision ?? false
  if (typeof measuredCollision !== 'boolean')
    throw new TypeError('measuredCollision must be a boolean.')
  let initGeneration = 0
  return Object.freeze({
    name: 'force-simulation',
    createSession(input: LayoutInput<N, E>, context: SimulationContext) {
      const generation = ++initGeneration
      const current = (): boolean =>
        generation === initGeneration && context.signal?.aborted !== true
      if (context.signal?.aborted)
        throw createLayoutAbortError(
          'Simulation initialization aborted.',
          'cancelled'
        )
      if (input.nodes.length > maxNodes || input.edges.length > maxEdges)
        throw new RangeError('Force simulation exceeds its node/edge budget.')
      const profile =
        suppliedProfile ??
        (accessors === undefined
          ? undefined
          : compileForceProfile(input, accessors, current))
      if (profile) validateForceProfile(input, profile)
      assertCurrent(current)
      const measured =
        context.geometry === undefined
          ? undefined
          : freezeLayoutGeometrySnapshot(context.geometry)
      if (measured && measured.provenance.graphVersion !== input.version)
        throw new Error('Simulation geometry graph version is stale.')
      const geometry = new Map(
        measured?.nodes.map((node) => [node.key, node]) ?? []
      )
      const nodes: Node[] = input.nodes.map((node, index) => {
        const point =
          node.position ?? fallbackPosition(index, input.nodes.length, base)
        const body = geometry.get(node.key)
        const requestedRadius =
          profile?.values.nodeCollisionRadius?.[index] ?? base.collisionRadius
        const bodyRadius =
          measuredCollision && body
            ? Math.hypot(
                (body.size.width + body.padding.left + body.padding.right) / 2,
                (body.size.height + body.padding.top + body.padding.bottom) / 2
              )
            : undefined
        const radius =
          bodyRadius === undefined
            ? requestedRadius
            : profile
              ? Math.max(bodyRadius, requestedRadius)
              : bodyRadius
        finitePoint(point)
        if (!Number.isFinite(radius) || radius < 0 || radius > 1e9)
          throw new RangeError('Invalid simulation collision geometry.')
        return {
          id: node.id,
          key: node.key,
          x: point.x,
          y: point.y,
          vx: 0,
          vy: 0,
          radius,
          layoutIndex: index
        }
      })
      const byKey = new Map(nodes.map((node) => [node.key, node]))
      if (
        byKey.size !== nodes.length ||
        new Set(nodes.map((node) => node.id)).size !== nodes.length
      )
        throw new Error('Simulation nodes require unique keys and IDs.')
      for (const body of geometry.values())
        if (byKey.get(body.key)?.id !== body.id)
          throw new Error('Simulation geometry references an unknown node.')
      const fixedByKey = new Map(
        context.fixedNodes.map((node) => [node.key, node])
      )
      const links: Link[] = input.edges.map((edge) => {
        if (!byKey.has(edge.sourceKey) || !byKey.has(edge.targetKey))
          throw new Error('Simulation edge endpoint is missing.')
        return { source: edge.sourceKey, target: edge.targetKey }
      })
      // forceSimulation starts a timer; stop immediately before exposing any session.
      assertCurrent(current)
      const solver = forceSimulation<Node, Link>(nodes).stop()
      let disposed = false,
        tick = 0,
        sequence = 0
      const applyPins = (pins: SimulationStep['pins']): void => {
        for (const node of nodes) {
          node.fx = null
          node.fy = null
        }
        const allPins = new Map(fixedByKey)
        for (const pin of pins) {
          const fixed = fixedByKey.get(pin.key)
          if (
            fixed &&
            (fixed.position.x !== pin.position.x ||
              fixed.position.y !== pin.position.y)
          )
            throw new Error('Simulation request conflicts with a fixed pin.')
          allPins.set(pin.key, pin)
        }
        for (const pin of allPins.values()) {
          finitePoint(pin.position)
          const node = byKey.get(pin.key)
          if (!node || node.id !== pin.id)
            throw new Error('Unknown simulation pin.')
          node.fx = node.x = pin.position.x
          node.fy = node.y = pin.position.y
          node.vx = node.vy = 0
        }
      }
      const frame = (): SimulationFrame =>
        Object.freeze({
          sequence,
          tick,
          alpha: solver.alpha(),
          settled: nodes.length === 0 || solver.alpha() < alphaMin,
          positions: Object.freeze(
            nodes.map((node) => {
              const position = Object.freeze({ x: node.x!, y: node.y! })
              finitePoint(position)
              return Object.freeze({ id: node.id, key: node.key, position })
            })
          ),
          bounds: null
        })
      try {
        solver
          .randomSource(createSeededRandom(base.seed))
          .alpha(1)
          .alphaMin(alphaMin)
          .alphaDecay(alphaDecay)
          .velocityDecay(velocityDecay)
          .force(
            'link',
            (() => {
              const force = forceLink<Node, Link>(links)
                .id((node) => node.key)
                .distance(
                  profile?.values.linkDistance
                    ? (_link, index) => profile.values.linkDistance![index]
                    : base.linkDistance
                )
              if (profile?.values.linkStrength)
                force.strength(
                  (_link, index) => profile.values.linkStrength![index]
                )
              return force
            })()
          )
          .force(
            'charge',
            forceManyBody<Node>().strength(
              profile?.values.nodeCharge
                ? (node) => profile.values.nodeCharge![node.layoutIndex]
                : base.chargeStrength
            )
          )
          .force(
            'x',
            forceX<Node>(base.center.x).strength(
              profile?.values.nodeCenterStrength
                ? (node) => profile.values.nodeCenterStrength![node.layoutIndex]
                : base.centerStrength
            )
          )
          .force(
            'y',
            forceY<Node>(base.center.y).strength(
              profile?.values.nodeCenterStrength
                ? (node) => profile.values.nodeCenterStrength![node.layoutIndex]
                : base.centerStrength
            )
          )
        if (nodes.some((node) => node.radius > 0))
          solver.force(
            'collision',
            forceCollide<Node>((node) => node.radius).strength(0.7)
          )
        const tickProfile =
          profile && createProfileTick(solver, profile.values.nodeMass)
        applyPins(context.fixedNodes)
        const initialFrame = frame()
        return Object.freeze({
          initialFrame,
          step(request: SimulationStep) {
            if (disposed) throw new Error('Simulation session is disposed.')
            if (
              !Number.isSafeInteger(request.sequence) ||
              request.sequence !== sequence + 1 ||
              !Number.isSafeInteger(request.ticks) ||
              request.ticks < 1 ||
              request.ticks > 256 ||
              tick + request.ticks > 1000000
            )
              throw new Error('Invalid simulation step or sequence.')
            if (
              request.alpha !== undefined &&
              (!Number.isFinite(request.alpha) ||
                request.alpha < 0 ||
                request.alpha > 1)
            )
              throw new Error('Invalid reheat alpha.')
            for (const update of request.positionUpdates) {
              finitePoint(update.position)
              const node = byKey.get(update.key)
              if (!node || node.id !== update.id)
                throw new Error('Unknown simulation position update.')
              const fixed = fixedByKey.get(update.key)
              if (
                fixed &&
                (fixed.position.x !== update.position.x ||
                  fixed.position.y !== update.position.y)
              )
                throw new Error('Simulation update conflicts with a fixed pin.')
              node.x = update.position.x
              node.y = update.position.y
              node.vx = node.vy = 0
            }
            applyPins(request.pins)
            if (request.alpha !== undefined)
              solver.alpha(Math.max(solver.alpha(), request.alpha))
            if (tickProfile) {
              for (let tick = 0; tick < request.ticks; tick++) {
                tickProfile()
                for (const node of nodes)
                  validateAccessorCoordinates(node.x, node.y)
              }
            } else solver.tick(request.ticks)
            sequence = request.sequence
            tick += request.ticks
            return frame()
          },
          dispose() {
            if (!disposed) {
              disposed = true
              solver.stop()
            }
          }
        })
      } catch (error) {
        solver.stop()
        throw error
      }
    }
  })
}
function budget(value: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum)
    throw new RangeError(
      `Simulation budget must be an integer between zero and ${maximum}.`
    )
  return value
}
/** Internal shared preflight, before allocating either solver nodes or Worker DTOs. */
export function resolveForceSimulationBudgets(
  options: Pick<ForceSimulationOptions, 'maxNodes' | 'maxEdges'>
): { maxNodes: number; maxEdges: number } {
  return {
    maxNodes: budget(options.maxNodes ?? 5000, 20000),
    maxEdges: budget(options.maxEdges ?? 20000, 100000)
  }
}
function finitePoint(point: Point): void {
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    Math.abs(point.x) > 1e9 ||
    Math.abs(point.y) > 1e9
  )
    throw new RangeError(
      'Simulation coordinates must be finite and bounded by 1e9.'
    )
}
