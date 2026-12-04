import type { GraphEdge, GraphNode, GraphSnapshot } from '@graphspotlight/core'

export type EdgeAggregationKeyPart = string | number | boolean | null
export interface EdgeAggregationContext<N = unknown, E = unknown> {
  readonly sourceVersion: number
  readonly nodes: readonly GraphNode<N>[]
  readonly edges: readonly GraphEdge<E>[]
}
export interface GraphViewEdgeAggregation<N = unknown, E = unknown> {
  /** Stable app-owned configuration identity; never inferred from callback text. */
  readonly id: string
  /** Pure synchronous business key for ungrouped edges; at most eight own scalar entries. */
  readonly key: (
    edge: GraphEdge<E>,
    context: EdgeAggregationContext<N, E>
  ) => readonly EdgeAggregationKeyPart[]
  readonly weight?: (
    edge: GraphEdge<E>,
    context: EdgeAggregationContext<N, E>
  ) => number
  /** Format an aggregate's primary label, or suppress it. */
  readonly label?:
    false | ((summary: EdgeAggregationSummary) => string | undefined)
  /** Eligible post-filter edges: default 20,000, hard ceiling 100,000. */
  readonly maxEdges?: number
  /** Distinct candidate buckets: default 20,000, hard ceiling 100,000. */
  readonly maxBuckets?: number
  /** Synthetic outputs only: default 5,000, hard ceiling 20,000. */
  readonly maxOutputEdges?: number
  /** Encoded tuple characters: default 1,024, hard ceiling 8,192. */
  readonly maxKeyCharacters?: number
  /** All retained bucket identity characters, including singleton candidates: default 1 Mi, hard ceiling 8 Mi. */
  readonly maxIdentityCharacters?: number
}
export interface EdgeAggregationSummary {
  readonly id: string
  readonly key: readonly EdgeAggregationKeyPart[]
  readonly count: number
  readonly sum: number
  readonly contributions: readonly {
    readonly edgeKey: string
    readonly weight: number
  }[]
}
export interface SemanticAggregateProvenance {
  readonly kind: 'aggregate'
  readonly visibleKey: string
  readonly sourceNodeKeys: readonly []
  readonly sourceEdgeKeys: readonly string[]
  readonly aggregation: EdgeAggregationSummary
}
export interface EdgeAggregationReport {
  readonly id: string
  readonly inputEdges: number
  readonly aggregateEdges: number
  readonly singletonEdges: number
  readonly buckets: number
  readonly identityCharacters: number
}
export class GraphViewAggregationError extends Error {
  constructor(
    readonly kind:
      'invalid' | 'callback' | 'unsupported' | 'stale' | 'limit' | 'collision',
    message: string,
    readonly edgeKey?: string,
    readonly field?: 'key' | 'weight' | 'label',
    cause?: unknown
  ) {
    super(message, { cause })
    this.name = 'GraphViewAggregationError'
  }
}
const limits = {
  maxEdges: [20000, 100000],
  maxBuckets: [20000, 100000],
  maxOutputEdges: [5000, 20000],
  maxKeyCharacters: [1024, 8192],
  maxIdentityCharacters: [1048576, 8388608]
} as const
export { limits as aggregationLimits }
export type NormalizedAggregation<N, E> = Required<
  Omit<GraphViewEdgeAggregation<N, E>, 'weight' | 'label'>
> &
  Pick<GraphViewEdgeAggregation<N, E>, 'weight' | 'label'>
export const compareEdgeKeys = (a: string, b: string) =>
  a < b ? -1 : a > b ? 1 : 0
