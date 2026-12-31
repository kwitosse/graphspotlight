import type { GraphId, GraphNode, GraphSnapshot } from '@graphspotlight/core'

export const MERCATOR_LATITUDE_LIMIT =
  (Math.atan(Math.sinh(Math.PI)) * 180) / Math.PI

export interface GeoAnchorBinding<N = unknown> {
  readonly id: string
  /** Explicit named { longitude, latitude } WGS84 degree values, or no anchor. */
  readonly read: (node: GraphNode<N>) => unknown
}
export interface GeoAnchorLimits {
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxDiagnosticItems?: number
  readonly maxIdentityUnits?: number
}
export interface GeoAnchorOptions {
  readonly limits?: GeoAnchorLimits
  /** Optional owner-generation guard; false or a throw aborts the entire result. */
  readonly isCurrent?: () => boolean
}
export type GeoAnchorReason =
  | 'anchor-absent'
  | 'longitude-missing'
  | 'latitude-missing'
  | 'shape'
  | 'coordinate-accessor'
  | 'number'
  | 'wgs84-range'
  | 'mapper-threw'
  | 'mercator-latitude'
  | 'endpoint-anchor'
interface Identity {
  readonly id: GraphId
  readonly key: string
}
export type GeoAnchorOutcome = {
  readonly id: GraphId
  readonly key: string
} & (
  | {
      readonly status: 'valid'
      readonly longitude: number
      readonly latitude: number
    }
  | {
      readonly status: 'unsupported-projection'
      readonly longitude: number
      readonly latitude: number
      readonly reason: 'mercator-latitude'
    }
  | {
      readonly status: 'missing' | 'invalid'
      readonly reason: GeoAnchorReason
    }
)
export interface GeoAnchorDiagnostic {
  readonly id: GraphId
  readonly key: string
  readonly ownerType: 'node' | 'edge'
  readonly status:
    'missing' | 'invalid' | 'unsupported-projection' | 'omitted-edge'
  readonly reason: GeoAnchorReason
}
export interface GeoAnchorSnapshot {
  readonly sourceVersion: number
  readonly bindingId: string
  readonly nodes: readonly GeoAnchorOutcome[]
  readonly eligibleEdgeKeys: readonly string[]
  readonly diagnostics: readonly GeoAnchorDiagnostic[]
  readonly report: Readonly<{
    validNodes: number
    missingNodes: number
    invalidNodes: number
    unsupportedNodes: number
    eligibleEdges: number
    omittedEdges: number
    diagnosticCount: number
    diagnosticsTruncated: boolean
    identityUnits: number
  }>
}
export class GeoAnchorError extends Error {
  constructor(
    readonly kind: 'options' | 'input' | 'limit' | 'stale',
    message: string
  ) {
    super(message)
    this.name = 'GeoAnchorError'
  }
}
const budgets = {
  maxNodes: [20000, 100000],
  maxEdges: [100000, 250000],
  maxDiagnosticItems: [100, 1000],
  maxIdentityUnits: [1048576, 8388608]
} as const
function record(
  input: unknown,
  allowed: readonly string[]
): Record<string, unknown> {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(input))
  )
    throw new GeoAnchorError('options', 'Expected a plain data configuration.')
  const output: Record<string, unknown> = Object.create(null)
  for (const key of Reflect.ownKeys(input)) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key)
    if (typeof key !== 'string' || !allowed.includes(key))
      throw new GeoAnchorError(
        'options',
        `Unknown option ${JSON.stringify(String(key))}. Allowed: ${allowed.join(', ')}.`
      )
    if (!descriptor || !('value' in descriptor))
      throw new GeoAnchorError(
        'options',
        `The option ${JSON.stringify(key)} must be a plain value, without an accessor.`
      )
    output[key] = descriptor.value
  }
  return output
}
type CoordinateOutcome =
  | { status: 'valid'; longitude: number; latitude: number }
  | {
      status: 'unsupported-projection'
      longitude: number
      latitude: number
      reason: 'mercator-latitude'
    }
  | { status: 'missing' | 'invalid'; reason: GeoAnchorReason }
function coordinate(input: unknown): CoordinateOutcome {
  if (input === undefined || input === null)
    return { status: 'missing', reason: 'anchor-absent' }
  if (
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(input))
  )
    return { status: 'invalid', reason: 'shape' }
  const keys = Reflect.ownKeys(input)
  if (keys.some((key) => key !== 'longitude' && key !== 'latitude'))
    return { status: 'invalid', reason: 'shape' }
  const longitude = Object.getOwnPropertyDescriptor(input, 'longitude')
  const latitude = Object.getOwnPropertyDescriptor(input, 'latitude')
  if (
    (longitude && !('value' in longitude)) ||
    (latitude && !('value' in latitude))
  )
    return { status: 'invalid', reason: 'coordinate-accessor' }
  if (!longitude || longitude.value == null)
    return { status: 'missing', reason: 'longitude-missing' }
  if (!latitude || latitude.value == null)
    return { status: 'missing', reason: 'latitude-missing' }
  const lng = longitude.value,
    lat = latitude.value
  if (
    typeof lng !== 'number' ||
    !Number.isFinite(lng) ||
    typeof lat !== 'number' ||
    !Number.isFinite(lat)
  )
    return { status: 'invalid', reason: 'number' }
  if (Math.abs(lng) > 180 || Math.abs(lat) > 90)
    return { status: 'invalid', reason: 'wgs84-range' }
  return Math.abs(lat) > MERCATOR_LATITUDE_LIMIT
    ? {
        status: 'unsupported-projection',
        reason: 'mercator-latitude',
        longitude: lng,
        latitude: lat
      }
    : { status: 'valid', longitude: lng, latitude: lat }
}

