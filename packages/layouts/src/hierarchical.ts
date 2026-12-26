import type { Point } from '@graphspotlight/core'
import { graphlib, layout as runDagreLayout } from '@dagrejs/dagre'

import type {
  GraphLayout,
  LayoutEdgeRoute,
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutLabelGeometry,
  LayoutNodePosition,
  LayoutPadding,
  LayoutRunContext,
  LayoutResult,
  LayoutSize
} from './types.js'
import {
  boundsFromGeometryBoxes,
  boundsFromPoints,
  freezeLayoutResult,
  freezePoint,
  validateFiniteNumber,
  validatePoint
} from './utils.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import {
  createGroupTree,
  separateGroups,
  type GroupBranch
} from './hierarchical-groups.js'
import { orderGroupedRanks, orderRanks } from './hierarchical-order.js'
import { routeOrthogonalEdges } from './hierarchical-orthogonal.js'
import { packParts, type PackablePart } from './hierarchical-packing.js'
import {
  edgesLeadingBack,
  placeLikeBefore,
  readPreviousPicture,
  type PreviousPicture
} from './hierarchical-previous.js'
import { rankNodes } from './hierarchical-ranks.js'
import { routeRankedEdges, type RankedBox } from './hierarchical-routes.js'

export const DEFAULT_HIERARCHICAL_LAYOUT_DIRECTION = 'TB'
export const DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING = 80
export const DEFAULT_HIERARCHICAL_LAYOUT_NODE_SPACING = 50
export const DEFAULT_HIERARCHICAL_LAYOUT_EDGE_SPACING = 20

/** Free space between two node names, and between an edge label and a node. */
const NAME_GAP = 12
const EDGE_LABEL_GAP = 12
/** One very long text must not stretch the whole picture. */
const MAX_LABEL_WIDTH = 320

const NO_PADDING: LayoutPadding = { top: 0, right: 0, bottom: 0, left: 0 }

/** Half the default node size, for routes in a graph that was not measured. */
const UNMEASURED_NODE_RADIUS = 16

export type HierarchicalLayoutDirection = 'TB' | 'BT' | 'LR' | 'RL'

/**
 * `'direct'` draws a straight line where no node is in the way. `'orthogonal'`
 * draws right angles only, and edges from or to one node share a line.
 */
export type HierarchicalLayoutEdgeRouting = 'direct' | 'orthogonal'

export interface HierarchicalLayoutOptions {
  readonly direction?: HierarchicalLayoutDirection
  readonly rankSpacing?: number
  readonly nodeSpacing?: number
  readonly edgeSpacing?: number
  /** Default `'direct'`. */
  readonly edgeRouting?: HierarchicalLayoutEdgeRouting
  /**
   * Arranges parts of the graph that no edge connects in rows, so that the
   * picture fits a screen. `false` places all of them side by side. Default
   * `true`. Has no effect in a graph with open groups.
   */
  readonly packComponents?: boolean
  /**
   * Arranges changed data like the picture before: nodes of a rank keep their
   * order, cycles their direction and separate parts their place, even when
   * another picture has fewer crossings. New nodes go next to their neighbors.
   * An engine run knows the picture before. Pass `previousPositions` to your own
   * calls of `run()`. Default `false`, so that the same graph always gets the
   * same picture. `center` then only applies to the first one.
   */
  readonly keepOrder?: boolean
  readonly center?: Point
}

export interface ResolvedHierarchicalLayoutOptions {
  readonly direction: HierarchicalLayoutDirection
  readonly rankSpacing: number
  readonly nodeSpacing: number
  readonly edgeSpacing: number
  readonly edgeRouting: HierarchicalLayoutEdgeRouting
  readonly packComponents: boolean
  readonly keepOrder: boolean
  readonly center: Point
}

