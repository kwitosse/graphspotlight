import type { Point } from '@graphspotlight/core'
import { graphlib, layout as runDagreLayout } from '@dagrejs/dagre'

import type {
  GraphLayout,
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
  validateFiniteNumber,
  validatePoint
} from './utils.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'

export const DEFAULT_HIERARCHICAL_LAYOUT_DIRECTION = 'TB'
export const DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING = 80
export const DEFAULT_HIERARCHICAL_LAYOUT_NODE_SPACING = 50
export const DEFAULT_HIERARCHICAL_LAYOUT_EDGE_SPACING = 20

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
    edgeRoutes: false,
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

    if (snapshot.nodes.length === 0) {
      return freezeLayoutResult([], null, geometrySnapshot?.provenance)
    }

    const graph = new graphlib.Graph({ multigraph: true })
    graph.setGraph({
      rankdir: this.options.direction,
      ranksep: this.options.rankSpacing,
      nodesep: this.options.nodeSpacing,
      edgesep: this.options.edgeSpacing
    })

    for (const node of snapshot.nodes) {
      const measured = geometry.get(node.key)
      graph.setNode(dagreKey(node.key), {
        width:
          geometrySnapshot === undefined
            ? 1
            : measured === undefined
              ? 0
              : measured.size.width +
                measured.padding.left +
                measured.padding.right,
        height:
          geometrySnapshot === undefined
            ? 1
            : measured === undefined
              ? 0
              : measured.size.height +
                measured.padding.top +
                measured.padding.bottom
      })
    }

    // Dagre can leave parallel edge routing nodes unpositioned. This adapter
    // only needs node positions, so project each directed pair as one edge
    // with the combined weight of its original unit-weight edges.
    const dagreEdges = new Map<string, { weight: number }>()
    for (const edge of snapshot.edges) {
      const pair = JSON.stringify([edge.sourceKey, edge.targetKey])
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

    runDagreLayout(graph)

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

    return freezeLayoutResult(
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
  }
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
 * processes.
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