/** Resolve scalar geographic eligibility without changing the canonical graph. */
export function resolveGeoAnchors<N, E>(
  source: GraphSnapshot<N, E>,
  binding: GeoAnchorBinding<N>,
  options: GeoAnchorOptions = {}
): GeoAnchorSnapshot {
  const config = record(binding, ['id', 'read'])
  if (
    typeof config.id !== 'string' ||
    !config.id.trim() ||
    config.id.length > 1024 ||
    typeof config.read !== 'function'
  )
    throw new GeoAnchorError(
      'options',
      'A bounded nonempty binding id and synchronous reader are required.'
    )
  const settings = record(options, ['limits', 'isCurrent'])
  const requested = record(settings.limits ?? {}, Object.keys(budgets))
  if (
    settings.isCurrent !== undefined &&
    typeof settings.isCurrent !== 'function'
  )
    throw new GeoAnchorError('options', 'isCurrent must be a function.')
  const isCurrent = settings.isCurrent as (() => boolean) | undefined
  const read = config.read as GeoAnchorBinding<N>['read']
  const limits = {} as Record<keyof typeof budgets, number>
  for (const name of Object.keys(budgets) as (keyof typeof budgets)[]) {
    const value =
      requested[name] === undefined ? budgets[name][0] : requested[name]
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > budgets[name][1]
    )
      throw new GeoAnchorError('options', `Invalid ${name} limit.`)
    limits[name] = value
  }
  const guard = () => {
    if (!isCurrent) return
    let current = false
    try {
      current = isCurrent() === true
    } catch {
      /* no partial result */
    }
    if (!current)
      throw new GeoAnchorError(
        'stale',
        'Geographic anchor work was superseded.'
      )
  }
  guard()
  if (
    !source ||
    !Array.isArray(source.nodes) ||
    !Array.isArray(source.edges) ||
    !Number.isSafeInteger(source.version) ||
    source.version < 0
  )
    throw new GeoAnchorError(
      'input',
      'Expected a canonical Core source snapshot.'
    )
  if (
    source.nodes.length > limits.maxNodes ||
    source.edges.length > limits.maxEdges
  )
    throw new GeoAnchorError('limit', 'Geographic source count limit exceeded.')
  let identityUnits = 0
  const identities = (items: readonly Identity[]) => {
    const keys = new Set<string>()
    for (const item of items) {
      if (
        (typeof item.id !== 'string' &&
          (typeof item.id !== 'number' || !Number.isFinite(item.id))) ||
        typeof item.key !== 'string' ||
        String(item.id) !== item.key ||
        keys.has(item.key)
      )
        throw new GeoAnchorError(
          'input',
          'Invalid or duplicate canonical source identity.'
        )
      identityUnits += item.key.length
      if (item.key.length > 4096 || identityUnits > limits.maxIdentityUnits)
        throw new GeoAnchorError(
          'limit',
          'Geographic source identity limit exceeded.'
        )
      keys.add(item.key)
    }
    return keys
  }
  const nodeKeys = identities(source.nodes)
  identities(source.edges)
  for (const edge of source.edges)
    if (!nodeKeys.has(edge.sourceKey) || !nodeKeys.has(edge.targetKey))
      throw new GeoAnchorError('input', 'Source edge has an unknown endpoint.')
  const nodes: GeoAnchorOutcome[] = [],
    diagnostics: GeoAnchorDiagnostic[] = [],
    validKeys = new Set<string>(),
    eligibleEdgeKeys: string[] = []
  const report = {
    validNodes: 0,
    missingNodes: 0,
    invalidNodes: 0,
    unsupportedNodes: 0,
    eligibleEdges: 0,
    omittedEdges: 0,
    diagnosticCount: 0,
    diagnosticsTruncated: false,
    identityUnits
  }
  const diagnostic = (item: GeoAnchorDiagnostic) => {
    report.diagnosticCount++
    if (diagnostics.length < limits.maxDiagnosticItems)
      diagnostics.push(Object.freeze(item))
  }
  for (const node of source.nodes) {
    guard()
    let result: CoordinateOutcome
    try {
      result = coordinate(read(node))
    } catch {
      result = { status: 'invalid', reason: 'mapper-threw' }
    }
    guard()
    const outcome: GeoAnchorOutcome = Object.freeze({
      id: node.id,
      key: node.key,
      ...result
    })
    nodes.push(outcome)
    if (outcome.status === 'valid') {
      validKeys.add(node.key)
      report.validNodes++
    } else {
      if (outcome.status === 'missing') report.missingNodes++
      else if (outcome.status === 'invalid') report.invalidNodes++
      else report.unsupportedNodes++
      diagnostic({
        ownerType: 'node',
        id: node.id,
        key: node.key,
        status: outcome.status,
        reason: outcome.reason
      })
    }
  }
  for (const edge of source.edges) {
    if (validKeys.has(edge.sourceKey) && validKeys.has(edge.targetKey))
      eligibleEdgeKeys.push(edge.key)
    else {
      report.omittedEdges++
      diagnostic({
        ownerType: 'edge',
        id: edge.id,
        key: edge.key,
        status: 'omitted-edge',
        reason: 'endpoint-anchor'
      })
    }
  }
  guard()
  report.eligibleEdges = eligibleEdgeKeys.length
  report.diagnosticsTruncated = report.diagnosticCount > diagnostics.length
  return Object.freeze({
    sourceVersion: source.version,
    bindingId: config.id,
    nodes: Object.freeze(nodes),
    eligibleEdgeKeys: Object.freeze(eligibleEdgeKeys),
    diagnostics: Object.freeze(diagnostics),
    report: Object.freeze(report)
  })
}
