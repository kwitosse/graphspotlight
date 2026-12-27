import type {
  GraphRegionLimits,
  ResolvedGraphRegionLimits
} from '@graphspotlight/renderer'
import { resolveGraphRegionLimits } from '@graphspotlight/renderer/internal'
import type { LassoMode } from './lasso.js'

export type RegionNodeMatch = 'center' | 'touching' | 'contained'
export type RegionSelectionOperation = 'replace' | 'add' | 'subtract' | 'toggle'
export interface RegionSelectionPolicy {
  readonly shape?: LassoMode
  readonly activation?: 'shift' | 'background'
  readonly operation?: RegionSelectionOperation
  /** Match centers (default), touching rendered node bounds, or enclosed bounds. */
  readonly nodeMatch?: RegionNodeMatch
  /** Use custom visual bounds where the renderer supplies them; defaults to measured body. */
  readonly nodeBounds?: 'body' | 'visual'
  /** Allow activation over a node or edge. Defaults to false. */
  readonly startOnElement?: boolean
  readonly nodes?: boolean
  readonly edges?: 'none' | 'both-endpoints'
  readonly limits?: GraphRegionLimits
}
export interface ResolvedRegionSelectionPolicy {
  readonly shape: LassoMode
  readonly activation: 'shift' | 'background'
  readonly operation: RegionSelectionOperation
  readonly nodeMatch: RegionNodeMatch
  readonly nodeBounds: 'body' | 'visual'
  readonly startOnElement: boolean
  readonly nodes: boolean
  readonly edges: 'none' | 'both-endpoints'
  readonly limits: ResolvedGraphRegionLimits
}
export function resolveRegionSelectionPolicy(
  input: RegionSelectionPolicy = {}
): ResolvedRegionSelectionPolicy {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input)) ||
    Reflect.ownKeys(input).some(
      (key) =>
        typeof key !== 'string' ||
        ![
          'shape',
          'activation',
          'operation',
          'nodes',
          'nodeMatch',
          'nodeBounds',
          'startOnElement',
          'edges',
          'limits'
        ].includes(key)
    ) ||
    Object.values(Object.getOwnPropertyDescriptors(input)).some(
      (field) => !('value' in field) || !field.enumerable
    )
  )
    throw new TypeError('Invalid region policy.')
  const shape = input.shape ?? 'rectangle',
    activation = input.activation ?? 'shift',
    operation = input.operation ?? 'replace',
    nodeMatch = input.nodeMatch ?? 'center',
    nodeBounds = input.nodeBounds ?? 'body',
    startOnElement = input.startOnElement ?? false,
    nodes = input.nodes ?? true,
    edges = input.edges ?? 'none'
  if (
    !['rectangle', 'polygon'].includes(shape) ||
    !['shift', 'background'].includes(activation) ||
    !['replace', 'add', 'subtract', 'toggle'].includes(operation) ||
    typeof nodes !== 'boolean' ||
    !['center', 'touching', 'contained'].includes(nodeMatch) ||
    !['body', 'visual'].includes(nodeBounds) ||
    typeof startOnElement !== 'boolean' ||
    !['none', 'both-endpoints'].includes(edges) ||
    (!nodes && edges === 'none')
  )
    throw new TypeError('Invalid region policy values.')
  return Object.freeze({
    shape,
    activation,
    operation,
    nodeMatch,
    nodeBounds,
    startOnElement,
    nodes,
    edges,
    limits: resolveGraphRegionLimits(input.limits)
  })
}
export function regionPolicyKey(policy: ResolvedRegionSelectionPolicy): string {
  return JSON.stringify(policy)
}
