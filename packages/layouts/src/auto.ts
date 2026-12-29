import { getSourceNodeSize, type Point } from '@graphspotlight/core'

import {
  judgePicture,
  MAX_LABELED_NODES,
  type LabeledNode
} from './edge-label-room.js'
import {
  createHierarchicalLayout,
  type HierarchicalLayoutDirection,
  type HierarchicalLayoutOptions
} from './hierarchical.js'
import { createInitialLayout } from './initial.js'
import { runInSlices } from './slices.js'
import { countCrossings } from './tidy.js'
import type {
  GraphLayout,
  LayoutInput,
  LayoutResult,
  LayoutRunContext,
  LayoutSize
} from './types.js'

/** With more nodes, layers get so wide that hardly any name fits. */
const MOST_NODES = MAX_LABELED_NODES
/** With a larger share of the nodes in cycles, no direction is the right one. */
const MOST_IN_CYCLES = 0.5
/** At least this share of the edges has to lead forward. */
const MOST_FORWARD = 0.75
/** Layers may show the graph this small, or almost as large as without them. */
const GOOD_ZOOM = 0.75
const SIMILAR_ZOOM = 0.9
/** In a smaller picture, nobody can follow the direction anyway. */
const LEAST_ZOOM = 0.5
/** So many more crossings are fine for a clear direction, or a few. */
const MORE_CROSSINGS_PER_EDGE = 0.25
const FEW_CROSSINGS = 2
/** Below this share of known nodes, a changed graph counts as a new one. */
const KNOWN_SHARE = 0.5
/** Nodes this close to each other stand in one layer. */
const SAME_LAYER = 1
/** Where the size of the view is not known. */
const USUAL_VIEW = { width: 800, height: 500 }
const UNMEASURED = { width: 32, height: 32 }

/**
 * Why a graph got its arrangement.
 *
 * - `'direction'`: layers show the direction and cost nothing else.
 * - `'groups'`: open groups need layers.
 * - `'previous'`: the picture before had this arrangement.
 * - `'size'`: more than 100 nodes, or fewer than two that are linked.
 * - `'no-direction'`: most edges say that they have no direction.
 * - `'cycles'`: at least half of the nodes are in cycles.
 * - `'pinned'`: nodes have fixed places.
 * - `'names'`, `'zoom'` and `'crossings'`: layers would hide more names, show
 *   the graph much smaller or cross more edges.
 */
export type AutoLayoutReason =
  | 'direction'
  | 'groups'
  | 'previous'
  | 'size'
  | 'no-direction'
  | 'cycles'
  | 'pinned'
  | 'names'
  | 'zoom'
  | 'crossings'

/** What `createAutoLayout` chose. */
export interface AutoLayoutReport {
  /**
   * `'organic'` is the result of `createInitialLayout`, `'layered'` that of
   * `createHierarchicalLayout`.
   */
  readonly arrangement: 'organic' | 'layered'
  /** The direction of the layers. */
  readonly direction?: HierarchicalLayoutDirection
  readonly reason: AutoLayoutReason
}

export interface AutoLayoutOptions {
  /**
   * The size of the view that will show the result. An engine and the graph
   * components know it, so you need it only for your own calls of `run()`.
   */
  readonly viewSize?: LayoutSize
  /**
   * Options for the layers, for example their distance. With a `direction`, the
   * layout does not look for the best one.
   */
  readonly layers?: Omit<HierarchicalLayoutOptions, 'keepOrder'>
  /** Called after each run with what it chose, for example to show it. */
  readonly onReport?: (report: AutoLayoutReport) => void
}

export interface AutoLayout<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphLayout<NodeData, EdgeData> {
  /** About the last run that is complete. */
  readonly report: AutoLayoutReport | undefined
}

/** A finished arrangement, and how well people can read it. */
interface Picture {
  readonly result: LayoutResult
  readonly zoom: number
  readonly hiddenNames: number
  readonly crossings: number
}

/**
 * Arranges a small graph in layers when its edges have a clear direction and
 * the layers cost neither names nor size nor many crossings. All other graphs
 * get the picture of `createInitialLayout()`. It tries both and compares the
 * results, because the data alone does not tell which one is easier to read.
 *
 * `report` says what it chose and why. When data changes in an engine, the
 * picture keeps its arrangement and nodes stay close to where they were.
 */
