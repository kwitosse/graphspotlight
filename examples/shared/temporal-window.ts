import type { GraphEdge, GraphId, GraphNode } from '@graphspotlight/core'
import type {
  GraphViewFilter,
  GraphViewFilterContext,
  SavedViewFilterCodec,
  SavedViewJson
} from '@graphspotlight/engine'

/**
 * App-owned time filter recipe (EXP-03). Every rule here is the documented
 * contract from product/specs/temporal-filter-timeline.md:
 *
 * - Instants are UTC milliseconds. Input strings are either a date
 *   (`2024-03-15`, UTC midnight) or a date-time with `Z` or a numeric offset.
 *   A date-time without zone is ambiguous and rejected; numbers are rejected
 *   so seconds and milliseconds cannot be confused.
 * - Lifetimes are half-open: `[validFrom, validTo)`. A missing `validTo` or
 *   `validTo: null` means "still in service" (open end). `validFrom: null` is
 *   an explicit open start; a missing `validFrom` is unknown data ("undated").
 * - An edge is valid only while it and both endpoints are valid: its effective
 *   lifetime is the intersection of the three lifetimes.
 * - "At instant t" keeps items with `start <= t < end`. A range `[from, to)`
 *   keeps items whose lifetime overlaps it: `start < to && end > from`.
 * - Undated and invalid items are hidden by default and always counted.
 */

export type TemporalIssue =
  | 'missing-start'
  | 'invalid-time'
  | 'ambiguous-zone'
  | 'empty-interval'
  | 'no-common-lifetime'

export interface Lifetime {
  /** UTC milliseconds, `-Infinity` for an explicit open start. */
  readonly start: number
  /** UTC milliseconds (exclusive), `Infinity` for an open end. */
  readonly end: number
}

export type TemporalEntry =
  | {
      readonly kind: 'dated'
      readonly lifetime: Lifetime
      /** Edge only: its own lifetime was shortened by an endpoint. */
      readonly clipped: boolean
    }
  | { readonly kind: 'undated'; readonly issue: TemporalIssue }

export interface TemporalIssueRecord {
  readonly itemType: 'node' | 'edge'
  readonly id: GraphId
  readonly issue: TemporalIssue | 'endpoint-clipped'
  readonly field?: 'validFrom' | 'validTo'
}

export interface TemporalIndex {
  readonly sourceVersion: number
  readonly nodes: ReadonlyMap<string, TemporalEntry>
  readonly edges: ReadonlyMap<string, TemporalEntry>
  /** Smallest finite start and largest finite boundary of dated items. */
  readonly domain: Lifetime | null
  /** Sorted by item type, then ID, for stable reports. */
  readonly issues: readonly TemporalIssueRecord[]
}

export type TemporalQuery =
  | { readonly mode: 'instant'; readonly at: number }
  | { readonly mode: 'range'; readonly from: number; readonly to: number }

export type UndatedPolicy = 'hide' | 'show'

export interface TemporalFilterState {
  readonly query: TemporalQuery
  readonly undated: UndatedPolicy
}

export interface TemporalCounts {
  readonly total: number
  readonly visible: number
  /** Dated items whose lifetime does not touch the query. */
  readonly outsideTime: number
  /** Missing or invalid time (shown or hidden according to the policy). */
  readonly undated: number
}

export interface TemporalMembership {
  readonly sourceVersion: number
  readonly state: TemporalFilterState
  readonly visibleNodeIds: readonly GraphId[]
  readonly visibleEdgeIds: readonly GraphId[]
  readonly nodes: TemporalCounts
  readonly edges: TemporalCounts & {
    /** Valid themselves, hidden because an endpoint is hidden. */
    readonly endpointHidden: number
  }
}

interface TemporalSource {
  readonly version: number
  readonly nodes: readonly Pick<GraphNode, 'id' | 'attributes'>[]
  readonly edges: readonly Pick<
    GraphEdge,
    'id' | 'source' | 'target' | 'attributes'
  >[]
}

const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/
const dateTime =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/