export class HierarchicalLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'hierarchical'
  readonly capabilities

  readonly options: ResolvedHierarchicalLayoutOptions

  constructor(options: HierarchicalLayoutOptions = {}) {
    this.options = normalizeHierarchicalLayoutOptions(options)
    this.capabilities = Object.freeze({
      nodeGeometry: 'optional' as const,
      measuresNodes: true,
      edgeRoutes: true,
      edgeRoutesByDefault: true,
      groups: true,
      labelRoom: true,
      labelPlacements: false,
      previousPositions: this.options.keepOrder
    })
  }

  get configurationKey(): string {
    return JSON.stringify(this.options)
  }

  run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): LayoutResult {
    const geometrySnapshot =
      context?.geometry === undefined
        ? undefined
        : freezeLayoutGeometrySnapshot(context.geometry)
    const geometry = resolveNodeGeometry(snapshot, geometrySnapshot)
    if (context?.output?.labelPlacements === 'required') {
      throw new Error(
        'Hierarchical layout does not support required label placements.'
      )
    }
    const routeRequest = context?.output?.edgeRoutes ?? 'ignore'

    if (snapshot.nodes.length === 0) {
      const result = freezeLayoutResult([], null, geometrySnapshot?.provenance)
      return routeRequest === 'ignore' ? result : withRoutes(result, [])
    }

    const groups = createGroupTree(context?.groups, snapshot.nodes)
    const labels = labelRoom(context?.labelSizes)
    const horizontal =
      this.options.direction === 'LR' || this.options.direction === 'RL'
    // Dagre places nodes that nobody measured as points. Boxes around them need
    // a size that is close to the drawn one.
    const pointSize = groups === undefined ? 1 : 2 * UNMEASURED_NODE_RADIUS
    const boxes = new Map<string, NodeBox>()
    for (const { key } of snapshot.nodes) {
      const measured = geometry.get(key)
      const { width, height } = measured?.size ?? { width: 0, height: 0 }
      const padding = measured?.padding ?? NO_PADDING
      // The gap to the next node already has room for a part of a long name.
      const name =
        ((labels.names.get(key) ?? 0) +
          NAME_GAP -
          (horizontal ? this.options.rankSpacing : this.options.nodeSpacing)) /
        2
      const left = Math.max(width / 2 + padding.left, name)
      const right = Math.max(width / 2 + padding.right, name)
      const isPoint = geometrySnapshot === undefined
      boxes.set(key, {
        body: { width, height },
        padding,
        width: Math.max(
          isPoint ? pointSize : width + padding.left + padding.right,
          name > 0 ? left + right : 0
        ),
        height: isPoint ? pointSize : height + padding.top + padding.bottom,
        aside: name > 0 ? left - right : padding.left - padding.right,
        down: padding.top - padding.bottom
      })
    }

    const previous = this.options.keepOrder
      ? readPreviousPicture(
          context?.previousPositions,
          snapshot.nodes,
          this.options.direction
        )
      : undefined

    // Edges only connect nodes of one part, so each part gets its own picture.
    const parts =
      groups === undefined && this.options.packComponents
        ? connectedParts(snapshot)
        : [snapshot]
    const arranged = parts.map((part) =>
      this.arrange(
        part,
        boxes,
        labels.edges,
        groups,
        previous,
        geometrySnapshot === undefined,
        routeRequest !== 'ignore'
      )
    )
    const partGap = (this.options.nodeSpacing + this.options.rankSpacing) / 2
    if (previous !== undefined) placeLikeBefore(arranged, previous, partGap)
    else if (arranged.length > 1) packParts(arranged, partGap)
    const centers = new Map<string, Point>()
    const routes = new Map<string, readonly Point[]>()
    for (const part of arranged) {
      const { x, y } = part.moved
      for (const [key, center] of part.centers)
        centers.set(
          key,
          x === 0 && y === 0 ? center : { x: center.x + x, y: center.y + y }
        )
      for (const [key, points] of part.routes)
        routes.set(
          key,
          points.map((point) => ({ x: point.x + x, y: point.y + y }))
        )
    }

    const boundsOf = (place: (key: string) => Point) =>
      geometrySnapshot === undefined
        ? boundsFromPoints(snapshot.nodes.map(({ key }) => place(key)))
        : boundsFromGeometryBoxes(
            snapshot.nodes.map(({ key }) => ({
              position: place(key),
              size: boxes.get(key)!.body,
              padding: boxes.get(key)!.padding
            }))
          )
    const dagreBounds = boundsOf((key) => centers.get(key)!)

    if (dagreBounds === null) {
      return freezeLayoutResult([], null)
    }

    // A picture that follows another one stays where that one was.
    const offsetX =
      previous === undefined
        ? this.options.center.x - (dagreBounds.minX + dagreBounds.maxX) / 2
        : 0
    const offsetY =
      previous === undefined
        ? this.options.center.y - (dagreBounds.minY + dagreBounds.maxY) / 2
        : 0
    const positions = snapshot.nodes.map(({ id, key }): LayoutNodePosition => {
      const { x, y } = centers.get(key)!
      return { id, key, position: { x: x + offsetX, y: y + offsetY } }
    })
    const placed = new Map(
      positions.map(({ key, position }) => [key, position])
    )

    const result = freezeLayoutResult(
      positions,
      boundsOf((key) => placed.get(key)!),
      geometrySnapshot?.provenance
    )
    if (routeRequest === 'ignore') return result
    // The engine compares both ends with the exact positions of this result.
    const ends = new Map(
      result.positions.map((item) => [item.key, item.position])
    )
    return withRoutes(
      result,
      snapshot.edges.flatMap((edge): LayoutEdgeRoute[] => {
        const points = routes.get(edge.key)
        if (points === undefined) return []
        return [
          Object.freeze({
            id: edge.id,
            key: edge.key,
            kind: 'polyline' as const,
            points: Object.freeze([
              ends.get(edge.sourceKey)!,
              ...points
                .slice(1, -1)
                .map(({ x, y }) =>
                  freezePoint({ x: x + offsetX, y: y + offsetY })
                ),
              ends.get(edge.targetKey)!
            ])
          })
        ]
      })
    )
  }

  /** Places connected nodes with Dagre and routes the edges between them. */
  private arrange(
    { nodes, edges }: Part,
    boxes: ReadonlyMap<string, NodeBox>,
    labels: ReadonlyMap<string, LayoutSize>,
    groups: GroupBranch | undefined,
    previous: PreviousPicture | undefined,
    isUnmeasured: boolean,
    wantsRoutes: boolean
  ): ArrangedPart {
    const { direction, rankSpacing, nodeSpacing, edgeSpacing } = this.options
    const horizontal = direction === 'LR' || direction === 'RL'
    const graph = new graphlib.Graph({
      multigraph: true,
      compound: groups !== undefined
    })
    graph.setGraph({
      rankdir: direction,
      // Dagre also takes a function here, which its types leave out.
      ranker: rankNodes as unknown as string,
      ranksep: rankSpacing,
      nodesep: nodeSpacing,
      edgesep: edgeSpacing
    })
    for (const { key } of nodes) {
      const { width, height } = boxes.get(key)!
      graph.setNode(dagreKey(key), { width, height })
    }

    // Dagre can leave parallel edge routing nodes unpositioned, so project each
    // directed pair as one edge with the combined weight of its original
    // unit-weight edges. Routes of parallel edges are spread apart afterwards.
    const dagreEdges = new Map<
      string,
      {
        weight: number
        width?: number
        height?: number
        labelpos?: 'c'
        points?: readonly Point[]
      }
    >()
    const leadsBack = previous && edgesLeadingBack(nodes, edges, previous)
    for (const edge of edges) {
      const pair = directedPair(edge)
      let label = dagreEdges.get(pair)
      if (label === undefined) {
        label = { weight: 1 }
        dagreEdges.set(pair, label)
        const ends = [dagreKey(edge.sourceKey), dagreKey(edge.targetKey)]
        if (leadsBack?.has(edge)) ends.reverse()
        graph.setEdge(ends[0], ends[1], label, dagreKey(edge.key))
      } else {
        label.weight++
      }
      const size = labels.get(edge.key)
      if (size === undefined || edge.sourceKey === edge.targetKey) continue
      // The gap between two ranks already has room for a part of the label.
      const free = rankSpacing - 2 * EDGE_LABEL_GAP
      label.labelpos = 'c'
      label.width = Math.max(
        label.width ?? 0,
        horizontal ? size.width - free : size.width
      )
      label.height = Math.max(
        label.height ?? 0,
        horizontal ? size.height : size.height - free
      )
    }

    if (groups !== undefined) nestGroups(graph, groups)

    const inputIndexes = new Map(
      nodes.map(({ key }, index) => [dagreKey(key), index])
    )
    const inputIndex = (key: string) => inputIndexes.get(key)
    const previousPlaces =
      previous &&
      new Map(nodes.map(({ key }) => [dagreKey(key), previous.across(key)]))
    const previousPlace =
      previousPlaces && ((key: string) => previousPlaces.get(key))
    if (nodes.length > 1 || groups !== undefined)
      runDagreLayout(graph, {
        // Groups restrict the order, and Dagre keeps to that.
        ...(groups === undefined
          ? {
              customOrder: (ranked: unknown) =>
                orderRanks(ranked as graphlib.Graph, inputIndex, previousPlace)
            }
          : previousPlace && {
              customOrder: (ranked: unknown) =>
                orderGroupedRanks(
                  ranked as graphlib.Graph,
                  inputIndex,
                  previousPlace
                )
            })
      })
    else {
      const only = graph.node(dagreKey(nodes[0].key))
      only.x = only.width / 2
      only.y = only.height / 2
    }

    if (groups !== undefined)
      separateGroups(
        groups,
        new Map(nodes.map(({ key }) => [key, graph.node(dagreKey(key))])),
        edges,
        { horizontal, rankSpacing, nodeSpacing }
      )

    const centers = new Map(
      nodes.map(({ id, key }) => {
        const position = graph.node(dagreKey(key))
        if (
          !position ||
          !Number.isFinite(position.x) ||
          !Number.isFinite(position.y)
        ) {
          throw new Error(
            `Hierarchical layout did not position node ${String(id)}.`
          )
        }
        const { aside, down } = boxes.get(key)!
        return [
          key,
          { x: position.x + aside / 2, y: position.y + down / 2 }
        ] as const
      })
    )

    const diameter =
      2 * Math.min(UNMEASURED_NODE_RADIUS, nodeSpacing / 3, rankSpacing / 5)
    const unmeasured = { width: diameter, height: diameter }
    const rankedBoxes = nodes.map(({ key }): RankedBox => {
      const { x, y, width, height } = graph.node(dagreKey(key))
      return {
        key,
        box: { x, y },
        boxSize: isUnmeasured ? unmeasured : { width, height },
        center: centers.get(key)!,
        bodySize: isUnmeasured ? unmeasured : boxes.get(key)!.body
      }
    })
    let routes: ReadonlyMap<string, readonly Point[]> = new Map()
    if (wantsRoutes) {
      const pointsOf = (edge: (typeof edges)[number]) => {
        const points = dagreEdges.get(directedPair(edge))?.points
        return points && leadsBack?.has(edge) ? [...points].reverse() : points
      }
      const rankedEdges = edges.map((edge) => ({
        key: edge.key,
        sourceKey: edge.sourceKey,
        targetKey: edge.targetKey,
        points: pointsOf(edge)
      }))
      const routeOptions = {
        horizontal,
        rankSpacing,
        edgeSpacing,
        moved: groups !== undefined
      }
      if (this.options.edgeRouting === 'orthogonal') {
        const orthogonal = routeOrthogonalEdges(
          rankedBoxes,
          rankedEdges,
          routeOptions
        )
        routes = orthogonal.routes
        for (const [key, { x, y }] of centers) {
          const shift = orthogonal.shift(key)
          centers.set(
            key,
            horizontal ? { x: x + shift, y } : { x, y: y + shift }
          )
        }
      } else routes = routeRankedEdges(rankedBoxes, rankedEdges, routeOptions)
      // Edges arrive at the top, where a renderer draws its own loops.
      if (!horizontal)
        routes = new Map([
          ...routeLoopsBeside(
            edges,
            new Map(
              rankedBoxes.map(({ key, bodySize }) => [
                key,
                { center: centers.get(key)!, size: bodySize }
              ])
            ),
            nodeSpacing
          ),
          ...routes
        ])
    }

    let left = Infinity
    let top = Infinity
    let right = -Infinity
    let bottom = -Infinity
    const include = ({ x, y }: Point, width = 0, height = 0) => {
      left = Math.min(left, x - width / 2)
      right = Math.max(right, x + width / 2)
      top = Math.min(top, y - height / 2)
      bottom = Math.max(bottom, y + height / 2)
    }
    for (const [key, { x, y }] of centers) {
      const { aside, down, width, height } = boxes.get(key)!
      include({ x: x - aside / 2, y: y - down / 2 }, width, height)
    }
    for (const points of routes.values())
      for (const point of points) include(point)
    return {
      centers,
      routes,
      box: { x: left, y: top, width: right - left, height: bottom - top },
      moved: { x: 0, y: 0 }
    }
  }
}