export function normalizeEdgeAggregation<N, E>(
  input: GraphViewEdgeAggregation<N, E> | undefined
): NormalizedAggregation<N, E> | undefined {
  if (input === undefined) return undefined
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(input))
  )
    throw new GraphViewAggregationError(
      'invalid',
      'Aggregation must be a plain configuration object.'
    )
  const allowed = new Set([
    'id',
    'key',
    'weight',
    'label',
    ...Object.keys(limits)
  ])
  for (const name of Reflect.ownKeys(input)) {
    if (typeof name !== 'string' || !allowed.has(name))
      throw new GraphViewAggregationError(
        'invalid',
        'Unknown aggregation configuration field.'
      )
    const descriptor = Object.getOwnPropertyDescriptor(input, name)
    if (!descriptor || !Object.hasOwn(descriptor, 'value'))
      throw new GraphViewAggregationError(
        'invalid',
        'Aggregation configuration requires own data properties.'
      )
  }
  // Do not consult inherited options or execute configuration accessors.
  const own = (name: string) =>
    Object.getOwnPropertyDescriptor(input, name)?.value
  const id = own('id'),
    key = own('key'),
    weight = own('weight'),
    label = own('label')
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    id.length > 1024 ||
    typeof key !== 'function' ||
    (weight !== undefined && typeof weight !== 'function') ||
    (label !== undefined && label !== false && typeof label !== 'function')
  )
    throw new GraphViewAggregationError(
      'invalid',
      'Aggregation needs a bounded nonempty id, a key callback and optional weight/label callbacks or label: false.'
    )
  const budgets = {} as Record<keyof typeof limits, number>
  for (const name of Object.keys(limits) as (keyof typeof limits)[]) {
    const value = own(name) === undefined ? limits[name][0] : own(name)
    if (!Number.isSafeInteger(value) || value < 1 || value > limits[name][1])
      throw new GraphViewAggregationError(
        'limit',
        `Aggregation ${name} exceeds its hard limit.`
      )
    budgets[name] = value
  }
  return Object.freeze({ id, key, weight, label, ...budgets })
}
export function sameEdgeAggregation<N, E>(
  a: GraphViewEdgeAggregation<N, E> | undefined,
  b: GraphViewEdgeAggregation<N, E> | undefined
): boolean {
  if (!a || !b) return a === b
  return (
    a.id === b.id &&
    a.key === b.key &&
    a.weight === b.weight &&
    a.label === b.label &&
    (Object.keys(limits) as (keyof typeof limits)[]).every(
      (name) => a[name] === b[name]
    )
  )
}
/** Read own scalar entries only: no caller iterator, accessors or toJSON. */
function keyTuple(
  input: unknown,
  max: number,
  edgeKey: string
): { key: readonly EdgeAggregationKeyPart[]; encoded: string } {
  if (!Array.isArray(input))
    throw new GraphViewAggregationError(
      'invalid',
      'Aggregation key must be a scalar tuple.',
      edgeKey,
      'key'
    )
  const length = Object.getOwnPropertyDescriptor(input, 'length')?.value
  if (!Number.isSafeInteger(length) || length < 0 || length > 8)
    throw new GraphViewAggregationError(
      'limit',
      'Aggregation key tuple exceeds eight parts.',
      edgeKey,
      'key'
    )
  const copy: EdgeAggregationKeyPart[] = [],
    parts: string[] = []
  let characters = 0
  for (let i = 0; i < length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(input, String(i))
    if (!descriptor || !Object.hasOwn(descriptor, 'value'))
      throw new GraphViewAggregationError(
        'invalid',
        'Key tuple needs own data entries, without holes/accessors.',
        edgeKey,
        'key'
      )
    let value = descriptor.value
    if (
      (value !== null &&
        typeof value !== 'string' &&
        typeof value !== 'boolean' &&
        typeof value !== 'number') ||
      (typeof value === 'number' && !Number.isFinite(value))
    )
      throw new GraphViewAggregationError(
        'invalid',
        'Key parts must be finite scalar data.',
        edgeKey,
        'key'
      )
    if (typeof value === 'number' && value === 0) value = 0
    characters += typeof value === 'string' ? value.length : 1
    if (characters > max)
      throw new GraphViewAggregationError(
        'limit',
        'Key character budget exceeded.',
        edgeKey,
        'key'
      )
    const encoded = JSON.stringify(value)
    copy.push(value)
    parts.push(encoded)
  }
  const encoded = '[' + parts.join(',') + ']'
  if (encoded.length > max)
    throw new GraphViewAggregationError(
      'limit',
      'Encoded key budget exceeded.',
      edgeKey,
      'key'
    )
  return { key: Object.freeze(copy), encoded }
}
/** Inputs are already scalar strings and encoded owned tuple, not caller objects. */
function bucketIdentity(
  id: string,
  a: string,
  b: string,
  directed: boolean,
  encodedKey: string
): string {
  if (a.length > 4096 || b.length > 4096)
    throw new GraphViewAggregationError(
      'limit',
      'Aggregation endpoint identity exceeds 4096 characters.'
    )
  const encoded =
    '["graphora","edge-aggregation",' +
    JSON.stringify(id) +
    ',' +
    JSON.stringify(a) +
    ',' +
    JSON.stringify(b) +
    ',' +
    String(directed) +
    ',' +
    encodedKey +
    ']'
  if (encoded.length > 65536)
    throw new GraphViewAggregationError(
      'limit',
      'Aggregation identity exceeds its hard character limit.'
    )
  return encoded
}
export function assertAggregationSourceBudget(source: GraphSnapshot) {
  if (source.nodes.length > 20000 || source.edges.length > 100000)
    throw new GraphViewAggregationError(
      'limit',
      'Aggregation source namespace exceeds hard indexing limits (20k nodes / 100k edges).'
    )
}