/** Parse one boundary. Returns UTC milliseconds or the reason it is unusable. */
export function parseInstant(
  value: unknown
): number | 'invalid-time' | 'ambiguous-zone' {
  if (typeof value !== 'string') return 'invalid-time'
  const date = dateOnly.exec(value)
  if (date) return utc(+date[1]!, +date[2]!, +date[3]!, 0, 0, 0, 0, 0)
  const time = dateTime.exec(value)
  if (!time) return 'invalid-time'
  const zone = time[8]
  if (zone === undefined) return 'ambiguous-zone'
  let offset = 0
  if (zone !== 'Z') {
    const hours = +zone.slice(1, 3),
      minutes = +zone.slice(4, 6)
    if (hours > 23 || minutes > 59) return 'invalid-time'
    offset = (zone[0] === '-' ? -1 : 1) * (hours * 60 + minutes)
  }
  return utc(
    +time[1]!,
    +time[2]!,
    +time[3]!,
    +time[4]!,
    +time[5]!,
    +(time[6] ?? 0),
    +(time[7] ?? '0').padEnd(3, '0'),
    offset
  )
}

function utc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  millisecond: number,
  offsetMinutes: number
): number | 'invalid-time' {
  if (hour > 23 || minute > 59 || second > 59) return 'invalid-time'
  const local = new Date(0)
  local.setUTCFullYear(year, month - 1, day)
  local.setUTCHours(hour, minute, second, millisecond)
  // Reject calendar overflow such as 2024-02-30 instead of rolling over.
  if (
    local.getUTCFullYear() !== year ||
    local.getUTCMonth() !== month - 1 ||
    local.getUTCDate() !== day
  )
    return 'invalid-time'
  return local.getTime() - offsetMinutes * 60_000
}

/** Canonical saved form: always UTC with milliseconds (`toISOString`). */
export function formatInstant(value: number): string {
  return new Date(value).toISOString()
}

function own(record: Readonly<Record<string, unknown>>, key: string) {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? { present: true as const, value: record[key] }
    : { present: false as const }
}

type LifetimeRead =
  | { readonly ok: true; readonly lifetime: Lifetime }
  | {
      readonly ok: false
      readonly issue: TemporalIssue
      readonly field?: 'validFrom' | 'validTo'
    }

/** Read `validFrom`/`validTo` from attributes using the contract above. */
export function readLifetime(
  attributes: Readonly<Record<string, unknown>> | undefined
): LifetimeRead {
  const record = attributes ?? {}
  const from = own(record, 'validFrom')
  if (!from.present || from.value === undefined)
    return { ok: false, issue: 'missing-start', field: 'validFrom' }
  const to = own(record, 'validTo')
  const start = from.value === null ? -Infinity : parseInstant(from.value)
  if (typeof start === 'string')
    return { ok: false, issue: start, field: 'validFrom' }
  const end =
    !to.present || to.value === undefined || to.value === null
      ? Infinity
      : parseInstant(to.value)
  if (typeof end === 'string')
    return { ok: false, issue: end, field: 'validTo' }
  if (end <= start) return { ok: false, issue: 'empty-interval' }
  return { ok: true, lifetime: Object.freeze({ start, end }) }
}

const compareIds = (a: GraphId, b: GraphId) => {
  const left = String(a),
    right = String(b)
  return left < right ? -1 : left > right ? 1 : 0
}

