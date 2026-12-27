import type {
  GraphBounds,
  GraphId,
  GraphEdge,
  GraphNode,
  GraphSnapshot,
  InternalGraphId
} from '@graphspotlight/core'
import type {
  CanvasPickResult,
  EdgePickResult,
  MissPickResult,
  NodePickResult
} from '@graphspotlight/renderer'
import { followMembers, type GroupMemberPlaces } from './group-follow.js'
import {
  evaluateGrouping,
  groupViewNodeId,
  normalizeGrouping,
  type GraphViewGrouping,
  type GraphViewGroupSnapshot
} from './grouped-view.js'
import type { Point, NodePositionUpdate } from '@graphspotlight/core'
import {
  evaluateEdgeAggregation,
  normalizeEdgeAggregation,
  GraphViewAggregationError,
  type GraphViewEdgeAggregation,
  type NormalizedAggregation,
  type EdgeAggregationSummary,
  type SemanticAggregateProvenance,
  type EdgeAggregationReport
} from './edge-aggregation.js'
import {
  evaluateProjection,
  normalizeProjection,
  type GraphViewProjection,
  type GraphViewProjectionReport,
  type ProjectionViewEdgeProvenance
} from './projection.js'

export type ViewNodeProvenance =
  | SourceViewNodeProvenance
  | {
      readonly kind: 'group'
      readonly groupId: string
      readonly visibleKey: string
      readonly sourceNodeKeys: readonly string[]
      readonly sourceEdgeKeys: readonly string[]
    }
export type ViewEdgeProvenance =
  | SourceViewEdgeProvenance
  | ProjectionViewEdgeProvenance
  | {
      readonly kind: 'aggregate'
      readonly relationship?: {
        readonly attribute: string
        readonly value: string | null
        readonly count: number
        readonly sourceEdgeIds: readonly GraphId[]
      }
      readonly aggregation?: EdgeAggregationSummary
      /** The paths through hidden nodes that this edge includes. */
      readonly projections?: readonly ProjectionViewEdgeProvenance[]
      readonly visibleKey: string
      readonly sourceNodeKeys: readonly []
      readonly sourceEdgeKeys: readonly string[]
    }

export interface GraphViewIdentity {
  readonly id: string
  readonly version: number
}

export interface SourceViewNodeProvenance {
  readonly kind: 'source'
  readonly visibleKey: InternalGraphId
  readonly sourceNodeKeys: readonly [InternalGraphId]
  readonly sourceEdgeKeys: readonly []
}

export interface SourceViewEdgeProvenance {
  readonly kind: 'source'
  readonly visibleKey: InternalGraphId
  readonly sourceNodeKeys: readonly []
  readonly sourceEdgeKeys: readonly [InternalGraphId]
}

export interface GraphViewProvenance {
  readonly nodes: readonly ViewNodeProvenance[]
  readonly edges: readonly ViewEdgeProvenance[]
}

export interface GraphViewAdjacencyEntry {
  readonly nodeKey: InternalGraphId
  readonly edgeKeys: readonly InternalGraphId[]
}

export interface GraphViewAdjacency {
  readonly outgoing: readonly GraphViewAdjacencyEntry[]
  readonly incoming: readonly GraphViewAdjacencyEntry[]
  readonly incident: readonly GraphViewAdjacencyEntry[]
}

export interface GraphViewSnapshot<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphSnapshot<NodeData, EdgeData> {
  readonly sourceVersion: number
  readonly view?: GraphViewIdentity
  readonly viewAdjacency: GraphViewAdjacency
  readonly provenance: GraphViewProvenance
  readonly groups?: readonly GraphViewGroupSnapshot[]
  readonly projectionReport?: GraphViewProjectionReport
  readonly edgeAggregationReport?: EdgeAggregationReport
}

export interface GraphViewFilterContext<
  NodeData = unknown,
  EdgeData = unknown
> {
  readonly sourceVersion: number
  readonly nodes: readonly GraphNode<NodeData>[]
  readonly edges: readonly GraphEdge<EdgeData>[]
}

export type GraphViewFilter<NodeData = unknown, EdgeData = unknown> =
  | {
      readonly id: string
      readonly kind: 'node-filter'
      readonly enabled?: boolean
      readonly predicate: (
        node: GraphNode<NodeData>,
        context: GraphViewFilterContext<NodeData, EdgeData>
      ) => boolean
    }
  | {
      readonly id: string
      readonly kind: 'edge-filter'
      readonly enabled?: boolean
      readonly predicate: (
        edge: GraphEdge<EdgeData>,
        context: GraphViewFilterContext<NodeData, EdgeData>
      ) => boolean
    }

/**
 * The controls that hide items for a while. Each has its own filters. A graph
 * can have several legends, so each of them is an object of its own.
 */
export type GraphFilterControl =
  'timeline' | 'hidden' | 'list' | 'neighborhood' | object

/** The timeline comes first, because it reads the whole graph. */
const FIRST: readonly GraphFilterControl[] = ['timeline', 'hidden']

export type GraphViewPickResult<NodeData = unknown, EdgeData = unknown> =
  | (NodePickResult<NodeData> & {
      readonly provenance: ViewNodeProvenance
    })
  | (EdgePickResult<EdgeData> & {
      readonly provenance: ViewEdgeProvenance
    })
  | CanvasPickResult
  | MissPickResult