function invokeAggregation<T>(
  field: NonNullable<GraphViewAggregationError['field']>,
  edgeKey: string | undefined,
  guard: () => void,
  invoke: () => T
): T {
  guard()
  try {
    const value = invoke()
    guard()
    return value
  } catch (error) {
    guard()
    throw new GraphViewAggregationError(
      'callback',
      `Aggregation ${field} callback failed.`,
      edgeKey,
      field,
      error
    )
  }
}

export function readAggregationWeight<N, E>(
  edge: GraphEdge<E>,
  weight: GraphViewEdgeAggregation<N, E>['weight'],
  context: EdgeAggregationContext<N, E>,
  guard: () => void
): number {
  const value = weight
    ? invokeAggregation('weight', edge.key, guard, () => weight(edge, context))
    : 1
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Math.abs(value) > 1e12
  )
    throw new GraphViewAggregationError(
      'invalid',
      'Aggregation weight must be finite with magnitude at most 1e12.',
      edge.key,
      'weight'
    )
  return value
}

export interface AggregationWeights {
  sum: number
  correction: number
  contributions: EdgeAggregationSummary['contributions'][number][]
}

export function appendAggregationWeight(
  totals: AggregationWeights,
  edgeKey: string,
  weight: number
) {
  const corrected = weight - totals.correction
  const next = totals.sum + corrected
  totals.correction = next - totals.sum - corrected
  totals.sum = next
  if (!Number.isFinite(next) || !Number.isFinite(totals.correction))
    throw new GraphViewAggregationError(
      'invalid',
      'Nonfinite aggregation sum.',
      edgeKey,
      'weight'
    )
  totals.contributions.push(Object.freeze({ edgeKey, weight }))
}

export function createAggregationSummary(
  id: string,
  key: readonly EdgeAggregationKeyPart[],
  totals: AggregationWeights
): EdgeAggregationSummary {
  return Object.freeze({
    id,
    key,
    count: totals.contributions.length,
    sum: totals.sum === 0 ? 0 : totals.sum,
    contributions: Object.freeze(totals.contributions)
  })
}

export function aggregationAttribute(summary: EdgeAggregationSummary) {
  const { id, key, count, sum } = summary
  return Object.freeze({ id, key, count, sum })
}

export function formatAggregationLabel(
  summary: EdgeAggregationSummary,
  formatter: GraphViewEdgeAggregation['label'],
  fallback: string | undefined,
  guard: () => void
): string | undefined {
  if (formatter === false) return undefined
  if (formatter === undefined) return fallback
  const edgeKey = summary.contributions[0]?.edgeKey
  const label = invokeAggregation('label', edgeKey, guard, () =>
    formatter(summary)
  )
  if (label !== undefined && (typeof label !== 'string' || label.length > 4096))
    throw new GraphViewAggregationError(
      'invalid',
      'An aggregation label must be a string of at most 4096 characters or undefined.',
      edgeKey,
      'label'
    )
  return label
}