/** The room of a node and where the center of its body lies in it. */
interface NodeBox {
  readonly body: LayoutSize
  readonly padding: LayoutPadding
  readonly width: number
  readonly height: number
  readonly aside: number
  readonly down: number
}

type Part = Pick<LayoutInput, 'nodes' | 'edges'>

interface ArrangedPart extends PackablePart {
  readonly centers: ReadonlyMap<string, Point>
  readonly routes: ReadonlyMap<string, readonly Point[]>
}

/** Splits a graph into parts without an edge between them, in input order. */
function connectedParts({ nodes, edges }: Part): Part[] {
  const partOf = new Map<string, number>()
  const near = new Map(nodes.map(({ key }) => [key, [] as string[]]))
  for (const { sourceKey, targetKey } of edges) {
    near.get(sourceKey)!.push(targetKey)
    near.get(targetKey)!.push(sourceKey)
  }
  let count = 0
  for (const { key: first } of nodes) {
    if (partOf.has(first)) continue
    const open = [first]
    partOf.set(first, count)
    while (open.length > 0)
      for (const key of near.get(open.pop()!)!)
        if (!partOf.has(key)) {
          partOf.set(key, count)
          open.push(key)
        }
    count++
  }
  if (count < 2) return [{ nodes, edges }]
  const parts = Array.from({ length: count }, () => ({
    nodes: [] as Part['nodes'][number][],
    edges: [] as Part['edges'][number][]
  }))
  for (const node of nodes) parts[partOf.get(node.key)!].nodes.push(node)
  for (const edge of edges) parts[partOf.get(edge.sourceKey)!].edges.push(edge)
  return parts
}

