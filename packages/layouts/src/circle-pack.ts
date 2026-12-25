import type { GraphBounds, GraphId, GraphNode } from '@graphspotlight/core'
import {
  circleRadius,
  normalizeCirclePackSpacing,
  packCircleForest,
  resolveParents,
  type PackedCircle,
  type ResolvedCirclePackSpacing
} from './circle-packing.js'
import {
  normalizeHierarchyOptions,
  resolveHierarchy,
  type ResolvedHierarchyOptions,
  type TreeTraversal
} from './hierarchy.js'
import {
  compareKeys,
  normalizeStructuralOptions,
  prepareStructuralGraph,
  structuralGap,
  type StructuralLayoutOptions,
  type StructuralNode,
  type StructuralOptions
} from './structural.js'
import type {
  GraphLayout,
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import { freezeLayoutResult } from './utils.js'

export interface CirclePackLayoutOptions<N = unknown, E = unknown> extends Pick<
  StructuralLayoutOptions,
  'origin' | 'nodeGap' | 'maxNodes' | 'maxEdges'
> {
  /**
   * Returns the ID of the circle around a node, or null for an outermost one.
   * Leave it out to read parents from the edges, as the tree layout does.
   */
  readonly parentId?: (
    node: GraphNode<N>,
    snapshot: LayoutInput<N, E>
  ) => GraphId | null | undefined
  /** For edges only. `strict`, the default, rejects cycles and second parents. */
  readonly mode?: 'strict' | 'spanning'
  /** For edges only. `outgoing`, the default, goes from parent to child. */
  readonly traversal?: TreeTraversal
  /** For edges only. */
  readonly rootIds?: readonly GraphId[]
  /**
   * Radius of a node with nothing inside. Return the square root of a value to
   * make areas comparable. Without it, the measured size counts.
   */
  readonly radius?:
    number | ((node: GraphNode<N>, snapshot: LayoutInput<N, E>) => number)
  /** Space between a circle and the circles inside it. Default 8. */
  readonly padding?: number
}
export interface CirclePackLayoutDiagnostics {
  /** Every circle with its radius, outer ones first. */
  readonly circles: readonly PackedCircle[]
  readonly rootKeys: readonly string[]
  /** Visible edges that did not decide a parent. */
  readonly referenceEdgeKeys: readonly string[]
  /** Nodes without children, a radius or a measured size. They count as points. */
  readonly pointNodeKeys: readonly string[]
}

/** Children lie inside the circle of their parent. */
export class CirclePackLayout<N = unknown, E = unknown> implements GraphLayout<
  N,
  E
> {
  readonly name = 'circle-pack'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'optional' as const,
    measuresNodes: true,
    edgeRoutes: false,
    labelPlacements: false
  })
  private readonly common: StructuralOptions
  private readonly spacing: ResolvedCirclePackSpacing
  private readonly hierarchy: ResolvedHierarchyOptions
  private readonly parentId: CirclePackLayoutOptions<N, E>['parentId']
  private readonly radius: CirclePackLayoutOptions<N, E>['radius']
  private diagnostics: CirclePackLayoutDiagnostics | null = null
  constructor(options: CirclePackLayoutOptions<N, E> = {}) {
    const { origin, nodeGap, maxNodes, maxEdges } = options
    this.common = normalizeStructuralOptions({
      origin,
      nodeGap,
      maxNodes,
      maxEdges
    })
    this.spacing = normalizeCirclePackSpacing(options)
    this.hierarchy = normalizeHierarchyOptions(options)
    this.parentId = options.parentId
    this.radius = options.radius
    if (this.parentId !== undefined) {
      if (typeof this.parentId !== 'function')
        throw new TypeError('Circle pack parentId must be a function.')
      for (const field of ['mode', 'traversal', 'rootIds'] as const)
        if (options[field] !== undefined)
          throw new TypeError(
            `Circle pack ${field} applies to edges and cannot be combined with parentId.`
          )
    }
    if (this.radius !== undefined && typeof this.radius !== 'function')
      structuralGap(this.radius, 'Circle radius')
  }
  /** Undefined with callbacks, which cannot be compared. */
  get configurationKey(): string | undefined {
    return this.parentId || typeof this.radius === 'function'
      ? undefined
      : JSON.stringify([this.common, this.spacing, this.hierarchy, this.radius])
  }
  getDiagnostics(): CirclePackLayoutDiagnostics | null {
    return this.diagnostics
  }
  run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext): LayoutResult {
    this.diagnostics = null
    const graph = prepareStructuralGraph(snapshot, context, this.common)
    const { nodes } = graph
    const ids = nodes.map(({ source }) => source.id)
    const { parents, references } = this.readParents(snapshot, graph)

    const unmeasured = new Set(graph.pointNodeKeys)
    const pointNodeKeys: string[] = []
    const circles = packCircleForest(
      ids,
      parents,
      (index) => {
        const node = nodes[index]
        const { key } = node.source
        if (this.radius !== undefined)
          return circleRadius(
            typeof this.radius === 'function'
              ? this.radius(node.source, snapshot)
              : this.radius,
            key
          )
        if (unmeasured.has(key)) pointNodeKeys.push(key)
        return measuredRadius(node)
      },
      this.spacing
    )

    const byId = new Map(circles.map((circle) => [circle.id, circle]))
    this.diagnostics = Object.freeze({
      circles,
      rootKeys: Object.freeze(
        nodes
          .filter((_, index) => parents[index] < 0)
          .map(({ source }) => source.key)
      ),
      referenceEdgeKeys: Object.freeze(references),
      pointNodeKeys: Object.freeze(pointNodeKeys.sort(compareKeys))
    })
    return freezeLayoutResult(
      snapshot.nodes.map(({ id, key }) => ({
        id,
        key,
        position: byId.get(id)!
      })),
      boundsOf(circles),
      graph.measured ? graph.geometry.provenance : undefined
    )
  }

  private readParents(
    snapshot: LayoutInput<N, E>,
    graph: ReturnType<typeof prepareStructuralGraph<N, E>>
  ): { parents: readonly number[]; references: string[] } {
    const { nodes } = graph
    if (this.parentId) {
      const parentId = this.parentId
      return {
        parents: resolveParents(
          nodes.map(({ source }) => source.id),
          (index) => parentId(nodes[index].source, snapshot)
        ),
        references: snapshot.edges.map(({ key }) => key).sort(compareKeys)
      }
    }
    const { children, references } = resolveHierarchy(
      snapshot,
      graph,
      this.hierarchy
    )
    const indexByKey = new Map(nodes.map(({ source }, at) => [source.key, at]))
    const parents = nodes.map(() => -1)
    for (const [key, inside] of children)
      for (const child of inside)
        parents[indexByKey.get(child)!] = indexByKey.get(key)!
    return { parents, references }
  }
}