export function createAutoLayout<NodeData = unknown, EdgeData = unknown>({
  viewSize,
  layers = {},
  onReport
}: AutoLayoutOptions = {}): AutoLayout<NodeData, EdgeData> {
  if (viewSize && !(viewSize.width > 0 && viewSize.height > 0))
    throw new RangeError('The view size must be larger than zero.')
  // Fails now rather than in the first run.
  createHierarchicalLayout(layers)
  let report: AutoLayoutReport | undefined

  return Object.freeze({
    name: 'auto',
    configurationKey: JSON.stringify([viewSize, layers]),
    capabilities: Object.freeze({
      abortSignal: true,
      nodeGeometry: 'optional' as const,
      measuresNodes: true,
      edgeRoutes: true,
      edgeRoutesByDefault: true,
      groups: true,
      labelRoom: true,
      previousPositions: true
    }),
    get report() {
      return report
    },
    async run(
      snapshot: LayoutInput<NodeData, EdgeData>,
      context: LayoutRunContext = {}
    ) {
      const view = viewSize ?? context.viewSize
      const finish = (result: LayoutResult, next: AutoLayoutReport) => {
        // A run that something else replaced has no picture.
        if (context.signal?.aborted) return result
        report = Object.freeze(next)
        onReport?.(report)
        return result
      }
      // The same graph gets the same picture, wherever its nodes are now.
      const input = {
        ...snapshot,
        nodes: snapshot.nodes.map((node) => ({ ...node, position: null }))
      } as LayoutInput<NodeData, EdgeData>
      const known = context.previousPositions ?? []
      const previous =
        known.length > 0 && known.length >= input.nodes.length * KNOWN_SHARE
          ? new Map<string, Point>(
              known.map(({ key, position }) => [key, position])
            )
          : undefined

      const arrangeOrganic = async () => {
        const result = await createInitialLayout<NodeData, EdgeData>({
          ...(view && { viewSize: view }),
          ...(previous && { previousPositions: previous })
        }).run(input, context)
        // Bends of earlier layers must not stay.
        return context.output && context.output.edgeRoutes !== 'ignore'
          ? { ...result, edgeRoutes: { mode: 'replace' as const, items: [] } }
          : result
      }
      const arrangeLayers = (direction: HierarchicalLayoutDirection) =>
        createHierarchicalLayout<NodeData, EdgeData>({
          ...layers,
          direction,
          keepOrder: previous !== undefined
        }).runInSlices(input, context)
      const organic = async (reason: AutoLayoutReason) =>
        finish(await arrangeOrganic(), { arrangement: 'organic', reason })
      const layered = async (
        direction: HierarchicalLayoutDirection,
        reason: AutoLayoutReason
      ) =>
        finish(await arrangeLayers(direction), {
          arrangement: 'layered',
          direction,
          reason
        })

      const before = previous && directionOf(input, previous, layers.direction)
      if (context.groups?.length)
        return layered(before ?? layers.direction ?? 'TB', 'groups')
      if (context.fixedNodes?.length) return organic('pinned')
      const obstacle = findObstacle(input)
      if (obstacle === 'size') return organic(obstacle)
      if (previous)
        return before ? layered(before, 'previous') : organic('previous')
      if (obstacle) return organic(obstacle)

      const judge = (result: LayoutResult) =>
        runInSlices(
          readPicture(input, result, context, view ?? USUAL_VIEW),
          context.signal,
          'The automatic layout was cancelled.'
        )
      const plain = await judge(await arrangeOrganic())
      let best:
        | (Picture & { readonly direction: HierarchicalLayoutDirection })
        | undefined
      const { width, height } = view ?? USUAL_VIEW
      // The first one wins when both are equally good.
      const directions = layers.direction
        ? [layers.direction]
        : width >= height
          ? (['LR', 'TB'] as const)
          : (['TB', 'LR'] as const)
      for (const direction of directions) {
        const picture = await judge(await arrangeLayers(direction))
        if (!best || isEasierToRead(picture, best))
          best = { ...picture, direction }
      }
      const { direction, result } = best!
      const drawback = findDrawback(best!, plain, input.edges.length)
      return drawback
        ? finish(plain.result, { arrangement: 'organic', reason: drawback })
        : finish(result, {
            arrangement: 'layered',
            direction,
            reason: 'direction'
          })
    }
  })
}

function isEasierToRead(one: Picture, two: Picture): boolean {
  if (one.hiddenNames !== two.hiddenNames)
    return one.hiddenNames < two.hiddenNames
  const areLarge = Math.min(one.zoom, two.zoom) >= GOOD_ZOOM
  return areLarge && one.crossings !== two.crossings
    ? one.crossings < two.crossings
    : one.zoom > two.zoom
}

