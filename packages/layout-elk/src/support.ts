import type { InternalGraphId } from '@graphspotlight/core'
import type { LayoutInput } from '@graphspotlight/layouts'

/**
 * Requirements an application may ask of the ELK adapter. They exist so that
 * unsupported needs are explained before a run instead of being approximated.
 */
export interface ElkLayoutRequirements {
  /**
   * Nodes whose current coordinates must stay exactly where they are. ELK
   * Layered recomputes every coordinate, so any entry makes the run
   * unsupported. Use `IncrementalLayout` for exact pins.
   */
  readonly fixedNodeKeys?: readonly InternalGraphId[]
  /** Port-constrained routing; this adapter does not map semantic anchors to ELK ports. */
  readonly ports?: boolean
  /** Hierarchical (compound) nodes; this adapter maps a flat snapshot. */
  readonly compound?: boolean
}

export type ElkLayoutIssueCode =
  'fixed-nodes' | 'ports' | 'compound' | 'unknown-fixed-node'

export interface ElkLayoutIssue {
  readonly code: ElkLayoutIssueCode
  readonly message: string
}

export interface ElkLayoutPreflight {
  readonly status: 'supported' | 'unsupported'
  readonly issues: readonly ElkLayoutIssue[]
}

/** The declared subset of ELK that this adapter maps exactly. */
export const elkLayoutSupport = Object.freeze({
  algorithm: 'layered',
  supported: Object.freeze([
    'flat directed and undirected graphs, including self-loops and parallel edges',
    'measured node boxes (size plus padding) from Graphora layout geometry',
    'directions TB, BT, LR, RL',
    'orthogonal or polyline edge routes as center-anchored Graphora polylines',
    'model-order hint (nodes-and-edges) to reduce reordering after inserts',
    'abort through the engine signal; stale results are discarded'
  ]),
  unsupported: Object.freeze([
    'exact XY pins or fixed nodes (use IncrementalLayout)',
    'ports and port constraints',
    'compound or nested nodes',
    'spline routes and ELK label placement',
    'arbitrary ELK layoutOptions pass-through'
  ])
})

/**
 * Explain, before any ELK call or engine commit, whether a request fits the
 * declared subset. Never mutates the snapshot.
 */
export function preflightElkLayout<NodeData, EdgeData>(
  snapshot: LayoutInput<NodeData, EdgeData>,
  requirements: ElkLayoutRequirements = {}
): ElkLayoutPreflight {
  const issues: ElkLayoutIssue[] = []
  const keys = new Set(snapshot.nodes.map((node) => node.key))
  const fixed = requirements.fixedNodeKeys ?? []
  const unknown = fixed.filter((key) => !keys.has(key))
  if (unknown.length > 0) {
    issues.push(
      Object.freeze({
        code: 'unknown-fixed-node' as const,
        message: `Fixed node keys are not in the layout input: ${unknown.map((key) => JSON.stringify(key)).join(', ')}.`
      })
    )
  }
  if (fixed.length > unknown.length) {
    issues.push(
      Object.freeze({
        code: 'fixed-nodes' as const,
        message:
          'ELK Layered recomputes every coordinate and cannot keep exact pins. Use IncrementalLayout for fixed nodes.'
      })
    )
  }
  if (requirements.ports === true) {
    issues.push(
      Object.freeze({
        code: 'ports' as const,
        message:
          'This ELK adapter does not map semantic anchors or port constraints to ELK ports.'
      })
    )
  }
  if (requirements.compound === true) {
    issues.push(
      Object.freeze({
        code: 'compound' as const,
        message:
          'This ELK adapter lays out a flat snapshot. Expanded group frames are presentation overlays.'
      })
    )
  }
  return Object.freeze({
    status: issues.length === 0 ? 'supported' : 'unsupported',
    issues: Object.freeze(issues)
  })
}

export class ElkLayoutUnsupportedError extends Error {
  readonly issues: readonly ElkLayoutIssue[]

  constructor(issues: readonly ElkLayoutIssue[]) {
    super(
      `ELK layout request is outside the supported subset: ${issues.map((issue) => issue.message).join(' ')}`
    )
    this.name = 'ElkLayoutUnsupportedError'
    this.issues = issues
  }
}
