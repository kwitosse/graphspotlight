import type {
  GraphId,
  NeighborPlacementContext,
  Unsubscribe
} from '@graphspotlight/core'
import type {
  LocalInsertionOptions,
  LocalInsertionReport,
  IncrementalLayoutOptions
} from '@graphspotlight/layouts'
import {
  createIncrementalLayout,
  createLocalInsertionLayout,
  DEFAULT_LOCAL_INSERTION_LIMITS
} from '@graphspotlight/layouts/runtime'
import {
  normalizePadding,
  type CreateLayoutGeometryOptions
} from './layout-geometry.js'

export type LayoutUpdateMode = 'manual' | 'new-nodes' | 'local'
export type LayoutUpdateInsertionOptions = Pick<
  LocalInsertionOptions,
  'candidateStep' | 'maxLocalDisplacement' | 'limits'
>
export interface LayoutUpdateLimits {
  readonly nodes?: number
  readonly edges?: number
  readonly pendingNodes?: number
  readonly movableNodes?: number
  readonly requests?: number
  readonly visits?: number
  readonly iterations?: number
  readonly queueMs?: number
  readonly timeoutMs?: number
}
export interface LayoutUpdatePolicy {
  readonly mode?: LayoutUpdateMode
  readonly fixedNodeIds?: readonly GraphId[]
  readonly controlledNodeIds?: readonly GraphId[]
  readonly releaseNodeIds?: readonly GraphId[]
  readonly maxHops?: number
  readonly regions?: IncrementalLayoutOptions['regions']
  readonly origin?: IncrementalLayoutOptions['origin']
  readonly limits?: LayoutUpdateLimits
  readonly insertion?: LayoutUpdateInsertionOptions
  readonly measureNodes?: Pick<CreateLayoutGeometryOptions, 'padding'>
}
export interface LayoutUpdateOptions extends LayoutUpdatePolicy {
  readonly id?: string
  readonly onObserverError?: (error: unknown) => void
}
export interface LayoutUpdateRequest {
  readonly addedNodeIds: readonly GraphId[]
  readonly anchorNodeId?: GraphId
  readonly kind?: 'new-nodes' | 'local'
  readonly signal?: AbortSignal
  readonly isCurrent?: () => boolean
}
export type LayoutUpdateStatus =
  | 'idle'
  | 'pending'
  | 'running'
  | 'applied'
  | 'no-op'
  | 'limited'
  | 'conflict'
  | 'stale'
  | 'cancelled'
  | 'error'
  | 'disabled'
  | 'disposed'
export interface LayoutUpdateState {
  readonly revision: number
  /** Configuration/constraint stamp; equal policies and enable/disable do not change it. */
  readonly policyRevision: number
  readonly mode: LayoutUpdateMode
  readonly status: LayoutUpdateStatus
  readonly reason: string | null
  readonly message: string | null
  readonly sourceVersion: number | null
  readonly viewVersion: number | null
  readonly addedCount: number
  readonly movedCount: number
  readonly authoritativeCount: number
  readonly hiddenCount: number
  /** Null when current measured geometry was invalidated before inspection. */
  readonly outsideCount: number | null
  readonly addedNodeIds: readonly GraphId[]
  readonly movedNodeIds: readonly GraphId[]
  /** Present only for explicitly enabled measured insertion jobs. */
  readonly insertion?: LocalInsertionReport
}
export interface LayoutUpdateJob {
  readonly finished: Promise<LayoutUpdateState>
  cancel(): void
}
export interface LayoutUpdateController {
  request(input: LayoutUpdateRequest): LayoutUpdateJob
  place(context: NeighborPlacementContext): Promise<void>
  setPolicy(policy: LayoutUpdatePolicy): void
  getState(): LayoutUpdateState
  subscribe(listener: (state: LayoutUpdateState) => void): Unsubscribe
  cancel(): void
  enable(): void
  disable(): void
  dispose(): void
}