function findDrawback(
  layers: Picture,
  plain: Picture,
  edges: number
): 'names' | 'zoom' | 'crossings' | undefined {
  if (layers.hiddenNames > plain.hiddenNames) return 'names'
  const least = Math.min(GOOD_ZOOM, plain.zoom * SIMILAR_ZOOM)
  if (layers.zoom < Math.max(LEAST_ZOOM, least)) return 'zoom'
  return layers.crossings >
    plain.crossings + Math.max(FEW_CROSSINGS, edges * MORE_CROSSINGS_PER_EDGE)
    ? 'crossings'
    : undefined
}

function* readPicture(
  { nodes, edges }: LayoutInput,
  result: LayoutResult,
  { geometry, labelSizes }: LayoutRunContext,
  view: LayoutSize
): Generator<void, Picture> {
  const sizes = new Map(geometry?.nodes.map(({ key, size }) => [key, size]))
  const names = new Map(
    labelSizes?.flatMap(({ ownerType, ownerKey, size }) =>
      ownerType === 'node' ? [[ownerKey, size] as const] : []
    )
  )
  const places = new Map(
    result.positions.map(({ key, position }) => [key, position])
  )
  const { zoom, hidden } = judgePicture(
    nodes.map(({ key }) => places.get(key)!),
    nodes.map(({ key, attributes }): LabeledNode => ({
      ...(sizes.get(key) ?? getSourceNodeSize(attributes) ?? UNMEASURED),
      name: names.get(key)
    })),
    view
  )
  yield
  const { total } = yield* countCrossings(edges, result)
  return { result, zoom, hiddenNames: hidden, crossings: total }
}

/** What speaks against layers before anything is arranged. */
function findObstacle({
  nodes,
  edges
}: LayoutInput): 'size' | 'no-direction' | 'cycles' | undefined {
  const links = edges.filter(
    ({ sourceKey, targetKey }) => sourceKey !== targetKey
  )
  if (nodes.length > MOST_NODES || links.length === 0) return 'size'
  if (links.filter(({ directed }) => !directed).length * 2 >= links.length)
    return 'no-direction'
  return countInCycles(nodes, links) >= nodes.length * MOST_IN_CYCLES
    ? 'cycles'
    : undefined
}

/** How many nodes a path leads back to. The graph is small. */
function countInCycles(
  nodes: LayoutInput['nodes'],
  links: LayoutInput['edges']
): number {
  const next = new Map<string, string[]>(nodes.map(({ key }) => [key, []]))
  for (const { sourceKey, targetKey } of links)
    next.get(sourceKey)?.push(targetKey)
  return nodes.filter(({ key }) => {
    const reached = new Set(next.get(key))
    for (const other of reached)
      for (const target of next.get(other) ?? []) reached.add(target)
    return reached.has(key)
  }).length
}

/** The direction of a picture in layers, or nothing for any other picture. */
function directionOf(
  { nodes, edges }: LayoutInput,
  places: ReadonlyMap<string, Point>,
  wanted: HierarchicalLayoutDirection | undefined
): HierarchicalLayoutDirection | undefined {
  const known = nodes.flatMap(({ key }) => places.get(key) ?? [])
  const moves = edges.flatMap(({ sourceKey, targetKey }) => {
    const from = places.get(sourceKey)
    const to = places.get(targetKey)
    return from && to && from !== to
      ? [{ x: to.x - from.x, y: to.y - from.y }]
      : []
  })
  const directions = wanted ? [wanted] : (['LR', 'TB'] as const)
  return directions.find((direction) => {
    const axis = direction === 'LR' || direction === 'RL' ? 'x' : 'y'
    const sign = direction === 'LR' || direction === 'TB' ? 1 : -1
    const forward = moves.filter((move) => move[axis] * sign > SAME_LAYER)
    if (moves.length === 0 || forward.length < moves.length * MOST_FORWARD)
      return false
    const across = axis === 'x' ? 'y' : 'x'
    const isAligned = (line: 'x' | 'y') => {
      const lines = new Set(
        known.map((place) => Math.round(place[line] / SAME_LAYER))
      )
      return lines.size <= Math.max(1, known.length * 0.7)
    }
    // A chain has one node in each layer, but all of them on one line.
    return isAligned(axis) || isAligned(across)
  })
}
