import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'
import {
  createPerformanceGraph,
  DEFAULT_PERFORMANCE_FIXTURE_SEED,
  type PerformanceFixtureShape
} from '../../medium-graph/src/fixture.js'
import type { GraphViewGroup } from '@graphspotlight/engine'

export interface CombinedQualityOptions {
  readonly nodeCount?: number
  readonly shape?: PerformanceFixtureShape
  readonly seed?: number
  readonly detail?: 'off' | 'auto'
  readonly overview?: boolean
}
export function normalizeCombinedOptions(options: CombinedQualityOptions = {}) {
  const result = {
    nodeCount: options.nodeCount ?? 180,
    shape: options.shape ?? 'clustered',
    seed: options.seed ?? DEFAULT_PERFORMANCE_FIXTURE_SEED,
    detail: options.detail ?? 'auto',
    overview: options.overview ?? false
  }
  if (
    !Number.isSafeInteger(result.nodeCount) ||
    result.nodeCount < 25 ||
    result.nodeCount > 5000
  )
    throw new RangeError(
      'Combined fixtures use 25–5000 nodes; larger stress is out of scope.'
    )
  if (
    !['clustered', 'dense-hubs'].includes(result.shape) ||
    !['off', 'auto'].includes(result.detail)
  )
    throw new RangeError('Unknown combined fixture shape/detail.')
  if (
    !Number.isSafeInteger(result.seed) ||
    result.seed < 0 ||
    typeof result.overview !== 'boolean'
  )
    throw new TypeError('Invalid combined seed/overview.')
  return Object.freeze(result)
}
export function createCombinedQualityFixture(
  options: CombinedQualityOptions = {}
) {
  const config = normalizeCombinedOptions(options)
  const graph = createPerformanceGraph({
    nodeCount: config.nodeCount,
    edgeCount: Math.floor(config.nodeCount * 1.8),
    shape: config.shape,
    seed: config.seed,
    labelEvery: 1
  })
  const columns = Math.ceil(Math.sqrt(config.nodeCount))
  const shapes = ['circle', 'square', 'diamond', 'rounded-rect'] as const
  const nodes = graph.nodes.map((node, index) => ({
    ...node,
    label: `Service ${index}\nTeam ${node.data!.cluster}`,
    position: {
      x: (index % columns) * 72,
      y: Math.floor(index / columns) * 64
    },
    attributes: {
      ...node.attributes,
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        ...(node.attributes![GRAPHORA_STYLE_ATTRIBUTE] as object),
        radius: 14,
        shape: shapes[index % shapes.length]
      }
    }
  }))
  const edges = graph.edges.map((edge, index) => ({
    ...edge,
    directed: true,
    label: `Dependency ${index}\n${edge.data!.kind}`,
    attributes: {
      ...edge.attributes,
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        ...((edge.attributes?.[GRAPHORA_STYLE_ATTRIBUTE] as object) ?? {}),
        ...(index % 5 === 0
          ? { strokeDash: [5, 3], strokeDashOffset: index % 4 }
          : {}),
        ...(index % 7 === 0 ? { endMarker: { shape: 'circle', size: 6 } } : {})
      }
    }
  }))
  const groups: GraphViewGroup[] = [
    { id: 'quality-organization', label: 'Quality organization' },
    ...Array.from({ length: 6 }, (_, cluster) => ({
      id: `quality-team-${cluster}`,
      parentId: 'quality-organization',
      label: `Team ${cluster}`,
      nodeIds: nodes
        .filter((node) => node.data!.cluster === cluster)
        .map((node) => node.id)
    }))
  ]
  return {
    config,
    graph: { nodes, edges },
    groups,
    facts: Object.freeze({
      nodeCount: nodes.length,
      edgeCount: edges.length,
      fixtureSeed: config.seed,
      shape: config.shape,
      density: edges.length / nodes.length,
      maximumDomCards: 20,
      imageCacheEntries: 8,
      maximumImagePixels: 4096,
      maximumTotalImagePixels: 32768,
      routeEdgeLimit: 24,
      routeObstacleLimit: 48,
      addedNodeCount: 25
    })
  }
}