const defaults = Object.freeze({
  nodes: 2000,
  edges: 6000,
  pendingNodes: 256,
  movableNodes: 256,
  requests: 32,
  visits: 2048,
  iterations: 48,
  queueMs: 16,
  timeoutMs: 2000
})
type Policy = ReturnType<typeof normalize>
export function ids(
  values: readonly GraphId[] = [],
  maximum = 2000
): readonly GraphId[] {
  if (!Array.isArray(values) || values.length > maximum)
    throw new TypeError('Layout update ID capacity exceeded.')
  const seen = new Set<string>()
  const result: GraphId[] = []
  for (const id of values) {
    if (
      !(typeof id === 'string' && id.length <= 4096) &&
      !(typeof id === 'number' && Number.isFinite(id))
    )
      throw new TypeError('Expected finite numeric or bounded string IDs.')
    if (!seen.has(String(id))) {
      seen.add(String(id))
      result.push(id)
    }
  }
  return Object.freeze(result)
}
export function normalize(input: LayoutUpdatePolicy = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new TypeError('Expected layout update policy.')
  const mode = input.mode ?? 'manual'
  if (!['manual', 'new-nodes', 'local'].includes(mode))
    throw new TypeError('Unknown layout update mode.')
  if (
    input.limits !== undefined &&
    (!input.limits ||
      typeof input.limits !== 'object' ||
      Array.isArray(input.limits))
  )
    throw new TypeError('Expected finite placement limits.')
  const limits = { ...defaults, ...input.limits }
  for (const [key, value] of Object.entries(limits)) {
    if (!(key in defaults))
      throw new TypeError(
        `Unknown layout update limit ${JSON.stringify(key)}. Allowed: ${Object.keys(defaults).join(', ')}.`
      )
    const max =
      key === 'iterations'
        ? 256
        : key === 'queueMs'
          ? 100
          : key === 'timeoutMs'
            ? 30000
            : defaults[key as keyof typeof defaults]
    if (
      !Number.isSafeInteger(value) ||
      value < (key === 'queueMs' ? 0 : 1) ||
      value > max
    )
      throw new TypeError(`Invalid layout update ${key} limit.`)
  }
  const maxHops = input.maxHops ?? 1
  if (!Number.isSafeInteger(maxHops) || maxHops < 0 || maxHops > 4)
    throw new TypeError('maxHops must be between zero and four.')
  if (
    input.regions &&
    (input.regions.length > 256 ||
      input.regions.some((region) => region.nodeKeys.length > 256))
  )
    throw new TypeError('Region capacity exceeded.')
  const regions = input.regions?.map((region) => {
    if (
      region.nodeKeys.some(
        (key) => typeof key !== 'string' || key.length > 4096
      )
    )
      throw new TypeError('Expected bounded region keys.')
    const bounds = region.bounds
    return Object.freeze({
      nodeKeys: Object.freeze([...region.nodeKeys]),
      bounds: Object.freeze({
        minX: bounds.minX,
        minY: bounds.minY,
        maxX: bounds.maxX,
        maxY: bounds.maxY,
        width: bounds.width,
        height: bounds.height
      })
    })
  })
  const origin = input.origin
    ? Object.freeze({ x: input.origin.x, y: input.origin.y })
    : undefined
  // Reuse the existing constraint validator; this owned temporary never runs.
  const validation = createIncrementalLayout({
    regions,
    origin,
    iterations: limits.iterations
  })
  validation.dispose()
  if (
    input.measureNodes !== undefined &&
    (!input.measureNodes ||
      typeof input.measureNodes !== 'object' ||
      Array.isArray(input.measureNodes) ||
      Object.keys(input.measureNodes).some((key) => key !== 'padding'))
  )
    throw new TypeError('Expected measureNodes.padding.')
  const measureNodes = Object.freeze({
    padding: normalizePadding(
      input.measureNodes?.padding === undefined ? 8 : input.measureNodes.padding
    )
  })
  let insertion: LayoutUpdateInsertionOptions | undefined
  if (input.insertion !== undefined) {
    if (
      !input.insertion ||
      typeof input.insertion !== 'object' ||
      Array.isArray(input.insertion) ||
      Object.keys(input.insertion).some(
        (key) =>
          !['candidateStep', 'maxLocalDisplacement', 'limits'].includes(key)
      )
    )
      throw new TypeError('Expected bounded insertion settings.')
    if (
      input.insertion.limits !== undefined &&
      (!input.insertion.limits ||
        typeof input.insertion.limits !== 'object' ||
        Array.isArray(input.insertion.limits))
    )
      throw new TypeError('Expected bounded insertion limits.')
    insertion = Object.freeze({
      candidateStep: input.insertion.candidateStep ?? 32,
      maxLocalDisplacement: input.insertion.maxLocalDisplacement ?? 0,
      limits: Object.freeze({
        ...DEFAULT_LOCAL_INSERTION_LIMITS,
        ...input.insertion.limits
      })
    })
    createLocalInsertionLayout({
      ...insertion,
      addedNodeKeys: [],
      iterations: limits.iterations
    }).dispose()
  }
  return Object.freeze({
    mode,
    limits: Object.freeze(limits),
    maxHops,
    fixed: ids(input.fixedNodeIds),
    controlled: ids(input.controlledNodeIds),
    release: ids(input.releaseNodeIds, 256),
    regions,
    origin,
    insertion,
    measureNodes
  })
}
export function equalPolicy(a: Policy, b: Policy): boolean {
  const keys = (x: readonly GraphId[], y: readonly GraphId[]) =>
    x.length === y.length && x.every((id, i) => String(id) === String(y[i]))
  return (
    a.mode === b.mode &&
    a.maxHops === b.maxHops &&
    (['top', 'right', 'bottom', 'left'] as const).every(
      (side) => a.measureNodes.padding[side] === b.measureNodes.padding[side]
    ) &&
    (a.insertion === undefined) === (b.insertion === undefined) &&
    a.insertion?.candidateStep === b.insertion?.candidateStep &&
    a.insertion?.maxLocalDisplacement === b.insertion?.maxLocalDisplacement &&
    Object.keys(DEFAULT_LOCAL_INSERTION_LIMITS).every(
      (key) =>
        a.insertion?.limits?.[
          key as keyof typeof DEFAULT_LOCAL_INSERTION_LIMITS
        ] ===
        b.insertion?.limits?.[
          key as keyof typeof DEFAULT_LOCAL_INSERTION_LIMITS
        ]
    ) &&
    Object.keys(defaults).every(
      (key) =>
        a.limits[key as keyof typeof defaults] ===
        b.limits[key as keyof typeof defaults]
    ) &&
    keys(a.fixed, b.fixed) &&
    keys(a.controlled, b.controlled) &&
    keys(a.release, b.release) &&
    a.origin?.x === b.origin?.x &&
    a.origin?.y === b.origin?.y &&
    (a.regions?.length ?? 0) === (b.regions?.length ?? 0) &&
    (a.regions ?? []).every((region, index) => {
      const other = b.regions![index]
      return (
        keys(region.nodeKeys, other.nodeKeys) &&
        (['minX', 'minY', 'maxX', 'maxY', 'width', 'height'] as const).every(
          (key) => region.bounds[key] === other.bounds[key]
        )
      )
    })
  )
}