/** Deterministic index of one source snapshot. Never mutates the source. */
export function buildTemporalIndex(source: TemporalSource): TemporalIndex {
  const nodes = new Map<string, TemporalEntry>()
  const edges = new Map<string, TemporalEntry>()
  const issues: TemporalIssueRecord[] = []
  let min = Infinity,
    max = -Infinity
  const widen = ({ start, end }: Lifetime) => {
    for (const value of [start, end])
      if (Number.isFinite(value)) {
        min = Math.min(min, value)
        max = Math.max(max, value)
      }
  }
  for (const node of source.nodes) {
    const read = readLifetime(node.attributes)
    if (read.ok) {
      nodes.set(String(node.id), {
        kind: 'dated',
        lifetime: read.lifetime,
        clipped: false
      })
      widen(read.lifetime)
    } else {
      nodes.set(String(node.id), { kind: 'undated', issue: read.issue })
      issues.push({
        itemType: 'node',
        id: node.id,
        issue: read.issue,
        ...(read.field ? { field: read.field } : {})
      })
    }
  }
  for (const edge of source.edges) {
    const read = readLifetime(edge.attributes)
    if (!read.ok) {
      edges.set(String(edge.id), { kind: 'undated', issue: read.issue })
      issues.push({
        itemType: 'edge',
        id: edge.id,
        issue: read.issue,
        ...(read.field ? { field: read.field } : {})
      })
      continue
    }
    let { start, end } = read.lifetime
    for (const endpoint of [edge.source, edge.target]) {
      const entry = nodes.get(String(endpoint))
      // An undated endpoint does not narrow the edge; the endpoint policy
      // decides whether the edge can be shown at all.
      if (entry?.kind !== 'dated') continue
      start = Math.max(start, entry.lifetime.start)
      end = Math.min(end, entry.lifetime.end)
    }
    if (end <= start) {
      edges.set(String(edge.id), {
        kind: 'undated',
        issue: 'no-common-lifetime'
      })
      issues.push({
        itemType: 'edge',
        id: edge.id,
        issue: 'no-common-lifetime'
      })
      continue
    }
    const clipped = start !== read.lifetime.start || end !== read.lifetime.end
    if (clipped)
      issues.push({ itemType: 'edge', id: edge.id, issue: 'endpoint-clipped' })
    edges.set(String(edge.id), {
      kind: 'dated',
      lifetime: Object.freeze({ start, end }),
      clipped
    })
    widen(read.lifetime)
  }
  issues.sort(
    (a, b) =>
      (a.itemType === b.itemType ? 0 : a.itemType === 'node' ? -1 : 1) ||
      compareIds(a.id, b.id) ||
      (a.issue < b.issue ? -1 : a.issue > b.issue ? 1 : 0)
  )
  return Object.freeze({
    sourceVersion: source.version,
    nodes,
    edges,
    domain: min <= max ? Object.freeze({ start: min, end: max }) : null,
    issues: Object.freeze(issues.map((issue) => Object.freeze(issue)))
  })
}

/** Validate a query. Throws on non-finite values or an empty range. */
export function normalizeTemporalState(
  input: TemporalFilterState
): TemporalFilterState {
  const { query, undated } = input
  if (undated !== 'hide' && undated !== 'show')
    throw new TypeError('Undated policy must be "hide" or "show".')
  if (query.mode === 'instant') {
    if (!Number.isFinite(query.at))
      throw new TypeError('Instant must be a finite UTC time.')
    return Object.freeze({
      query: Object.freeze({ mode: 'instant', at: query.at }),
      undated
    })
  }
  if (query.mode !== 'range')
    throw new TypeError('Query mode must be "instant" or "range".')
  if (!Number.isFinite(query.from) || !Number.isFinite(query.to))
    throw new TypeError('Range bounds must be finite UTC times.')
  if (query.to <= query.from)
    throw new RangeError('Range end must be after its start ([from, to)).')
  return Object.freeze({
    query: Object.freeze({ mode: 'range', from: query.from, to: query.to }),
    undated
  })
}

/** Half-open membership of one lifetime. */
export function isActive(lifetime: Lifetime, query: TemporalQuery): boolean {
  return query.mode === 'instant'
    ? lifetime.start <= query.at && query.at < lifetime.end
    : lifetime.start < query.to && lifetime.end > query.from
}

function entryVisible(
  entry: TemporalEntry | undefined,
  state: TemporalFilterState
): boolean {
  if (entry === undefined || entry.kind === 'undated')
    return state.undated === 'show'
  return isActive(entry.lifetime, state.query)
}

