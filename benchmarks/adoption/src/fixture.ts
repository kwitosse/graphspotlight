import type { RawGraph } from '@graphspotlight/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

import {
  createPerformanceGraph,
  DEFAULT_PERFORMANCE_FIXTURE_SEED,
  type PerformanceEdgeData,
  type PerformanceFixtureShape,
  type PerformanceNodeData
} from '../../../examples/performance/medium-graph/src/fixture'

export type AdoptionGraph = RawGraph<PerformanceNodeData, PerformanceEdgeData>

export interface AdoptionFixtureOptions {
  readonly nodeCount: number
  readonly density: number
  readonly shape: PerformanceFixtureShape
  readonly seed?: number
  /** Precompute identical deterministic positions for every library. */
  readonly positions: boolean
}

export interface AdoptionFixture {
  readonly graph: AdoptionGraph
  readonly text: string
  readonly metadata: AdoptionFixtureMetadata
}

export interface AdoptionFixtureMetadata {
  readonly generator: 'examples/performance/medium-graph/src/fixture.ts'
  readonly nodeCount: number
  readonly edgeCount: number
  readonly density: number
  readonly shape: PerformanceFixtureShape
  readonly seed: number
  readonly positions: 'seeded-cluster-disc' | 'none'
  readonly labels: 'none'
  readonly hubCount: number
  readonly maximumDegree: number
  readonly bytes: number
}

const POSITION_SALT = 0x9e3779b9

/**
 * Builds the shared benchmark fixture: the unchanged primitive performance
 * generator, labels removed (no library draws labels in this harness) and,
 * optionally, deterministic positions so layout algorithms stay out of the
 * cross-library comparison.
 */
export function createAdoptionFixture(
  options: AdoptionFixtureOptions
): AdoptionFixture {
  const seed = options.seed ?? DEFAULT_PERFORMANCE_FIXTURE_SEED
  const edgeCount = Math.round(options.nodeCount * options.density)
  const generated = createPerformanceGraph({
    nodeCount: options.nodeCount,
    edgeCount,
    shape: options.shape,
    seed
  })
  const clusterCount = 6
  const random = seededRandom((seed ^ POSITION_SALT) >>> 0)
  const clusterRadius = Math.sqrt(options.nodeCount) * 9
  const spread = Math.sqrt(options.nodeCount / clusterCount) * 8
  const graph: AdoptionGraph = {
    nodes: generated.nodes.map((node) => {
      const { label: _label, ...rest } = node
      void _label
      if (!options.positions) return rest
      const { cluster, isHub } = node.data ?? { cluster: 0, isHub: false }
      const angle = (2 * Math.PI * cluster) / clusterCount
      const center = isHub
        ? { x: 0, y: 0 }
        : {
            x: Math.cos(angle) * clusterRadius,
            y: Math.sin(angle) * clusterRadius
          }
      const radius = Math.sqrt(random()) * (isHub ? 40 : spread)
      const theta = random() * 2 * Math.PI
      return {
        ...rest,
        position: {
          x: round(center.x + Math.cos(theta) * radius),
          y: round(center.y + Math.sin(theta) * radius)
        }
      }
    }),
    edges: generated.edges
  }
  const text = JSON.stringify(graph)
  return {
    graph,
    text,
    metadata: {
      generator: 'examples/performance/medium-graph/src/fixture.ts',
      nodeCount: graph.nodes.length,
      edgeCount: graph.edges?.length ?? 0,
      density: options.density,
      shape: options.shape,
      seed,
      positions: options.positions ? 'seeded-cluster-disc' : 'none',
      labels: 'none',
      hubCount: generated.nodes.filter((node) => node.data?.isHub).length,
      maximumDegree: maximumDegree(graph),
      bytes: new TextEncoder().encode(text).byteLength
    }
  }
}

export interface FixtureStyle {
  readonly fill: string
  readonly radius: number
  readonly opacity: number
}

export interface EdgeStyle {
  readonly stroke: string
  readonly strokeWidth: number
  readonly opacity: number
}

export function nodeStyle(node: AdoptionGraph['nodes'][number]): FixtureStyle {
  const style = node.attributes?.[GRAPHORA_STYLE_ATTRIBUTE] as
    Partial<FixtureStyle> | undefined
  return {
    fill: style?.fill ?? '#2563eb',
    radius: style?.radius ?? 4,
    opacity: style?.opacity ?? 1
  }
}

export function edgeStyle(
  edge: NonNullable<AdoptionGraph['edges']>[number]
): EdgeStyle {
  const style = edge.attributes?.[GRAPHORA_STYLE_ATTRIBUTE] as
    Partial<EdgeStyle> | undefined
  return {
    stroke: style?.stroke ?? '#94a3b8',
    strokeWidth: style?.strokeWidth ?? 0.6,
    opacity: style?.opacity ?? 0.5
  }
}

/** Returns the node with the highest degree; ties keep the earliest node. */
export function mostConnectedNodeId(graph: AdoptionGraph): string {
  const degrees = new Map<string, number>()
  for (const edge of graph.edges ?? []) {
    degrees.set(
      String(edge.source),
      (degrees.get(String(edge.source)) ?? 0) + 1
    )
    degrees.set(
      String(edge.target),
      (degrees.get(String(edge.target)) ?? 0) + 1
    )
  }
  let best = String(graph.nodes[0].id)
  for (const node of graph.nodes) {
    const id = String(node.id)
    if ((degrees.get(id) ?? 0) > (degrees.get(best) ?? 0)) best = id
  }
  return best
}

function maximumDegree(graph: AdoptionGraph): number {
  const target = mostConnectedNodeId(graph)
  let degree = 0
  for (const edge of graph.edges ?? [])
    if (String(edge.source) === target || String(edge.target) === target)
      degree++
  return degree
}

/** SHA-256 of the exact UTF-8 fixture text every library parses. */
export async function sha256Hex(
  text: string | Uint8Array<ArrayBuffer>
): Promise<string> {
  const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x1_0000_0000
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