export type GraphViewState<NodeData = unknown, EdgeData = unknown> =
  | {
      readonly status: 'current'
      readonly snapshot: GraphViewSnapshot<NodeData, EdgeData>
    }
  | {
      readonly status: 'stale'
      readonly lastCommittedSnapshot: GraphViewSnapshot<NodeData, EdgeData>
      readonly attemptedSourceVersion: number
      readonly error: unknown
    }

export type GraphViewRefreshResult<NodeData = unknown, EdgeData = unknown> =
  | {
      readonly ok: true
      readonly snapshot: GraphViewSnapshot<NodeData, EdgeData>
    }
  | {
      readonly ok: false
      readonly lastCommittedSnapshot: GraphViewSnapshot<NodeData, EdgeData>
      readonly attemptedSourceVersion: number
      readonly error: unknown
    }

export type GraphViewRefreshReason = 'source' | 'filters' | 'refresh'

export class GraphViewUnavailableError extends Error {
  constructor() {
    super(
      'The active graph view is stale. Call refreshView() after resolving the filter error.'
    )
    this.name = 'GraphViewUnavailableError'
  }
}

interface EvaluationOptions<NodeData, EdgeData> {
  readonly source: GraphSnapshot<NodeData, EdgeData>
  readonly filters: readonly GraphViewFilter<NodeData, EdgeData>[]
  readonly configurationChanged: boolean
  readonly markStaleOnFailure: boolean
  readonly grouping?: GraphViewGrouping
  readonly projection?: Readonly<Required<GraphViewProjection>>
  readonly edgeAggregation?: NormalizedAggregation<NodeData, EdgeData>
}

export class GraphViewRuntime<NodeData = unknown, EdgeData = unknown> {
  private readonly viewId: string
  private filters: readonly GraphViewFilter<NodeData, EdgeData>[] =
    Object.freeze([])
  /** Filters of the controls. They are not configuration. */
  private readonly controlFilters = new Map<
    GraphFilterControl,
    readonly GraphViewFilter<NodeData, EdgeData>[]
  >()
  private currentSnapshot: GraphViewSnapshot<NodeData, EdgeData> | null
  private state: GraphViewState<NodeData, EdgeData> | null
  private viewVersion = 0
  private evaluationGeneration = 0
  private latestSourceVersion: number
  private evaluating = false
  private destroyed = false
  private grouping?: GraphViewGrouping
  private projection?: Readonly<Required<GraphViewProjection>>
  private edgeAggregation?: NormalizedAggregation<NodeData, EdgeData>
  private groupingRevision = 0
  private syntheticPositions = new Map<string, Point | null>()
  private memberPlaces: GroupMemberPlaces = new Map()

  constructor(
    source: GraphSnapshot<NodeData, EdgeData>,
    options: {
      readonly viewId?: string
      readonly filters?: readonly GraphViewFilter<NodeData, EdgeData>[]
      readonly grouping?: GraphViewGrouping
      readonly projection?: GraphViewProjection
      readonly edgeAggregation?: GraphViewEdgeAggregation<NodeData, EdgeData>
    } = {}
  ) {
    this.viewId = validateViewId(options.viewId ?? 'default')
    this.latestSourceVersion = source.version
    this.currentSnapshot = createViewSnapshot(
      source,
      source.nodes,
      source.edges
    )
    this.state = Object.freeze({
      status: 'current',
      snapshot: this.currentSnapshot
    })

    this.grouping = normalizeGrouping(options.grouping)
    this.projection = normalizeProjection(options.projection)
    this.edgeAggregation = normalizeEdgeAggregation(options.edgeAggregation)
    if (
      options.filters !== undefined ||
      this.grouping !== undefined ||
      this.projection !== undefined ||
      this.edgeAggregation !== undefined
    ) {
      const filters = validateFilters(options.filters ?? [])
      const result = this.evaluate({
        source,
        filters,
        configurationChanged: true,
        markStaleOnFailure: false
      })
      if (!result.ok) {
        throw result.error
      }
      this.filters = filters
    }
  }

  snapshot(): GraphViewSnapshot<NodeData, EdgeData> {
    this.assertActive()
    const state = this.requireState()
    if (state.status === 'stale') {
      throw new GraphViewUnavailableError()
    }
    return state.snapshot
  }

  getState(): GraphViewState<NodeData, EdgeData> {
    this.assertActive()
    return this.requireState()
  }