/** Pure membership and counts for one source and one time state. */
export function evaluateTemporalMembership(
  source: TemporalSource,
  state: TemporalFilterState,
  index: TemporalIndex = buildTemporalIndex(source)
): TemporalMembership {
  const normalized = normalizeTemporalState(state)
  if (index.sourceVersion !== source.version)
    throw new Error('Temporal index belongs to another source version.')
  const visibleNodes = new Set<string>()
  const visibleNodeIds: GraphId[] = []
  let nodeOutside = 0,
    nodeUndated = 0
  for (const node of source.nodes) {
    const entry = index.nodes.get(String(node.id))
    if (entry?.kind !== 'dated') nodeUndated++
    else if (!isActive(entry.lifetime, normalized.query)) nodeOutside++
    if (entryVisible(entry, normalized)) {
      visibleNodes.add(String(node.id))
      visibleNodeIds.push(node.id)
    }
  }
  const visibleEdgeIds: GraphId[] = []
  let edgeOutside = 0,
    edgeUndated = 0,
    endpointHidden = 0
  for (const edge of source.edges) {
    const entry = index.edges.get(String(edge.id))
    if (entry?.kind !== 'dated') edgeUndated++
    else if (!isActive(entry.lifetime, normalized.query)) edgeOutside++
    if (!entryVisible(entry, normalized)) continue
    if (
      !visibleNodes.has(String(edge.source)) ||
      !visibleNodes.has(String(edge.target))
    ) {
      endpointHidden++
      continue
    }
    visibleEdgeIds.push(edge.id)
  }
  visibleNodeIds.sort(compareIds)
  visibleEdgeIds.sort(compareIds)
  return Object.freeze({
    sourceVersion: source.version,
    state: normalized,
    visibleNodeIds: Object.freeze(visibleNodeIds),
    visibleEdgeIds: Object.freeze(visibleEdgeIds),
    nodes: Object.freeze({
      total: source.nodes.length,
      visible: visibleNodeIds.length,
      outsideTime: nodeOutside,
      undated: nodeUndated
    }),
    edges: Object.freeze({
      total: source.edges.length,
      visible: visibleEdgeIds.length,
      outsideTime: edgeOutside,
      undated: edgeUndated,
      endpointHidden
    })
  })
}

export const temporalNodeFilterId = 'time-nodes'
export const temporalEdgeFilterId = 'time-edges'
export const temporalCodecId = 'example.temporal-window.v1'

const filterStates = new WeakMap<object, TemporalFilterState>()

/**
 * Shares one index per source version between the node and edge predicates,
 * so scrubbing only re-evaluates membership and never re-parses dates.
 */
export function createTemporalIndexCache() {
  let cached: TemporalIndex | null = null
  return {
    get<N, E>(context: GraphViewFilterContext<N, E>): TemporalIndex {
      if (cached?.sourceVersion !== context.sourceVersion)
        cached = buildTemporalIndex({
          version: context.sourceVersion,
          nodes: context.nodes,
          edges: context.edges
        })
      return cached
    },
    forSource(source: TemporalSource): TemporalIndex {
      if (cached?.sourceVersion !== source.version)
        cached = buildTemporalIndex(source)
      return cached
    }
  }
}
export type TemporalIndexCache = ReturnType<typeof createTemporalIndexCache>

/**
 * The node filter runs first and sees every source node, so its index is
 * complete. The edge filter then hides edges whose effective lifetime misses
 * the query; the engine already removed edges with a hidden endpoint.
 */
export function createTemporalFilters<N = unknown, E = unknown>(
  input: TemporalFilterState,
  cache: TemporalIndexCache = createTemporalIndexCache()
): [GraphViewFilter<N, E>, GraphViewFilter<N, E>] {
  const state = normalizeTemporalState(input)
  const nodePredicate = (
    node: GraphNode<N>,
    context: GraphViewFilterContext<N, E>
  ) => entryVisible(cache.get(context).nodes.get(String(node.id)), state)
  const edgePredicate = (
    edge: GraphEdge<E>,
    context: GraphViewFilterContext<N, E>
  ) => entryVisible(cache.get(context).edges.get(String(edge.id)), state)
  filterStates.set(nodePredicate, state)
  filterStates.set(edgePredicate, state)
  return [
    { id: temporalNodeFilterId, kind: 'node-filter', predicate: nodePredicate },
    { id: temporalEdgeFilterId, kind: 'edge-filter', predicate: edgePredicate }
  ]
}