/** Widths of node names and sizes of edge labels, by the key of their owner. */
function labelRoom(sizes: readonly LayoutLabelGeometry[] = []): {
  readonly names: ReadonlyMap<string, number>
  readonly edges: ReadonlyMap<string, LayoutSize>
} {
  const names = new Map<string, number>()
  const edges = new Map<string, LayoutSize>()
  for (const { ownerType, ownerKey, size, padding } of sizes) {
    const width = Math.min(
      MAX_LABEL_WIDTH,
      size.width + padding.left + padding.right
    )
    const height = size.height + padding.top + padding.bottom
    if (ownerType === 'node')
      names.set(ownerKey, Math.max(width, names.get(ownerKey) ?? 0))
    else {
      const before = edges.get(ownerKey) ?? { width: 0, height: 0 }
      edges.set(ownerKey, {
        width: Math.max(width, before.width),
        height: Math.max(height, before.height)
      })
    }
  }
  return { names, edges }
}

/** World units from a node to its loop, and from one loop to the next. */
const LOOP_REACH = 24
const LOOP_SPACING = 10
/** Half the opening of the outermost loop, at most. */
const LOOP_HALF_HEIGHT = 16

/** Loops beside their node: the first one right, the second one left. */
function routeLoopsBeside(
  edges: LayoutInput['edges'],
  nodes: ReadonlyMap<
    string,
    { readonly center: Point; readonly size: { width: number; height: number } }
  >,
  nodeSpacing: number
): Map<string, readonly Point[]> {
  const loops = new Map<string, string[]>()
  for (const { key, sourceKey, targetKey } of edges)
    if (sourceKey === targetKey) {
      const keys = loops.get(sourceKey)
      if (keys) keys.push(key)
      else loops.set(sourceKey, [key])
    }
  const routes = new Map<string, readonly Point[]>()
  for (const [nodeKey, keys] of loops) {
    const { center, size } = nodes.get(nodeKey)!
    const half = Math.min(LOOP_HALF_HEIGHT, size.height * 0.3)
    if (!(half > 0)) continue
    keys.forEach((key, index) => {
      const side = index % 2 === 0 ? 1 : -1
      const count = Math.ceil((keys.length - (index % 2)) / 2)
      const place = Math.floor(index / 2) + 1
      // The outermost loop stays clear of the next node.
      const outer = Math.min(
        LOOP_REACH + LOOP_SPACING * (count - 1),
        nodeSpacing * 0.7
      )
      const spacing = Math.min(LOOP_SPACING, outer / count)
      const x =
        center.x + side * (size.width / 2 + outer - spacing * (count - place))
      const y = (half * place) / count
      routes.set(key, [
        center,
        { x: center.x, y: center.y - y },
        { x, y: center.y - y },
        { x, y: center.y + y },
        { x: center.x, y: center.y + y },
        center
      ])
    })
  }
  return routes
}