  setFilters(
    source: GraphSnapshot<NodeData, EdgeData>,
    filters: readonly GraphViewFilter<NodeData, EdgeData>[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.latestSourceVersion = source.version
    if (this.evaluating) {
      return this.rejectReentrant(source.version)
    }
    const candidate = validateFilters(filters)
    const result = this.evaluate({
      source,
      filters: candidate,
      configurationChanged: true,
      markStaleOnFailure: false
    })
    if (result.ok) {
      this.filters = candidate
    }
    return result
  }

  hasFiltersOf(control: GraphFilterControl): boolean {
    return this.controlFilters.has(control)
  }

  /** An empty list removes the filters of the control. */
  setControlFilters(
    source: GraphSnapshot<NodeData, EdgeData>,
    control: GraphFilterControl,
    filters: readonly GraphViewFilter<NodeData, EdgeData>[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.latestSourceVersion = source.version
    if (this.evaluating) return this.rejectReentrant(source.version)
    const previous = this.controlFilters.get(control)
    const apply = (next: typeof previous) => {
      if (next?.length) this.controlFilters.set(control, next)
      else this.controlFilters.delete(control)
    }
    apply(filters)
    const result = this.evaluate({
      source,
      filters: this.filters,
      configurationChanged: true,
      markStaleOnFailure: false
    })
    if (!result.ok) apply(previous)
    return result
  }

  setGrouping(
    source: GraphSnapshot<NodeData, EdgeData>,
    grouping: GraphViewGrouping | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.latestSourceVersion = source.version
    if (this.evaluating) return this.rejectReentrant(source.version)
    const candidate = normalizeGrouping(grouping)
    const result = this.evaluate({
      source,
      filters: this.filters,
      grouping: candidate,
      configurationChanged: true,
      markStaleOnFailure: false
    })
    if (result.ok) {
      this.grouping = candidate
      this.groupingRevision++
    }
    return result
  }

  getConfiguration(): {
    readonly filters: readonly GraphViewFilter<NodeData, EdgeData>[]
    readonly grouping: GraphViewGrouping | undefined
    readonly projection: GraphViewProjection | undefined
    readonly edgeAggregation:
      GraphViewEdgeAggregation<NodeData, EdgeData> | undefined
    readonly groupingRevision: number
    readonly syntheticPositions: readonly NodePositionUpdate[]
  } {
    this.assertActive()
    return Object.freeze({
      filters: Object.freeze([...this.filters]),
      grouping: normalizeGrouping(this.grouping),
      projection: this.projection,
      edgeAggregation: this.edgeAggregation,
      groupingRevision: this.groupingRevision,
      syntheticPositions: Object.freeze(
        [...this.syntheticPositions].map(([id, position]) =>
          Object.freeze({
            id,
            position: position === null ? null : Object.freeze({ ...position })
          })
        )
      )
    })
  }

  setConfiguration(
    source: GraphSnapshot<NodeData, EdgeData>,
    filters: readonly GraphViewFilter<NodeData, EdgeData>[],
    grouping: GraphViewGrouping | undefined,
    projection?: GraphViewProjection | null,
    edgeAggregation?: GraphViewEdgeAggregation<NodeData, EdgeData> | null
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.latestSourceVersion = source.version
    if (this.evaluating) return this.rejectReentrant(source.version)
    const candidateFilters = validateFilters(filters),
      candidateGrouping = normalizeGrouping(grouping),
      candidateProjection =
        projection === undefined
          ? this.projection
          : normalizeProjection(projection ?? undefined),
      candidateAggregation =
        edgeAggregation === undefined
          ? this.edgeAggregation
          : normalizeEdgeAggregation(edgeAggregation ?? undefined)
    const result = this.evaluate({
      source,
      filters: candidateFilters,
      grouping: candidateGrouping,
      projection: candidateProjection,
      edgeAggregation: candidateAggregation,
      configurationChanged: true,
      markStaleOnFailure: false
    })
    if (result.ok) {
      this.filters = candidateFilters
      this.grouping = candidateGrouping
      this.projection = candidateProjection
      this.edgeAggregation = candidateAggregation
      this.groupingRevision++
    }
    return result
  }

  setProjection(
    source: GraphSnapshot<NodeData, EdgeData>,
    projection: GraphViewProjection | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return this.setConfiguration(
      source,
      this.filters,
      this.grouping,
      projection ?? null
    )
  }
  setEdgeAggregation(
    source: GraphSnapshot<NodeData, EdgeData>,
    aggregation: GraphViewEdgeAggregation<NodeData, EdgeData> | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return this.setConfiguration(
      source,
      this.filters,
      this.grouping,
      undefined,
      aggregation ?? null
    )
  }

  setSyntheticPositions(
    source: GraphSnapshot<NodeData, EdgeData>,
    updates: readonly NodePositionUpdate[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.latestSourceVersion = source.version
    if (this.evaluating) return this.rejectReentrant(source.version)
    const configured = new Set(
      this.grouping?.groups.map((group) => groupViewNodeId(group.id)) ?? []
    )
    const seen = new Set<string>()
    for (const update of updates) {
      const key = String(update.id)
      if (
        !configured.has(key) ||
        seen.has(key) ||
        (update.position !== null &&
          (!Number.isFinite(update.position.x) ||
            !Number.isFinite(update.position.y)))
      )
        throw new Error('Invalid configured synthetic node position.')
      seen.add(key)
    }
    const previous = new Map(this.syntheticPositions)
    this.applySyntheticPositions(updates)
    const result = this.evaluate({
      source,
      filters: this.filters,
      grouping: this.grouping,
      configurationChanged: false,
      markStaleOnFailure: false
    })
    if (!result.ok) this.syntheticPositions = previous
    return result
  }

  /** Where a closed group is, or was before it opened. */
  groupPlace(key: string): Point | null | undefined {
    return this.syntheticPositions.get(key)
  }

  applySyntheticPositions(updates: readonly NodePositionUpdate[]): void {
    this.assertActive()
    const places = new Map(this.memberPlaces)
    for (const update of updates) places.delete(String(update.id))
    this.memberPlaces = places
    for (const update of updates)
      this.syntheticPositions.set(
        String(update.id),
        update.position === null ? null : Object.freeze({ ...update.position })
      )
  }

  updateFilter(
    source: GraphSnapshot<NodeData, EdgeData>,
    id: string,
    replacement: GraphViewFilter<NodeData, EdgeData>
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.latestSourceVersion = source.version
    if (this.evaluating) {
      return this.rejectReentrant(source.version)
    }
    const index = this.filters.findIndex((filter) => filter.id === id)
    if (index < 0) {
      throw new Error(`Unknown graph view filter ${JSON.stringify(id)}.`)
    }
    if (replacement.id !== id) {
      throw new Error('A graph view filter update cannot change its id.')
    }
    const candidate = [...this.filters]
    candidate[index] = replacement
    return this.setFilters(source, candidate)
  }

  setFilterEnabled(
    source: GraphSnapshot<NodeData, EdgeData>,
    id: string,
    enabled: boolean
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.latestSourceVersion = source.version
    if (typeof enabled !== 'boolean') {
      throw new Error('Graph view filter enabled state must be a boolean.')
    }
    const filter = this.filters.find((candidate) => candidate.id === id)
    if (filter === undefined) {
      throw new Error(`Unknown graph view filter ${JSON.stringify(id)}.`)
    }
    return this.updateFilter(source, id, { ...filter, enabled })
  }

  refresh(
    source: GraphSnapshot<NodeData, EdgeData>,
    markStaleOnFailure = true
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.latestSourceVersion = source.version
    if (this.evaluating) {
      return this.rejectReentrant(source.version)
    }
    return this.evaluate({
      source,
      filters: this.filters,
      configurationChanged: false,
      markStaleOnFailure
    })
  }

  noteSourceChangeDuringEvaluation(sourceVersion: number): boolean {
    this.latestSourceVersion = sourceVersion
    if (!this.evaluating) {
      return false
    }
    this.evaluationGeneration += 1
    return true
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }
    this.destroyed = true
    this.evaluationGeneration += 1
    this.filters = Object.freeze([])
    this.controlFilters.clear()
    this.grouping = undefined
    this.projection = undefined
    this.edgeAggregation = undefined
    if (!this.evaluating) {
      this.releaseCachedState()
    }
  }

  private evaluate(
    options: EvaluationOptions<NodeData, EdgeData>
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    const generation = (this.evaluationGeneration += 1)
    const sourceVersion = options.source.version
    this.evaluating = true

    try {
      const enabledFilters = [
        ...FIRST.flatMap((control) => this.controlFilters.get(control) ?? []),
        ...[...this.controlFilters].flatMap(([control, filters]) =>
          FIRST.includes(control) || control === 'neighborhood' ? [] : filters
        ),
        ...options.filters.filter((filter) => filter.enabled !== false),
        // Steps count along what the others leave visible.
        ...(this.controlFilters.get('neighborhood') ?? [])
      ]
      let nodes = options.source.nodes
      let edges = options.source.edges

      for (const filter of enabledFilters) {
        const context = Object.freeze({ sourceVersion, nodes, edges })

        if (filter.kind === 'node-filter') {
          nodes = Object.freeze(
            nodes.filter((node) =>
              requireBoolean(filter.predicate(node, context), filter.id)
            )
          )
          const visibleNodeKeys = new Set(nodes.map((node) => node.key))
          edges = Object.freeze(
            edges.filter(
              (edge) =>
                visibleNodeKeys.has(edge.sourceKey) &&
                visibleNodeKeys.has(edge.targetKey)
            )
          )
          continue
        }

        if (filter.kind === 'edge-filter') {
          const edgeFilter = filter as Extract<
            GraphViewFilter<NodeData, EdgeData>,
            { readonly kind: 'edge-filter' }
          >
          edges = Object.freeze(
            edges.filter((edge) =>
              requireBoolean(edgeFilter.predicate(edge, context), edgeFilter.id)
            )
          )
        }
      }

      if (
        generation !== this.evaluationGeneration ||
        sourceVersion !== this.latestSourceVersion
      ) {
        throw new Error(
          'Graph view evaluation was superseded by reentrant view work.'
        )
      }

      const grouping = Object.prototype.hasOwnProperty.call(options, 'grouping')
        ? options.grouping
        : this.grouping
      const projection = Object.prototype.hasOwnProperty.call(
        options,
        'projection'
      )
        ? options.projection
        : this.projection
      const aggregation = Object.hasOwn(options, 'edgeAggregation')
        ? options.edgeAggregation
        : this.edgeAggregation
      if (aggregation !== undefined && projection !== undefined)
        throw new GraphViewAggregationError(
          'unsupported',
          'Edge aggregation cannot combine with projection.'
        )
      const aggregationGuard = () => {
        if (
          this.destroyed ||
          generation !== this.evaluationGeneration ||
          sourceVersion !== this.latestSourceVersion
        )
          throw new GraphViewAggregationError(
            'stale',
            'Aggregation was superseded by source, configuration or destroy work.'
          )
      }
      const aggregated =
        aggregation === undefined || grouping !== undefined
          ? undefined
          : evaluateEdgeAggregation(
              options.source,
              nodes,
              edges,
              aggregation,
              aggregationGuard
            )
      if (aggregated) edges = aggregated.edges
      const projected =
        projection === undefined
          ? undefined
          : evaluateProjection(options.source, nodes, edges, projection)
      if (projected) edges = projected.edges
      const followed =
        grouping === undefined
          ? undefined
          : followMembers(
              options.source,
              grouping,
              this.syntheticPositions,
              this.memberPlaces
            )
      const grouped =
        grouping === undefined
          ? undefined
          : evaluateGrouping(
              options.source,
              nodes,
              edges,
              grouping,
              followed!.positions,
              aggregation === undefined
                ? undefined
                : {
                    config: aggregation,
                    guard: aggregationGuard
                  },
              projected &&
                new Map(
                  projected.provenance.map((path) => [path.visibleKey, path])
                )
            )
      if (grouped !== undefined) {
        nodes = grouped.nodes
        edges = grouped.edges
      }
      const summary =
        grouped?.aggregationReport === undefined
          ? aggregated
          : { report: grouped.aggregationReport }
      const previousSnapshot = this.requireCurrentSnapshot()
      const projectionChanged =
        (projected !== undefined ||
          previousSnapshot.projectionReport !== undefined) &&
        // With groups, a path can be part of a merged edge. The comparison of
        // the whole provenance below notices its changes.
        ((grouped === undefined &&
          JSON.stringify(projected?.provenance ?? []) !==
            JSON.stringify(
              previousSnapshot.provenance.edges.filter(
                (p) => p.kind === 'projection'
              )
            )) ||
          JSON.stringify(projected?.report) !==
            JSON.stringify(previousSnapshot.projectionReport))
      const membershipChanged =
        !hasSameMembership(previousSnapshot, nodes, edges) ||
        (grouped !== undefined &&
          JSON.stringify(grouped.provenance) !==
            JSON.stringify(previousSnapshot.provenance)) ||
        projectionChanged ||
        ((summary !== undefined ||
          previousSnapshot.edgeAggregationReport !== undefined) &&
          ((aggregated !== undefined &&
            JSON.stringify(aggregated.provenance) !==
              JSON.stringify(
                previousSnapshot.provenance.edges.filter(
                  (p) => p.kind === 'aggregate' && p.aggregation !== undefined
                )
              )) ||
            JSON.stringify(summary?.report) !==
              JSON.stringify(previousSnapshot.edgeAggregationReport)))
      const hasView =
        enabledFilters.length > 0 ||
        grouping !== undefined ||
        projection !== undefined ||
        aggregation !== undefined
      let nextViewVersion = this.viewVersion
      if (
        hasView &&
        (nextViewVersion === 0 ||
          options.configurationChanged ||
          membershipChanged)
      ) {
        nextViewVersion += 1
      }
      const identity = hasView
        ? Object.freeze({ id: this.viewId, version: nextViewVersion })
        : undefined
      const snapshot = createViewSnapshot(
        options.source,
        nodes,
        edges,
        identity,
        grouped?.provenance,
        grouped?.groups,
        projected,
        summary,
        previousSnapshot
      )

      this.viewVersion = nextViewVersion
      if (followed !== undefined) {
        this.syntheticPositions = followed.positions
        this.memberPlaces = followed.places
      }
      const configuredGroups = new Set(
        grouping?.groups.map((group) => groupViewNodeId(group.id)) ?? []
      )
      for (const key of this.syntheticPositions.keys()) {
        if (!configuredGroups.has(key)) this.syntheticPositions.delete(key)
      }
      if (grouped !== undefined) {
        // Grouping emits each node and its provenance in the same order.
        // A group without a position takes one as soon as its members have one.
        for (const [index, provenance] of grouped.provenance.nodes.entries()) {
          const { position } = grouped.nodes[index]
          if (
            provenance.kind === 'group' &&
            position !== null &&
            !this.syntheticPositions.has(provenance.visibleKey)
          )
            this.syntheticPositions.set(provenance.visibleKey, position)
        }
      }
      this.currentSnapshot = snapshot
      this.state = Object.freeze({ status: 'current', snapshot })

      return Object.freeze({ ok: true, snapshot })
    } catch (error) {
      const sourceChanged = sourceVersion !== this.latestSourceVersion
      const currentSnapshot = this.requireCurrentSnapshot()
      const failed = Object.freeze({
        ok: false as const,
        lastCommittedSnapshot: currentSnapshot,
        attemptedSourceVersion: this.latestSourceVersion,
        error
      })
      if (options.markStaleOnFailure || sourceChanged) {
        this.state = Object.freeze({
          status: 'stale',
          lastCommittedSnapshot: currentSnapshot,
          attemptedSourceVersion: this.latestSourceVersion,
          error
        })
      }
      return failed
    } finally {
      this.evaluating = false
      if (this.destroyed) {
        this.releaseCachedState()
      }
    }
  }

  private rejectReentrant(
    sourceVersion: number
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.evaluationGeneration += 1
    return Object.freeze({
      ok: false,
      lastCommittedSnapshot: this.requireCurrentSnapshot(),
      attemptedSourceVersion: sourceVersion,
      error: new Error(
        'Graph view evaluation cannot be re-entered from a filter predicate.'
      )
    })
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('Graph view runtime has been destroyed.')
    }
  }

  private requireCurrentSnapshot(): GraphViewSnapshot<NodeData, EdgeData> {
    if (this.currentSnapshot === null) {
      throw new Error('Graph view runtime has no current snapshot.')
    }
    return this.currentSnapshot
  }

  private requireState(): GraphViewState<NodeData, EdgeData> {
    if (this.state === null) {
      throw new Error('Graph view runtime has no current state.')
    }
    return this.state
  }

  private releaseCachedState(): void {
    this.currentSnapshot = null
    this.state = null
    this.syntheticPositions.clear()
    this.memberPlaces = new Map()
  }
}

function validateViewId(id: string): string {
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new Error('Graph view id must be a nonempty string.')
  }
  return id
}

