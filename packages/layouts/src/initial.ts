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

import { createLayoutAbortError } from './abort-error.js'
import { arrangeByDistance } from './distance-positions.js'
import {
  createForceLayout,
  createSeededRandom,
  fallbackPosition
} from './force.js'
import type { GraphLayout, LayoutInput, LayoutRunContext } from './types.js'

// Keeps a frame of 16 ms free for input and drawing on a typical device.
const WORK_SLICE_MS = 10
/** Room between the circles around two linked nodes. */
const LINK_GAP = 22
/** Room around a node that has its own size. */
const NODE_GAP = 8
/** The forces settle linked nodes slightly farther apart than their target. */
const START_STRETCH = 1.2
/** The nodes start in good places, so the forces only have to refine them. */
const REFINING = { ticks: 40, centerStrength: 0.02, finalAlpha: 1e-4 }
/** Beyond this size, fewer steps keep the wait bearable. */
const FULL_TICK_NODES = 5000
const MIN_TICKS = 8
/** Placed nodes are a starting point, but new ones have to find their way. */
const REARRANGING = { ticks: 120, centerStrength: 0.08, finalAlpha: 0.063 }

interface Body extends SimulationNodeDatum {
  readonly radius: number
}

/**
 * The layout that a graph gets when the application chooses none. It places
 * nodes by their distance in the graph, then refines the result with forces
 * that keep room for labels and for nodes with their own size. When some nodes
 * already have positions, it starts from those instead.
 *
 * The same graph always gets the same result. The work is split into short
 * slices, so the page keeps responding while a large graph is arranged.
 */
export function createInitialLayout<
  NodeData = unknown,
  EdgeData = unknown
>(): GraphLayout<NodeData, EdgeData> {
  return Object.freeze({
    name: 'force',
    configurationKey: 'initial',
    capabilities: Object.freeze({
      abortSignal: true,
      nodeGeometry: 'optional' as const
    }),
    async run(
      input: LayoutInput<NodeData, EdgeData>,
      context?: LayoutRunContext
    ) {
      const points = await runInSlices(arrange(input, context), context?.signal)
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
      return {
        positions: input.nodes.map(({ id, key }, index) => ({
          id,
          key,
          position: points[index]!
        })),
        bounds:
          points.length === 0
            ? null
            : {
                minX,
                minY,
                maxX,
                maxY,
                width: maxX - minX,
                height: maxY - minY
              },
        ...(context?.geometry && { provenance: context.geometry.provenance })
      }
    }
  })
}

function* arrange(
  input: LayoutInput,
  context: LayoutRunContext | undefined
): Generator<void, Point[]> {
  const { nodes } = input
  if (nodes.length === 0) return []
  if (nodes.length === 1) return [{ x: 0, y: 0 }]
  const { options } = createForceLayout({ spacing: 'labels' })
  const indexes = new Map(nodes.map(({ key }, index) => [key, index]))
  const measured = new Map(
    context?.geometry?.nodes.map((node) => [node.key, node])
  )
  const radii = nodes.map(({ key, attributes }) => {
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
  for (const { sourceKey, targetKey } of input.edges) {
    const source = indexes.get(sourceKey)
    const target = indexes.get(targetKey)
    if (source !== undefined && target !== undefined && source !== target)
      links.push([source, target])
  }
  const distances = links.map(
    ([source, target]) => radii[source]! + radii[target]! + LINK_GAP
  )

  const placed = nodes.some(({ position }) => position !== null)
  const start = placed
    ? nodes.map(
        ({ position }, index) =>
          position ?? fallbackPosition(index, nodes.length, options)
      )
    : yield* arrangeByDistance(
        nodes.length,
        links,
        START_STRETCH *
          (distances.length === 0
            ? options.linkDistance
            : distances.reduce((sum, value) => sum + value, 0) /
              distances.length)
      )

  const phase = placed ? REARRANGING : REFINING
  const ticks = Math.max(
    MIN_TICKS,
    Math.round(phase.ticks * Math.min(1, FULL_TICK_NODES / nodes.length))
  )
  const bodies: Body[] = start.map(({ x, y }, index) => ({
    x,
    y,
    radius: radii[index]!
  }))
  const simulation = forceSimulation(bodies)
    .stop()
    .randomSource(createSeededRandom(options.seed))
    .alphaDecay(1 - Math.pow(phase.finalAlpha, 1 / ticks))
    .force(
      'link',
      forceLink<Body, { source: number; target: number }>(
        links.map(([source, target]) => ({ source, target }))
      ).distance((_link, index) => distances[index]!)
    )
    .force('charge', forceManyBody().strength(options.chargeStrength))
    .force('x', forceX(0).strength(phase.centerStrength))
    .force('y', forceY(0).strength(phase.centerStrength))
    .force(
      'collision',
      forceCollide<Body>(({ radius }) => radius).strength(0.7)
    )
  for (let tick = 0; tick < ticks; tick++) {
    simulation.tick()
    yield
  }
  return bodies.map(({ x, y }) => ({ x: x!, y: y! }))
}

/** Runs the work, and lets the page do something else after every slice. */
async function runInSlices<Result>(
  work: Generator<void, Result>,
  signal: AbortSignal | undefined
): Promise<Result> {
  let sliceEnd = performance.now() + WORK_SLICE_MS
  for (;;) {
    if (signal?.aborted)
      throw createLayoutAbortError(
        'The initial layout was cancelled.',
        'cancelled'
      )
    const step = work.next()
    if (step.done) return step.value
    if (performance.now() < sliceEnd) continue
    await nextTask()
    sliceEnd = performance.now() + WORK_SLICE_MS
  }
}

/** Browsers slow timers down in background tabs, but not messages. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })
}
