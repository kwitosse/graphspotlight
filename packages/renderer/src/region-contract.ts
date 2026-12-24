import type { GraphBounds, GraphId, Point } from '@graphspotlight/core'
import type { ViewportState } from './viewport.js'

export interface GraphRegionLimits {
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxSelectionIds?: number
  readonly maxPoints?: number
  readonly maxChecks?: number
  readonly maxSurfaceDimension?: number
}
export type ResolvedGraphRegionLimits = Required<GraphRegionLimits>

/**
 * Fills in the default region limits and rejects values outside the hard caps.
 *
 * @internal
 */
export function resolveGraphRegionLimits(
  input: GraphRegionLimits = {}
): ResolvedGraphRegionLimits {
  const bounds = {
    maxNodes: [10000, 100000],
    maxEdges: [50000, 500000],
    maxSelectionIds: [10000, 100000],
    maxPoints: [256, 2048],
    maxChecks: [2000000, 20000000],
    maxSurfaceDimension: [32768, 1000000]
  } as const
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input)) ||
    Reflect.ownKeys(input).some(
      (key) => typeof key !== 'string' || !Object.hasOwn(bounds, key)
    ) ||
    Object.values(Object.getOwnPropertyDescriptors(input)).some(
      (field) => !('value' in field) || !field.enumerable
    )
  )
    throw new TypeError('Invalid region limits.')
  const result = {} as Record<keyof typeof bounds, number>
  for (const key of Object.keys(bounds) as (keyof typeof bounds)[]) {
    const value = input[key] ?? bounds[key][0]
    if (
      !Number.isSafeInteger(value) ||
      value < (key === 'maxPoints' ? 3 : 1) ||
      value > bounds[key][1]
    )
      throw new RangeError(`Invalid region ${key}.`)
    result[key] = value
  }
  return Object.freeze(result)
}
export interface GraphRegionSelection {
  readonly selectedNodeIds: readonly GraphId[]
  readonly selectedEdgeIds: readonly GraphId[]
}
export interface GraphRegionNode {
  readonly id: GraphId
  readonly key: string
  readonly point: Readonly<Point>
  /** Axis-aligned rendered node bounds in CSS coordinates, when requested. */
  readonly bounds?: Readonly<
    Pick<GraphBounds, 'minX' | 'minY' | 'maxX' | 'maxY'>
  >
  readonly kind: 'source' | 'synthetic'
}
export interface GraphRegionEdge {
  readonly id: GraphId
  readonly key: string
  readonly sourceKey: string
  readonly targetKey: string
  readonly kind: 'source' | 'synthetic'
}
export interface GraphRegionCaptureOptions {
  readonly limits?: GraphRegionLimits
  readonly includeNodeBounds?: boolean
  readonly nodeBounds?: 'body' | 'visual'
  /** Capture visible-view nodes beyond the current viewport for camera-tracked regions. */
  readonly includeOffscreen?: boolean
}
export interface GraphRegionCaptureData {
  readonly viewport: ViewportState
  readonly selection: GraphRegionSelection
  readonly nodes: readonly GraphRegionNode[]
  readonly edges: readonly GraphRegionEdge[]
  readonly omissions: Readonly<Record<string, number>>
  readonly includesOffscreen?: boolean
}
/** A current controller-owned live scope; invalidated/disposed handles lose host access. */
export interface GraphRegionProposal {
  readonly kind: 'region'
  readonly proposalId: number
  isCurrent(): boolean
}
export interface GraphRegionContext {
  getData(): GraphRegionCaptureData | null
  isCurrent(): boolean
  onInvalidated(listener: (reason: string) => void): () => void
  /** Releases gesture geometry, retaining only the one slim live validity scope. */
  prepareProposal(proposalId: number): GraphRegionProposal | null
  end(reason?: string): void
}
export type GraphRegionCaptureStart =
  | { readonly ok: true; readonly context: GraphRegionContext }
  | { readonly ok: false; readonly reason: string }
