import { arrangeByMerging } from '../multilevel-positions.js'
import { arrangeByDistance } from '../distance-positions.js'
import { applyClusterForces } from '../flat-forces.js'
import {
  countLinks,
  gap,
  outerRadius,
  steppedArrangement,
  type ArrangementOptions,
  type Draft,
  type EdgeField,
  type SteppedLayout
} from './arrange.js'
import { separateNodes } from './separate.js'

export interface StressLayoutOptions<E = unknown> extends ArrangementOptions {
  /**
   * How far apart two linked nodes should be, such as a travel time. Only the
   * proportions count. Default: the same for every edge.
   */
  readonly distance?: EdgeField<E, number>
  /** Length of an average edge. Default: from the sizes of the nodes. */
  readonly linkDistance?: number
}

/**
 * Creates a layout in which distances mean something: the farther two nodes are
 * apart in the graph, the farther they are in the picture. It suits networks
 * with real distances and shows long chains and grids without folds.
 */
export function createStressLayout<N = unknown, E = unknown>(
  options: StressLayoutOptions<E> = {}
): SteppedLayout<N, E> {
  const nodeGap = options.nodeGap ?? 16
  if (options.linkDistance !== undefined)
    gap(options.linkDistance, 'linkDistance')
  return steppedArrangement(
    { name: 'stress', options },
    function* (draft: Draft<N, E>) {
      const { links, x, y, width, height } = draft
      const lengths = readDistances(links, options.distance)
      const points = yield* arrangeByDistance(
        x.length,
        links.map(({ source, target }) => [source, target] as const),
        options.linkDistance ?? averageSize(draft) + 64,
        undefined,
        undefined,
        lengths
      )
      points.forEach((point, node) => {
        x[node] = point.x
        y[node] = point.y
      })
      yield* separateNodes(x, y, width, height, nodeGap)
    }
  )
}

/** The distance of every edge, 1 on average. */
function readDistances<E>(
  links: Draft<unknown, E>['links'],
  field: EdgeField<E, number> | undefined
): Float64Array | undefined {
  if (field === undefined || links.length === 0) return undefined
  const lengths = Float64Array.from(links, ({ edge }) => {
    const value =
      typeof field === 'function'
        ? field(edge)
        : (edge.data as Record<string, unknown> | undefined)?.[field]
    if (typeof value === 'number' && Number.isFinite(value) && value > 0)
      return value
    throw new TypeError(
      `distance of edge ${String(edge.id)} must be a number above 0.`
    )
  })
  const mean = lengths.reduce((sum, value) => sum + value, 0) / lengths.length
  return lengths.map((value) => value / mean)
}

export interface ForceAtlasLayoutOptions<
  E = unknown
> extends ArrangementOptions {
  /** How strongly an edge pulls. Default: the same for every edge. */
  readonly weight?: EdgeField<E, number>
  /** Length of an average edge. Default: from the sizes of the nodes. */
  readonly linkDistance?: number
  /** Pulls everything to the middle. Default 1. */
  readonly gravity?: number
  /** Draws clusters tighter, with more space between them. Default false. */
  readonly linLog?: boolean
  /**
   * Default 200, or 50 for more than 5,000 nodes, which start from a better
   * arrangement.
   */
  readonly iterations?: number
}

/** From here on, a better start replaces most of the steps. */
const LARGE_NODE_COUNT = 5_000
const LARGE_ITERATIONS = 50
const LARGE_CHARGE = -30

/** The forces expect nodes that are about this wide. The result is scaled. */
const UNITS_PER_NODE = 10

/**
 * Creates a force layout with the forces of ForceAtlas2, known from Gephi and
 * Sigma. Nodes with many links push harder, so clusters stand out in social and
 * citation networks.
 */
export function createForceAtlasLayout<N = unknown, E = unknown>(
  options: ForceAtlasLayoutOptions<E> = {}
): SteppedLayout<N, E> {
  const nodeGap = options.nodeGap ?? 8
  if (options.linkDistance !== undefined)
    gap(options.linkDistance, 'linkDistance')
  const gravity = gap(options.gravity ?? 1, 'gravity')
  const { iterations = 200 } = options
  if (!Number.isSafeInteger(iterations) || iterations < 1)
    throw new RangeError('iterations must be a whole number of at least 1.')
  return steppedArrangement(
    { name: 'force-atlas', options },
    function* (draft: Draft<N, E>) {
      const { links, x, y, width, height } = draft
      const isLarge = x.length > LARGE_NODE_COUNT
      const weight =
        readDistances(links, options.weight) ??
        new Float64Array(links.length).fill(1)
      const mass = countLinks(draft).map((count) => count + 1)
      // A good start saves most of the unfolding.
      const start = yield* arrangeByDistance(
        x.length,
        links.map(({ source, target }) => [source, target] as const),
        UNITS_PER_NODE * 2,
        undefined,
        // Merging neighbors finds the overall shape of a large graph sooner.
        isLarge
          ? (part, neighbors, atX, atY) =>
              arrangeByMerging(
                part,
                neighbors,
                new Float64Array(x.length),
                UNITS_PER_NODE * 2,
                LARGE_CHARGE,
                atX,
                atY
              )
          : undefined
      )
      start.forEach((point, node) => {
        x[node] = point.x
        y[node] = point.y
      })
      yield* applyClusterForces(
        { x, y, mass, radius: new Float64Array(x.length) },
        {
          source: Uint32Array.from(links, ({ source }) => source),
          target: Uint32Array.from(links, ({ target }) => target),
          weight
        },
        {
          iterations:
            options.iterations ?? (isLarge ? LARGE_ITERATIONS : iterations),
          gravity,
          linLog: options.linLog ?? false
        }
      )
      let length = 0
      for (const { source, target } of links)
        length +=
          Math.hypot(x[source]! - x[target]!, y[source]! - y[target]!) /
          links.length
      const wanted = options.linkDistance ?? averageSize(draft) * 2 + 24
      const size = length > 0 ? wanted / length : wanted / UNITS_PER_NODE / 2
      for (let node = 0; node < x.length; node++) {
        x[node]! *= size
        y[node]! *= size
      }
      yield* separateNodes(x, y, width, height, nodeGap)
    }
  )
}

function averageSize(draft: Draft<unknown, unknown>): number {
  let sum = 0
  for (let node = 0; node < draft.nodes.length; node++)
    sum += outerRadius(draft, node) * 2
  return sum / draft.nodes.length
}
