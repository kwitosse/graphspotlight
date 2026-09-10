import type { Point } from '@graphora/core'
import { graphlib, layout as runDagreLayout } from '@dagrejs/dagre'

import type {
  GraphLayout,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult
} from './types.js'
import {
  boundsFromPoints,
  freezeLayoutResult,
  validateFiniteNumber,
  validatePoint
} from './utils.js'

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

  readonly options: ResolvedHierarchicalLayoutOptions

  constructor(options: HierarchicalLayoutOptions = {}) {
    this.options = normalizeHierarchicalLayoutOptions(options)
  }

  run(snapshot: LayoutInput<NodeData, EdgeData>): LayoutResult {
    if (snapshot.nodes.length === 0) {
      return freezeLayoutResult([], null)
    }

    const graph = new graphlib.Graph({ multigraph: true })
    graph.setGraph({
      rankdir: this.options.direction,
      ranksep: this.options.rankSpacing,
      nodesep: this.options.nodeSpacing,
      edgesep: this.options.edgeSpacing
    })
    graph.setDefaultEdgeLabel(() => ({}))

    for (const node of snapshot.nodes) {
      // Dagre lays out rectangles. Unit dimensions preserve Graphora's
      // point-position contract while allowing spacing to govern center gaps.
      graph.setNode(node.key, { width: 1, height: 1 })
    }

    for (const edge of snapshot.edges) {
      graph.setEdge(edge.sourceKey, edge.targetKey, {}, edge.key)
    }

    runDagreLayout(graph)

    const dagrePositions = snapshot.nodes.map((node) => {
      const position = graph.node(node.key)

      if (
        !position ||
        !Number.isFinite(position.x) ||
        !Number.isFinite(position.y)
      ) {
        throw new Error(
          `Hierarchical layout did not position node ${String(node.id)}.`
        )
      }

      return { x: position.x, y: position.y }
    })
    const dagreBounds = boundsFromPoints(dagrePositions)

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
        x: dagrePositions[index].x + offsetX,
        y: dagrePositions[index].y + offsetY
      }
    }))

    return freezeLayoutResult(
      positions,
      boundsFromPoints(positions.map((position) => position.position))
    )
  }
}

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
