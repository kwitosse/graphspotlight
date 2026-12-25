import type { Point } from '@graphspotlight/core'
import { graphlib, layout as runDagreLayout } from '@dagrejs/dagre'

import type {
  GraphLayout,
  LayoutEdgeRoute,
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutNodePosition,
  LayoutRunContext,
  LayoutResult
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
import { rankNodes } from './hierarchical-ranks.js'
import { routeRankedEdges, type RankedBox } from './hierarchical-routes.js'

export const DEFAULT_HIERARCHICAL_LAYOUT_DIRECTION = 'TB'
export const DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING = 80
export const DEFAULT_HIERARCHICAL_LAYOUT_NODE_SPACING = 50
export const DEFAULT_HIERARCHICAL_LAYOUT_EDGE_SPACING = 20

/** Half the default node size, for routes in a graph that was not measured. */
const UNMEASURED_NODE_RADIUS = 16

export type HierarchicalLayoutDirection = 'TB' | 'BT' | 'LR' | 'RL'

export interface HierarchicalLayoutOptions {
  readonly direction?: HierarchicalLayoutDirection
  readonly rankSpacing?: number
  readonly nodeSpacing?: number
  readonly edgeSpacing?: number
  readonly center?: Point
}

export interface ResolvedHierarchicalLayoutOptions {
  readonly direction: HierarchicalLayoutDirection
  readonly rankSpacing: number
  readonly nodeSpacing: number
  readonly edgeSpacing: number
  readonly center: Point
}

export class HierarchicalLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'hierarchical'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'optional' as const,
    edgeRoutes: true,
    edgeRoutesByDefault: true,
    groups: true,
    labelPlacements: false
  })

  readonly options: ResolvedHierarchicalLayoutOptions

  constructor(options: HierarchicalLayoutOptions = {}) {
    this.options = normalizeHierarchicalLayoutOptions(options)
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
    // Dagre places nodes that nobody measured as points. Boxes around them need
    // a size that is close to the drawn one.
    const pointSize = groups === undefined ? 1 : 2 * UNMEASURED_NODE_RADIUS
    const graph = new graphlib.Graph({
      multigraph: true,
      compound: groups !== undefined
    })
    graph.setGraph({
      rankdir: this.options.direction,
      // Dagre also takes a function here, which its types leave out.
      ...(groups !== undefined && { ranker: rankNodes as unknown as string }),
      ranksep: this.options.rankSpacing,
      nodesep: this.options.nodeSpacing,
      edgesep: this.options.edgeSpacing
    })

    for (const node of snapshot.nodes) {
      const measured = geometry.get(node.key)
      graph.setNode(dagreKey(node.key), {
        width:
          geometrySnapshot === undefined
            ? pointSize
            : measured === undefined
              ? 0
              : measured.size.width +
                measured.padding.left +
                measured.padding.right,
        height:
          geometrySnapshot === undefined
            ? pointSize
            : measured === undefined
              ? 0
              : measured.size.height +
                measured.padding.top +
                measured.padding.bottom
      })
    }

    // Dagre can leave parallel edge routing nodes unpositioned, so project each
    // directed pair as one edge with the combined weight of its original
    // unit-weight edges. Routes of parallel edges are spread apart afterwards.
    const dagreEdges = new Map<
      string,
      { weight: number; points?: readonly Point[] }
    >()
    for (const edge of snapshot.edges) {
      const pair = directedPair(edge)
      const existing = dagreEdges.get(pair)
      if (existing === undefined) {
        const label = { weight: 1 }
        dagreEdges.set(pair, label)
        graph.setEdge(
          dagreKey(edge.sourceKey),
          dagreKey(edge.targetKey),
          label,
          dagreKey(edge.key)
        )
      } else {
        existing.weight++
      }
    }

    if (groups !== undefined) nestGroups(graph, groups)

    runDagreLayout(graph)

    const horizontal =
      this.options.direction === 'LR' || this.options.direction === 'RL'
    if (groups !== undefined)
      separateGroups(
        groups,
        new Map(
          snapshot.nodes.map(({ key }) => [key, graph.node(dagreKey(key))])
        ),
        snapshot.edges,
        {
          horizontal,
          rankSpacing: this.options.rankSpacing,
          nodeSpacing: this.options.nodeSpacing
        }
      )

    const dagreNodes = snapshot.nodes.map((node) => {
      const position = graph.node(dagreKey(node.key))
      const measured = geometry.get(node.key)

      if (
        !position ||
        !Number.isFinite(position.x) ||
        !Number.isFinite(position.y)
      ) {
        throw new Error(
          `Hierarchical layout did not position node ${String(node.id)}.`
        )
      }

      return {
        position: {
          x:
            position.x +
            ((measured?.padding.left ?? 0) - (measured?.padding.right ?? 0)) /
              2,
          y:
            position.y +
            ((measured?.padding.top ?? 0) - (measured?.padding.bottom ?? 0)) / 2
        },
        size: measured?.size ?? { width: 0, height: 0 },
        padding: measured?.padding ?? {
          top: 0,
          right: 0,
          bottom: 0,
          left: 0
        }
      }
    })
    const dagreBounds =
      geometrySnapshot === undefined
        ? boundsFromPoints(dagreNodes.map((node) => node.position))
        : boundsFromGeometryBoxes(dagreNodes)

    if (dagreBounds === null) {
      return freezeLayoutResult([], null)
    }

    const offsetX =
      this.options.center.x - (dagreBounds.minX + dagreBounds.maxX) / 2
    const offsetY =
      this.options.center.y - (dagreBounds.minY + dagreBounds.maxY) / 2
    const positions = snapshot.nodes.map((node, index): LayoutNodePosition => ({
      id: node.id,
      key: node.key,
      position: {
        x: dagreNodes[index].position.x + offsetX,
        y: dagreNodes[index].position.y + offsetY
      }
    }))

    const result = freezeLayoutResult(
      positions,
      geometrySnapshot === undefined
        ? boundsFromPoints(positions.map((position) => position.position))
        : boundsFromGeometryBoxes(
            positions.map((item, index) => ({
              position: item.position,
              size: dagreNodes[index].size,
              padding: dagreNodes[index].padding
            }))
          ),
      geometrySnapshot?.provenance
    )
    if (routeRequest === 'ignore') return result

    const diameter =
      2 *
      Math.min(
        UNMEASURED_NODE_RADIUS,
        this.options.nodeSpacing / 3,
        this.options.rankSpacing / 5
      )
    const unmeasured = { width: diameter, height: diameter }
    const routes = routeRankedEdges(
      snapshot.nodes.map((node, index): RankedBox => {
        const { x, y, width, height } = graph.node(dagreKey(node.key))
        const { position, size } = dagreNodes[index]
        const assumed = geometrySnapshot === undefined ? unmeasured : null
        return {
          key: node.key,
          box: { x, y },
          boxSize: assumed ?? { width, height },
          center: position,
          bodySize: assumed ?? size
        }
      }),
      snapshot.edges.map((edge) => ({
        key: edge.key,
        sourceKey: edge.sourceKey,
        targetKey: edge.targetKey,
        points: dagreEdges.get(directedPair(edge))?.points
      })),
      {
        horizontal,
        rankSpacing: this.options.rankSpacing,
        edgeSpacing: this.options.edgeSpacing,
        moved: groups !== undefined
      }
    )
    // Edges arrive at the top, where a renderer draws its own loops.
    const loops = horizontal
      ? new Map<string, readonly Point[]>()
      : routeLoopsBeside(
          snapshot.edges,
          new Map(
            snapshot.nodes.map(({ key }, index) => [
              key,
              {
                center: dagreNodes[index].position,
                size:
                  geometrySnapshot === undefined
                    ? unmeasured
                    : dagreNodes[index].size
              }
            ])
          ),
          this.options.nodeSpacing
        )
    // The engine compares both ends with the exact positions of this result.
    const centers = new Map(
      result.positions.map((item) => [item.key, item.position])
    )
    return withRoutes(
      result,
      snapshot.edges.flatMap((edge): LayoutEdgeRoute[] => {
        const points = routes.get(edge.key) ?? loops.get(edge.key)
        if (points === undefined) return []
        return [
          Object.freeze({
            id: edge.id,
            key: edge.key,
            kind: 'polyline' as const,
            points: Object.freeze([
              centers.get(edge.sourceKey)!,
              ...points
                .slice(1, -1)
                .map(({ x, y }) =>
                  freezePoint({ x: x + offsetX, y: y + offsetY })
                ),
              centers.get(edge.targetKey)!
            ])
          })
        ]
      })
    )
  }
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

  validatePositiveSpacing(rankSpacing, 'rank spacing')
  validatePositiveSpacing(nodeSpacing, 'node spacing')
  validatePositiveSpacing(edgeSpacing, 'edge spacing')
  validatePoint(center, 'Hierarchical layout center')

  return Object.freeze({
    direction,
    rankSpacing,
    nodeSpacing,
    edgeSpacing,
    center: Object.freeze({ x: center.x, y: center.y })
  })
}

function validatePositiveSpacing(value: number, name: string): void {
  validateFiniteNumber(value, `Hierarchical layout ${name}`)

  if (value <= 0) {
    throw new RangeError(`Hierarchical layout ${name} must be greater than 0.`)
  }
}