function validateFilters<NodeData, EdgeData>(
  filters: readonly GraphViewFilter<NodeData, EdgeData>[]
): readonly GraphViewFilter<NodeData, EdgeData>[] {
  if (!Array.isArray(filters)) {
    throw new Error('Graph view filters must be an array.')
  }
  const ids = new Set<string>()
  const copy = filters.map((filter) => {
    if (typeof filter !== 'object' || filter === null) {
      throw new Error('Graph view filters must be objects.')
    }
    if (typeof filter.id !== 'string' || filter.id.trim().length === 0) {
      throw new Error('Graph view filter id must be a nonempty string.')
    }
    if (ids.has(filter.id)) {
      throw new Error(
        `Duplicate graph view filter id ${JSON.stringify(filter.id)}.`
      )
    }
    ids.add(filter.id)
    if (filter.kind !== 'node-filter' && filter.kind !== 'edge-filter') {
      throw new Error(
        `Unknown graph view filter kind ${JSON.stringify((filter as { kind?: unknown }).kind)}.`
      )
    }
    if (typeof filter.predicate !== 'function') {
      throw new Error(
        `Graph view filter ${JSON.stringify(filter.id)} must provide a predicate.`
      )
    }
    if (filter.enabled !== undefined && typeof filter.enabled !== 'boolean') {
      throw new Error(
        `Graph view filter ${JSON.stringify(filter.id)} has an invalid enabled state.`
      )
    }
    return Object.freeze({ ...filter })
  })
  return Object.freeze(copy)
}