/** Tells Dagre which nodes belong together, so that it keeps them close. */
function nestGroups(graph: graphlib.Graph, tree: GroupBranch): void {
  let count = 0
  const visit = (branch: GroupBranch, parent: string | undefined): void => {
    for (const key of branch.nodeKeys)
      if (parent !== undefined) graph.setParent(dagreKey(key), parent)
    for (const group of branch.groups) {
      const key = `group:${count++}`
      graph.setNode(key, {})
      if (parent !== undefined) graph.setParent(key, parent)
      visit(group, key)
    }
  }
  visit(tree, undefined)
}

function withRoutes(
  result: LayoutResult,
  routes: readonly LayoutEdgeRoute[]
): LayoutResult {
  return Object.freeze({
    ...result,
    edgeRoutes: Object.freeze({
      mode: 'replace' as const,
      items: Object.freeze(routes)
    })
  })
}

function directedPair(edge: {
  readonly sourceKey: string
  readonly targetKey: string
}): string {
  return JSON.stringify([edge.sourceKey, edge.targetKey])
}

/**
 * Dagre stores nodes in plain objects, where a key such as "constructor" or
 * "__proto__" reaches the object prototype. Only integer keys stay as they
 * are: they are safe, and objects list them in numeric order.
 */
function dagreKey(key: string): string {
  return /^(?:0|[1-9]\d*)$/.test(key) ? key : `n:${key}`
}