export function evaluateEdgeAggregation<N, E>(
  source: GraphSnapshot<N, E>,
  nodes: readonly GraphNode<N>[],
  edges: readonly GraphEdge<E>[],
  config: NormalizedAggregation<N, E>,
  guard: () => void
) {
  guard()
  assertAggregationSourceBudget(source)
  if (edges.length > config.maxEdges)
    throw new GraphViewAggregationError(
      'limit',
      'Aggregation input-edge budget exceeded.'
    )
  const context = Object.freeze({
      sourceVersion: source.version,
      nodes,
      edges
    }),
    ordered = [...edges].sort((a, b) => compareEdgeKeys(a.key, b.key))
  type Bucket = AggregationWeights & {
    a: string
    b: string
    directed: boolean
    key: readonly EdgeAggregationKeyPart[]
    edges: GraphEdge<E>[]
  }
  const buckets = new Map<string, Bucket>()
  let retainedIdentityCharacters = 0
  for (const edge of ordered) {
    const { key, encoded } = keyTuple(
      invokeAggregation('key', edge.key, guard, () =>
        config.key(edge, context)
      ),
      config.maxKeyCharacters,
      edge.key
    )
    const weight = readAggregationWeight(edge, config.weight, context, guard)
    let a = edge.sourceKey,
      b = edge.targetKey
    if (!edge.directed && compareEdgeKeys(a, b) > 0) [a, b] = [b, a]
    const identity = bucketIdentity(config.id, a, b, edge.directed, encoded)
    let bucket = buckets.get(identity)
    if (!bucket) {
      if (
        buckets.size >= config.maxBuckets ||
        (retainedIdentityCharacters += identity.length) >
          config.maxIdentityCharacters
      )
        throw new GraphViewAggregationError(
          'limit',
          'Aggregation bucket/retained-identity budget exceeded.'
        )
      bucket = {
        a,
        b,
        directed: edge.directed,
        key,
        edges: [],
        contributions: [],
        sum: 0,
        correction: 0
      }
      buckets.set(identity, bucket)
    }
    appendAggregationWeight(bucket, edge.key, weight)
    bucket.edges.push(edge)
  }
  guard()
  const sourceKeys = new Set([
      ...source.nodes.map((n) => n.key),
      ...source.edges.map((e) => e.key)
    ]),
    nodeByKey = new Map(nodes.map((n) => [n.key, n]))
  let outputs = 0,
    identityCharacters = 0
  for (const [identity, bucket] of buckets)
    if (bucket.edges.length >= 2) {
      if (
        ++outputs > config.maxOutputEdges ||
        (identityCharacters += identity.length) > config.maxIdentityCharacters
      )
        throw new GraphViewAggregationError(
          'limit',
          'Aggregation output/identity budget exceeded.'
        )
      if (sourceKeys.has(identity))
        throw new GraphViewAggregationError(
          'collision',
          'Aggregation identity collides with a source item.'
        )
    }
  const output: GraphEdge<E>[] = [],
    provenance: SemanticAggregateProvenance[] = []
  for (const [identity, bucket] of buckets) {
    if (bucket.edges.length === 1) {
      output.push(bucket.edges[0])
      continue
    }
    const summary = createAggregationSummary(config.id, bucket.key, bucket)
    output.push(
      Object.freeze({
        id: identity,
        key: identity,
        source: nodeByKey.get(bucket.a)!.id,
        target: nodeByKey.get(bucket.b)!.id,
        sourceKey: bucket.a,
        targetKey: bucket.b,
        directed: bucket.directed,
        generatedId: false,
        index: output.length,
        label: formatAggregationLabel(
          summary,
          config.label,
          `${summary.count} relationships; sum ${summary.sum}`,
          guard
        ),
        attributes: Object.freeze({
          'graphora:aggregation': aggregationAttribute(summary)
        })
      })
    )
    provenance.push(
      Object.freeze({
        kind: 'aggregate',
        visibleKey: identity,
        sourceNodeKeys: Object.freeze([]) as readonly [],
        sourceEdgeKeys: Object.freeze(bucket.edges.map((edge) => edge.key)),
        aggregation: summary
      })
    )
  }
  guard()
  return Object.freeze({
    edges: Object.freeze(output.sort((a, b) => compareEdgeKeys(a.key, b.key))),
    provenance: Object.freeze(
      provenance.sort((a, b) => compareEdgeKeys(a.visibleKey, b.visibleKey))
    ),
    report: Object.freeze({
      id: config.id,
      inputEdges: edges.length,
      aggregateEdges: provenance.length,
      singletonEdges: output.length - provenance.length,
      buckets: buckets.size,
      identityCharacters: retainedIdentityCharacters
    }) as EdgeAggregationReport
  })
}