function requireBoolean(value: unknown, filterId: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(
      `Graph view filter ${JSON.stringify(filterId)} predicate must return a boolean.`
    )
  }
  return value
}

function createViewSnapshot<NodeData, EdgeData>(
  source: GraphSnapshot<NodeData, EdgeData>,
  nodes: readonly GraphNode<NodeData>[],
  edges: readonly GraphEdge<EdgeData>[],
  identity?: GraphViewIdentity,
  groupedProvenance?: GraphViewProvenance,
  groups?: readonly GraphViewGroupSnapshot[],
  projected?: {
    readonly provenance: readonly ProjectionViewEdgeProvenance[]
    readonly report: GraphViewProjectionReport
  },
  aggregated?: {
    readonly provenance?: readonly SemanticAggregateProvenance[]
    readonly report: EdgeAggregationReport
  },
  previous?: GraphViewSnapshot<NodeData, EdgeData>
): GraphViewSnapshot<NodeData, EdgeData> {
  const frozenNodes = nodes === source.nodes ? nodes : Object.freeze([...nodes])
  const frozenEdges = edges === source.edges ? edges : Object.freeze([...edges])
  // Position and data updates keep topology, so the previous adjacency and
  // plain source provenance (both derived from keys alone) stay valid.
  const sameTopology =
    previous !== undefined &&
    sameKeys(previous.nodes, frozenNodes) &&
    sameEdgeTopology(previous.edges, frozenEdges)
  const sourceOnly =
    groupedProvenance === undefined &&
    groups === undefined &&
    projected === undefined &&
    aggregated === undefined
  const reusableProvenance =
    sourceOnly && sameTopology && isSourceOnlyView(previous)
      ? previous.provenance
      : undefined
  const projectedByKey =
    projected === undefined
      ? undefined
      : new Map(projected.provenance.map((p) => [p.visibleKey, p]))
  const aggregatedByKey =
    aggregated?.provenance === undefined
      ? undefined
      : new Map(aggregated.provenance.map((p) => [p.visibleKey, p]))
  // Plain source provenance depends only on the visible key, so entries of a
  // plain previous snapshot are reused for keys that kept their position or
  // moved by a few places after nearby insertions or removals.
  const reusable =
    previous !== undefined && isSourceOnlyView(previous)
      ? builtSourceProvenance(previous.provenance)
      : undefined
  const provenance =
    groupedProvenance ??
    reusableProvenance ??
    createProvenance(
      frozenNodes,
      frozenEdges,
      reusable,
      projectedByKey === undefined && aggregatedByKey === undefined
        ? undefined
        : (key) => aggregatedByKey?.get(key) ?? projectedByKey?.get(key)
    )
  if (reusableProvenance !== undefined) {
    // Unbuilt lists must not keep the records of an older snapshot alive.
    const cell = provenanceCells.get(reusableProvenance)
    if (cell !== undefined) {
      cell.nodes = frozenNodes
      cell.edges = frozenEdges
    }
  }

  // Snapshots with the same topology share one cell, so the adjacency is
  // built at most once per topology and no snapshot retains its predecessor.
  const previousCell =
    sameTopology && previous !== undefined
      ? (adjacencyCells.get(previous) as
          AdjacencyCell<NodeData, EdgeData> | undefined)
      : undefined
  const cell: AdjacencyCell<NodeData, EdgeData> = previousCell ?? {
    nodes: frozenNodes,
    edges: frozenEdges
  }
  if (cell.value === undefined) {
    cell.nodes = frozenNodes
    cell.edges = frozenEdges
  }
  const snapshot: GraphViewSnapshot<NodeData, EdgeData> = Object.freeze({
    version: source.version,
    sourceVersion: source.version,
    ...(identity === undefined ? {} : { view: identity }),
    nodes: frozenNodes,
    edges: frozenEdges,
    bounds:
      frozenNodes === source.nodes
        ? source.bounds
        : calculateBounds(frozenNodes),
    // Nothing in the SDK reads adjacency during a render, so it is built on
    // first access and cached; unchanged topology reuses the previous value.
    get viewAdjacency(): GraphViewAdjacency {
      cell.value ??= createAdjacency(cell.nodes, cell.edges)
      return cell.value
    },
    provenance,
    ...(groups === undefined ? {} : { groups }),
    ...(projected === undefined ? {} : { projectionReport: projected.report }),
    ...(aggregated === undefined
      ? {}
      : { edgeAggregationReport: aggregated.report })
  })
  adjacencyCells.set(snapshot, cell as AdjacencyCell<unknown, unknown>)
  return snapshot
}

