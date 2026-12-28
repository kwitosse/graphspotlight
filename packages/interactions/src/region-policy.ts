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
type PolicyChoices = Omit<ResolvedRegionSelectionPolicy, 'limits'>

/** The allowed values of each key. The first one is the default. */
const CHOICES: {
  readonly [Key in keyof PolicyChoices]: readonly PolicyChoices[Key][]
} = {
  shape: ['rectangle', 'polygon'],
  activation: ['shift', 'background'],
  operation: ['replace', 'add', 'subtract', 'toggle'],
  nodeMatch: ['center', 'touching', 'contained'],
  nodeBounds: ['body', 'visual'],
  startOnElement: [false, true],
  nodes: [true, false],
  edges: ['none', 'both-endpoints']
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
      (key) => key !== 'limits' && !Object.hasOwn(CHOICES, key)
    ) ||
    Object.values(Object.getOwnPropertyDescriptors(input)).some(
      (field) => !('value' in field) || !field.enumerable
    )
  )
    throw new TypeError('Invalid region policy.')
  const choices = Object.fromEntries(
    Object.entries(CHOICES).map(([key, allowed]) => {
      const value = input[key as keyof PolicyChoices] ?? allowed[0]
      if (!(allowed as readonly unknown[]).includes(value))
        throw new TypeError('Invalid region policy values.')
      return [key, value]
    })
  ) as unknown as PolicyChoices
  if (!choices.nodes && choices.edges === 'none')
    throw new TypeError('Invalid region policy values.')
  return Object.freeze({
    ...choices,
    limits: resolveGraphRegionLimits(input.limits)
  })
}
export function regionPolicyKey(policy: ResolvedRegionSelectionPolicy): string {
  return JSON.stringify(policy)
}