/** A body as wide as high counts as a circle, any other as its corners need. */
function measuredRadius<N>({ geometry }: StructuralNode<N>): number {
  const { size, padding } = geometry
  const { left, right, top, bottom } = padding
  return size.width === size.height
    ? size.width / 2 + Math.max(left, right, top, bottom)
    : Math.hypot(
        size.width / 2 + Math.max(left, right),
        size.height / 2 + Math.max(top, bottom)
      )
}

function boundsOf(circles: readonly PackedCircle[]): GraphBounds | null {
  if (circles.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { x, y, radius, depth } of circles) {
    // Everything else lies inside the outermost circles.
    if (depth > 0) break
    minX = Math.min(minX, x - radius)
    minY = Math.min(minY, y - radius)
    maxX = Math.max(maxX, x + radius)
    maxY = Math.max(maxY, y + radius)
  }
  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

/**
 * Creates a layout that places circles inside circles, such as files inside
 * folders. It returns positions only. `getDiagnostics().circles` has the radius
 * for each node, and `packCircles()` returns both without an engine.
 */
export function createCirclePackLayout<N = unknown, E = unknown>(
  options: CirclePackLayoutOptions<N, E> = {}
): CirclePackLayout<N, E> {
  return new CirclePackLayout<N, E>(options)
}