/** Whether every visible item is a source item, so provenance adds nothing. */
export function isSourceOnlyView(
  snapshot: Pick<
    GraphViewSnapshot,
    'groups' | 'projectionReport' | 'edgeAggregationReport'
  >
): boolean {
  return (
    snapshot.groups === undefined &&
    snapshot.projectionReport === undefined &&
    snapshot.edgeAggregationReport === undefined
  )
}

interface ProvenanceCell {
  nodes: readonly { readonly key: InternalGraphId }[]
  edges: readonly { readonly key: InternalGraphId }[]
  builtNodes?: GraphViewProvenance['nodes']
  builtEdges?: GraphViewProvenance['edges']
}

const provenanceCells = new WeakMap<GraphViewProvenance, ProvenanceCell>()
const noKeys = Object.freeze([]) as readonly []

function sourceNodeProvenance(key: InternalGraphId): ViewNodeProvenance {
  return Object.freeze({
    kind: 'source',
    visibleKey: key,
    sourceNodeKeys: Object.freeze([key] as const),
    sourceEdgeKeys: noKeys
  })
}

function sourceEdgeProvenance(key: InternalGraphId): ViewEdgeProvenance {
  return Object.freeze({
    kind: 'source',
    visibleKey: key,
    sourceNodeKeys: noKeys,
    sourceEdgeKeys: Object.freeze([key] as const)
  })
}