/** The time state a filter from `createTemporalFilters` was built with. */
export function readTemporalFilterState(
  filter: GraphViewFilter<never, never> | GraphViewFilter<unknown, unknown>
): TemporalFilterState | null {
  return filterStates.get(filter.predicate) ?? null
}

export function encodeTemporalState(state: TemporalFilterState): SavedViewJson {
  const { query, undated } = normalizeTemporalState(state)
  return query.mode === 'instant'
    ? { version: 1, mode: 'instant', at: formatInstant(query.at), undated }
    : {
        version: 1,
        mode: 'range',
        from: formatInstant(query.from),
        to: formatInstant(query.to),
        undated
      }
}

/** Strict decode: unknown fields, local times or empty ranges are rejected. */
export function decodeTemporalState(
  config: SavedViewJson
): TemporalFilterState {
  const fail = (): never => {
    throw new TypeError('Invalid saved time filter.')
  }
  if (!config || typeof config !== 'object' || Array.isArray(config))
    return fail()
  const record = config as Readonly<Record<string, SavedViewJson>>
  const instant = (value: SavedViewJson | undefined) => {
    const parsed = parseInstant(value)
    return typeof parsed === 'number' ? parsed : fail()
  }
  const keys = Object.keys(record).sort().join(',')
  if (record.version !== 1) return fail()
  const undated = record.undated
  if (undated !== 'hide' && undated !== 'show') return fail()
  if (record.mode === 'instant' && keys === 'at,mode,undated,version')
    return normalizeTemporalState({
      query: { mode: 'instant', at: instant(record.at) },
      undated
    })
  if (record.mode === 'range' && keys === 'from,mode,to,undated,version')
    return normalizeTemporalState({
      query: {
        mode: 'range',
        from: instant(record.from),
        to: instant(record.to)
      },
      undated
    })
  return fail()
}

/** Saved-view codec for both time filters; they always share one state. */
export function createTemporalFilterCodec<N = unknown, E = unknown>(
  cache: TemporalIndexCache
): {
  readonly codec: SavedViewFilterCodec<N, E>
  readonly filterCodecIds: Readonly<Record<string, string>>
} {
  return {
    codec: {
      id: temporalCodecId,
      encode(filter) {
        const state = readTemporalFilterState(filter)
        if (!state) throw new TypeError('Not a temporal filter.')
        return encodeTemporalState(state)
      },
      decode(config, descriptor) {
        const state = decodeTemporalState(config)
        const [nodes, edges] = createTemporalFilters<N, E>(state, cache)
        if (descriptor.id === temporalNodeFilterId) return nodes
        if (descriptor.id === temporalEdgeFilterId) return edges
        throw new TypeError('Unknown temporal filter id.')
      }
    },
    filterCodecIds: {
      [temporalNodeFilterId]: temporalCodecId,
      [temporalEdgeFilterId]: temporalCodecId
    }
  }
}

/** Point-in-time events (maintenance, faults) on the same UTC time base. */
export interface TemporalEvent {
  readonly id: string
  readonly at: string
  readonly label: string
  readonly itemType: 'node' | 'edge'
  readonly itemId: GraphId
}

/** Events in the query, sorted by time then ID. Instants use `[at, at + 1 ms)`. */
export function eventsInQuery<T extends TemporalEvent>(
  events: readonly T[],
  query: TemporalQuery
): T[] {
  const [from, to] =
    query.mode === 'instant' ? [query.at, query.at + 1] : [query.from, query.to]
  return sortEvents(events).filter((event) => {
    const at = parseInstant(event.at)
    return typeof at === 'number' && from <= at && at < to
  })
}

export function sortEvents<T extends TemporalEvent>(events: readonly T[]): T[] {
  return events
    .map((event) => ({ event, at: parseInstant(event.at) }))
    .filter(
      (entry): entry is { event: T; at: number } => typeof entry.at === 'number'
    )
    .sort((a, b) => a.at - b.at || (a.event.id < b.event.id ? -1 : 1))
    .map((entry) => entry.event)
}