function resolveNodeGeometry<NodeData, EdgeData>(
  snapshot: LayoutInput<NodeData, EdgeData>,
  geometry: LayoutGeometrySnapshot | undefined
): Map<string, LayoutGeometrySnapshot['nodes'][number]> {
  if (geometry === undefined) return new Map()
  if (geometry.units !== 'world') {
    throw new Error('Hierarchical layout geometry units must be "world".')
  }
  if (geometry.provenance.graphVersion !== snapshot.version) {
    throw new Error(
      'Hierarchical layout geometry graph version does not match the layout input.'
    )
  }
  const snapshotNodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  const resolved = new Map<string, LayoutGeometrySnapshot['nodes'][number]>()
  for (const node of geometry.nodes) {
    const source = snapshotNodes.get(node.key)
    if (source === undefined || source.id !== node.id) {
      throw new Error(
        `Hierarchical layout geometry references unknown node ${JSON.stringify(node.id)}.`
      )
    }
    if (resolved.has(node.key)) {
      throw new Error(
        `Hierarchical layout geometry contains duplicate node key ${JSON.stringify(node.key)}.`
      )
    }
    resolved.set(node.key, node)
  }
  return resolved
}

/**
 * Creates a layered layout for directed graphs, such as dependencies and
 * processes. An edge that would pass behind another node gets bend points and
 * goes through the gaps between the nodes. Set `output: { edgeRoutes:
 * 'ignore' }` for a run to draw straight lines. Open groups get room for their
 * boxes, which contain only their own nodes.
 *
 * Siblings keep the order of the input unless another order has fewer
 * crossings. Unconnected parts of the graph are packed in rows. An engine run
 * also keeps room for node names and edge labels.
 */