/** The entry of one visible node, without building the whole list for it. */
export function visibleNodeProvenance(
  snapshot: GraphViewSnapshot,
  key: InternalGraphId
): ViewNodeProvenance | undefined {
  return isSourceOnlyView(snapshot)
    ? sourceNodeProvenance(key)
    : snapshot.provenance.nodes.find((item) => item.visibleKey === key)
}

export function visibleEdgeProvenance(
  snapshot: GraphViewSnapshot,
  key: InternalGraphId
): ViewEdgeProvenance | undefined {
  return isSourceOnlyView(snapshot)
    ? sourceEdgeProvenance(key)
    : snapshot.provenance.edges.find((item) => item.visibleKey === key)
}

// Large graphs without a derived view never need these lists for drawing, so
// each is built on first access.
function createProvenance(
  nodes: ProvenanceCell['nodes'],
  edges: ProvenanceCell['edges'],
  reusable: Partial<GraphViewProvenance> | undefined,
  derivedEdge:
    ((key: InternalGraphId) => ViewEdgeProvenance | undefined) | undefined
): GraphViewProvenance {
  const cell: ProvenanceCell = { nodes, edges }
  let previousNodes = reusable?.nodes
  let previousEdges = reusable?.edges
  const provenance: GraphViewProvenance = Object.freeze({
    get nodes() {
      if (cell.builtNodes === undefined) {
        const reuse = provenanceReuser(previousNodes)
        cell.builtNodes = Object.freeze(
          cell.nodes.map(
            ({ key }, index): ViewNodeProvenance =>
              reuse(key, index) ?? sourceNodeProvenance(key)
          )
        )
        previousNodes = undefined
      }
      return cell.builtNodes
    },
    get edges() {
      if (cell.builtEdges === undefined) {
        const reuse = provenanceReuser(previousEdges)
        cell.builtEdges = Object.freeze(
          cell.edges.map(
            ({ key }, index): ViewEdgeProvenance =>
              derivedEdge?.(key) ??
              reuse(key, index) ??
              sourceEdgeProvenance(key)
          )
        )
        previousEdges = undefined
      }
      return cell.builtEdges
    }
  })
  provenanceCells.set(provenance, cell)
  return provenance
}

