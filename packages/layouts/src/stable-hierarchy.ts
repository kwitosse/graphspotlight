import type { GraphId } from '@graphspotlight/core'
import {
  ConstrainedDagLayout,
  type ConstrainedDagDiagnostics,
  type ConstrainedDagLayoutOptions
} from './constrained-dag.js'
import type {
  GraphLayout,
  LayoutInput,
  LayoutResult,
  LayoutRunContext,
  LayoutViewIdentity
} from './types.js'

export interface HierarchyBaseline {
  /** Array order is the prior within-rank cross-axis order, never an XY pin. */
  readonly nodes: readonly {
    readonly id: GraphId
    readonly key: string
    readonly layer: number
  }[]
  readonly view?: LayoutViewIdentity
}
export interface HierarchyStabilityOptions {
  readonly baseline: HierarchyBaseline
  readonly rankPolicy?: 'prefer' | 'exact'
}
export interface StableHierarchyLayoutOptions extends Omit<
  ConstrainedDagLayoutOptions,
  'stability'
> {
  readonly baseline?: HierarchyBaseline
  readonly rankPolicy?: 'prefer' | 'exact'
}

/** Capture from the same successful job's public snapshot and rank diagnostics. */
export function captureHierarchyBaseline<N, E>(
  snapshot: LayoutInput<N, E>,
  diagnostics: ConstrainedDagDiagnostics
): HierarchyBaseline {
  if (snapshot.nodes.length > 20000 || diagnostics.ranks.length > 10000)
    throw new RangeError('Hierarchy capture capacity exceeded.')
  let count = 0
  for (const rank of diagnostics.ranks) {
    count += rank.nodeKeys.length
    if (count > 20000)
      throw new RangeError('Hierarchy capture capacity exceeded.')
    if (
      !Number.isSafeInteger(rank.layer) ||
      rank.layer < 0 ||
      rank.layer >= 10000
    )
      throw new RangeError('Invalid hierarchy diagnostic layer.')
  }
  const nodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  const seen = new Set<string>()
  const entries = diagnostics.ranks.flatMap((rank) =>
    rank.nodeKeys.map((key) => {
      const node = nodes.get(key)
      if (!node || seen.has(key))
        throw new TypeError('Hierarchy diagnostics do not match the snapshot.')
      seen.add(key)
      return Object.freeze({ id: node.id, key, layer: rank.layer })
    })
  )
  if (seen.size !== nodes.size)
    throw new TypeError('Hierarchy diagnostics omit active nodes.')
  const view = 'view' in snapshot ? snapshot.view : undefined
  return Object.freeze({
    nodes: Object.freeze(entries),
    ...(view ? { view: Object.freeze({ ...view }) } : {})
  })
}

/** Opt-in directed tree/DAG insertion profile over the existing DAG solver. */
export class StableHierarchyLayout<
  N = unknown,
  E = unknown
> implements GraphLayout<N, E> {
  readonly name = 'stable-hierarchy'
  private readonly owned: ConstrainedDagLayout<N, E>
  readonly capabilities
  constructor(options: StableHierarchyLayoutOptions = {}) {
    const { baseline, rankPolicy, ...dag } = options
    if (
      rankPolicy !== undefined &&
      rankPolicy !== 'prefer' &&
      rankPolicy !== 'exact'
    )
      throw new TypeError('Invalid hierarchy rank policy.')
    this.owned = new ConstrainedDagLayout({
      ...dag,
      ...(baseline ? { stability: { baseline, rankPolicy } } : {})
    })
    this.capabilities = this.owned.capabilities
  }
  getDiagnostics(): ConstrainedDagDiagnostics | null {
    return this.owned.getDiagnostics()
  }
  run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext): LayoutResult {
    return this.owned.run(snapshot, context)
  }
}

/**
 * Creates a layered layout that adds nodes without changing the ranks and
 * sibling order of the existing ones.
 */
export function createStableHierarchyLayout<N = unknown, E = unknown>(
  options: StableHierarchyLayoutOptions = {}
): StableHierarchyLayout<N, E> {
  return new StableHierarchyLayout<N, E>(options)
}