export function createHierarchicalLayout<
  NodeData = unknown,
  EdgeData = unknown
>(
  options: HierarchicalLayoutOptions = {}
): HierarchicalLayout<NodeData, EdgeData> {
  return new HierarchicalLayout<NodeData, EdgeData>(options)
}

function normalizeHierarchicalLayoutOptions(
  options: HierarchicalLayoutOptions
): ResolvedHierarchicalLayoutOptions {
  const direction = options.direction ?? DEFAULT_HIERARCHICAL_LAYOUT_DIRECTION
  const rankSpacing =
    options.rankSpacing ?? DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING
  const nodeSpacing =
    options.nodeSpacing ?? DEFAULT_HIERARCHICAL_LAYOUT_NODE_SPACING
  const edgeSpacing =
    options.edgeSpacing ?? DEFAULT_HIERARCHICAL_LAYOUT_EDGE_SPACING
  const center = options.center ?? { x: 0, y: 0 }

  if (!['TB', 'BT', 'LR', 'RL'].includes(direction)) {
    throw new TypeError(
      'Hierarchical layout direction must be one of TB, BT, LR, or RL.'
    )
  }

  const edgeRouting = options.edgeRouting ?? 'direct'
  if (edgeRouting !== 'direct' && edgeRouting !== 'orthogonal') {
    throw new TypeError(
      'Hierarchical layout edgeRouting must be "direct" or "orthogonal".'
    )
  }
  const packComponents = options.packComponents ?? true
  if (typeof packComponents !== 'boolean') {
    throw new TypeError('Hierarchical layout packComponents must be a boolean.')
  }
  const keepOrder = options.keepOrder ?? false
  if (typeof keepOrder !== 'boolean') {
    throw new TypeError('Hierarchical layout keepOrder must be a boolean.')
  }

  validatePositiveSpacing(rankSpacing, 'rank spacing')
  validatePositiveSpacing(nodeSpacing, 'node spacing')
  validatePositiveSpacing(edgeSpacing, 'edge spacing')
  validatePoint(center, 'Hierarchical layout center')

  return Object.freeze({
    direction,
    rankSpacing,
    nodeSpacing,
    edgeSpacing,
    edgeRouting,
    packComponents,
    keepOrder,
    center: Object.freeze({ x: center.x, y: center.y })
  })
}

function validatePositiveSpacing(value: number, name: string): void {
  validateFiniteNumber(value, `Hierarchical layout ${name}`)

  if (value <= 0) {
    throw new RangeError(`Hierarchical layout ${name} must be greater than 0.`)
  }
}