function builtSourceProvenance(
  provenance: GraphViewProvenance
): Partial<GraphViewProvenance> | undefined {
  const cell = provenanceCells.get(provenance)
  return cell && { nodes: cell.builtNodes, edges: cell.builtEdges }
}

const PROVENANCE_REUSE_WINDOW = 4

function provenanceReuser<
  Entry extends { readonly kind: string; readonly visibleKey: InternalGraphId }
>(
  previous: readonly Entry[] | undefined
): (key: InternalGraphId, index: number) => Entry | undefined {
  // Keys keep their relative order, so a shift that grows with each insertion
  // or removal before the current index finds the previous entry.
  let shift = 0
  return (key, index) => {
    if (previous === undefined) return undefined
    const expected = index + shift
    for (let offset = 0; offset <= PROVENANCE_REUSE_WINDOW; offset += 1) {
      for (let sign = 1; sign >= -1; sign -= 2) {
        const candidate = expected + sign * offset
        const entry = previous[candidate]
        if (entry?.visibleKey === key && entry.kind === 'source') {
          shift = candidate - index
          return entry
        }
      }
    }
    return undefined
  }
}

interface AdjacencyCell<NodeData, EdgeData> {
  nodes: readonly GraphNode<NodeData>[]
  edges: readonly GraphEdge<EdgeData>[]
  value?: GraphViewAdjacency
}

const adjacencyCells = new WeakMap<object, AdjacencyCell<unknown, unknown>>()

function hasSameMembership<NodeData, EdgeData>(
  previous: GraphViewSnapshot<NodeData, EdgeData>,
  nodes: readonly GraphNode<NodeData>[],
  edges: readonly GraphEdge<EdgeData>[]
): boolean {
  return sameKeys(previous.nodes, nodes) && sameKeys(previous.edges, edges)
}

function sameKeys(
  previous: readonly { readonly key: InternalGraphId }[],
  next: readonly { readonly key: InternalGraphId }[]
): boolean {
  if (previous === next) return true
  if (previous.length !== next.length) return false
  // Most records are shared, and comparing them first skips reading each one.
  for (let index = 0; index < next.length; index += 1)
    if (
      previous[index] !== next[index] &&
      previous[index].key !== next[index].key
    )
      return false
  return true
}

function sameEdgeTopology(
  previous: readonly GraphEdge<unknown>[],
  next: readonly GraphEdge<unknown>[]
): boolean {
  if (previous === next) return true
  if (previous.length !== next.length) return false
  for (let index = 0; index < next.length; index += 1) {
    const before = previous[index]
    const after = next[index]
    if (
      before !== after &&
      (before.key !== after.key ||
        before.sourceKey !== after.sourceKey ||
        before.targetKey !== after.targetKey)
    )
      return false
  }
  return true
}

function calculateBounds(
  nodes: readonly GraphNode<unknown>[]
): GraphBounds | null {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  let hasPosition = false
  for (const node of nodes) {
    if (node.position === null) {
      continue
    }
    hasPosition = true
    minX = Math.min(minX, node.position.x)
    minY = Math.min(minY, node.position.y)
    maxX = Math.max(maxX, node.position.x)
    maxY = Math.max(maxY, node.position.y)
  }
  if (!hasPosition) {
    return null
  }
  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

function createAdjacency<NodeData, EdgeData>(
  nodes: readonly GraphNode<NodeData>[],
  edges: readonly GraphEdge<EdgeData>[]
): GraphViewAdjacency {
  const outgoing = new Map<InternalGraphId, InternalGraphId[]>()
  const incoming = new Map<InternalGraphId, InternalGraphId[]>()
  const incident = new Map<InternalGraphId, InternalGraphId[]>()
  for (const node of nodes) {
    outgoing.set(node.key, [])
    incoming.set(node.key, [])
    incident.set(node.key, [])
  }
  for (const edge of edges) {
    outgoing.get(edge.sourceKey)?.push(edge.key)
    incoming.get(edge.targetKey)?.push(edge.key)
    incident.get(edge.sourceKey)?.push(edge.key)
    if (edge.targetKey !== edge.sourceKey) {
      incident.get(edge.targetKey)?.push(edge.key)
    }
  }
  return Object.freeze({
    outgoing: freezeAdjacencyEntries(outgoing),
    incoming: freezeAdjacencyEntries(incoming),
    incident: freezeAdjacencyEntries(incident)
  })
}

function freezeAdjacencyEntries(
  entries: ReadonlyMap<InternalGraphId, readonly InternalGraphId[]>
): readonly GraphViewAdjacencyEntry[] {
  return Object.freeze(
    [...entries].map(([nodeKey, edgeKeys]) =>
      Object.freeze({ nodeKey, edgeKeys: Object.freeze([...edgeKeys]) })
    )
  )
}
