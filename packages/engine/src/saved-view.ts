import {
  serializeRawGraph,
  type GraphId,
  type GraphSnapshot,
  type NodePositionUpdate
} from '@graphspotlight/core'
import type {
  GraphAnnotations,
  GraphAnnotationsDocument
} from '@graphspotlight/renderer'
import {
  parseGraphAnnotations,
  createViewport,
  constrainViewportToBounds
} from '@graphspotlight/renderer/internal'
import type { GraphEngine } from './index.js'
import {
  GraphViewRuntime,
  type GraphViewFilter,
  type GraphViewSnapshot
} from './view.js'
import {
  copyPresentationJson,
  presentationId,
  readPresentation
} from './saved-view-presentation.js'
import {
  groupViewNodeId,
  normalizeGrouping,
  type GraphViewGrouping
} from './grouped-view.js'
import type { GraphHiddenItems } from './hidden-items.js'
import { normalizeProjection, type GraphViewProjection } from './projection.js'
import {
  normalizeEdgeAggregation,
  sameEdgeAggregation,
  type GraphViewEdgeAggregation
} from './edge-aggregation.js'

export type SavedViewJson =
  | null
  | boolean
  | number
  | string
  | readonly SavedViewJson[]
  | { readonly [key: string]: SavedViewJson }
export interface SavedViewFilter {
  readonly id: string
  readonly codecId: string
  readonly enabled: boolean
  readonly config: SavedViewJson
}
export interface SavedViewEdgeAggregation {
  readonly id: string
  readonly codecId: string
  readonly config: SavedViewJson
}
export interface SavedViewEdgeAggregationCodec<N = unknown, E = unknown> {
  readonly id: string
  readonly encode: (
    aggregation: GraphViewEdgeAggregation<N, E>
  ) => SavedViewJson
  readonly decode: (
    config: SavedViewJson,
    descriptor: SavedViewEdgeAggregation
  ) => GraphViewEdgeAggregation<N, E>
}
export interface SavedViewPresentation {
  readonly codecId: string
  readonly config: SavedViewJson
}
export interface SavedViewPresentationTransaction {
  begin(): void
  apply(): SavedViewJson | null
  dispose(): void
}
export interface SavedViewPresentationCodec<N = unknown, E = unknown> {
  readonly id: string
  capture(): SavedViewJson | null
  prepare(
    config: SavedViewJson | null,
    context: {
      readonly state: SavedView
      readonly source: GraphSnapshot<N, E>
      readonly view: GraphViewSnapshot<N, E>
    }
  ): SavedViewPresentationTransaction
}
export interface SavedView {
  readonly version: 1
  readonly camera: {
    readonly center: { readonly x: number; readonly y: number }
    readonly zoom: number
  }
  readonly sourcePositions: readonly NodePositionUpdate[]
  readonly syntheticPositions: readonly NodePositionUpdate[]
  readonly filters: readonly SavedViewFilter[]
  readonly grouping: GraphViewGrouping | null
  readonly projection?: GraphViewProjection | null
  readonly edgeAggregation?: SavedViewEdgeAggregation | null
  readonly presentation?: SavedViewPresentation | null
  /** Notes, shapes and drawings on the graph. */
  readonly annotations?: GraphAnnotationsDocument | null
  /** The pinned nodes. Left out when there are none. */
  readonly pinnedNodeIds?: readonly GraphId[]
  /** What `hideItems` has hidden. Left out when nothing is. */
  readonly hiddenItems?: GraphHiddenItems
  readonly interaction: {
    readonly selectedNodeIds: readonly GraphId[]
    readonly selectedEdgeIds: readonly GraphId[]
    readonly focusedNodeId: GraphId | null
    readonly focusedEdgeId: GraphId | null
  }
  readonly layoutId: string | null
}
export interface SavedViewFilterCodec<N = unknown, E = unknown> {
  readonly id: string
  readonly encode: (filter: GraphViewFilter<N, E>) => SavedViewJson
  readonly decode: (
    config: SavedViewJson,
    descriptor: SavedViewFilter
  ) => GraphViewFilter<N, E>
}
export interface SavedViewOptions<N = unknown, E = unknown> {
  /**
   * The notes, shapes and drawings of the graph. Capturing stores them with the
   * view, and restoring replaces them. A view that was stored without any
   * leaves them as they are.
   */
  readonly annotations?: GraphAnnotations
  readonly presentationCodec?: SavedViewPresentationCodec<N, E>
  readonly codecs?: readonly SavedViewFilterCodec<N, E>[]
  readonly filterCodecIds?: Readonly<Record<string, string>>
  readonly layoutIds?: readonly string[]
  readonly migrate?: (previous: SavedViewJson) => unknown
  readonly edgeAggregationCodecs?: readonly SavedViewEdgeAggregationCodec<
    N,
    E
  >[]
  readonly edgeAggregationCodecId?: string
}
export type SavedViewRestorePhase =
  | 'presentation-prepare'
  | 'presentation-begin'
  | 'positions'
  | 'configuration'
  | 'synthetic-positions'
  | 'interaction'
  | 'camera'
  | 'presentation'
  | 'annotations'
export interface SavedViewRestoreResult {
  readonly presentationReport?: SavedViewJson | null
  readonly state: SavedView
  readonly layoutId: string | null
  readonly missingNodeIds: readonly GraphId[]
  readonly missingEdgeIds: readonly GraphId[]
  readonly zoomClamped: boolean
  readonly centerClamped: boolean
  readonly appliedPhases: readonly SavedViewRestorePhase[]
}
export class SavedViewRestoreError extends Error {
  readonly appliedPhases: readonly SavedViewRestorePhase[]
  constructor(
    readonly phase: SavedViewRestorePhase,
    phases: readonly SavedViewRestorePhase[],
    cause: unknown
  ) {
    super(
      `Saved view restore failed during ${phase}; prior publication may remain.`,
      { cause }
    )
    this.name = 'SavedViewRestoreError'
    this.appliedPhases = Object.freeze([...phases])
  }
}

/** A registry can have lower limits of its own. */
const ANNOTATION_LIMITS = {
  maxAnnotations: 2000,
  maxTextLength: 65536,
  maxTotalTextLength: 1048576,
  maxDocumentLength: 8000000
}

function fail(field: string): never {
  throw new TypeError(`Invalid saved view ${field}.`)
}
const restoreIntents = new WeakMap<object, number>()
function boundMethod<T extends (...args: never[]) => unknown>(
  owner: object,
  key: string
): T {
  let descriptor: PropertyDescriptor | undefined
  let current: object | null = owner
  for (let depth = 0; current !== null && depth < 8; depth++) {
    descriptor = Object.getOwnPropertyDescriptor(current, key)
    if (descriptor !== undefined) break
    current = Object.getPrototypeOf(current) as object | null
  }
  if (
    !descriptor ||
    !('value' in descriptor) ||
    typeof descriptor.value !== 'function'
  )
    fail(`presentation ${key}`)
  return descriptor.value.bind(owner) as T
}
function presentationCodec<N, E>(
  options: SavedViewOptions<N, E>
): SavedViewPresentationCodec<N, E> | undefined {
  const owner = options.presentationCodec
  if (owner === undefined) return undefined
  if (!owner || typeof owner !== 'object') fail('presentation codec')
  const id = Object.getOwnPropertyDescriptor(owner, 'id')
  if (!id || !('value' in id)) fail('presentation codec id')
  return Object.freeze({
    id: presentationId(id.value),
    capture: boundMethod<SavedViewPresentationCodec<N, E>['capture']>(
      owner,
      'capture'
    ),
    prepare: boundMethod<SavedViewPresentationCodec<N, E>['prepare']>(
      owner,
      'prepare'
    )
  })
}
function presentationTransaction(
  owner: SavedViewPresentationTransaction
): SavedViewPresentationTransaction {
  if (!owner || typeof owner !== 'object') fail('presentation transaction')
  const dispose = boundMethod<SavedViewPresentationTransaction['dispose']>(
    owner,
    'dispose'
  )
  try {
    return Object.freeze({
      begin: boundMethod<SavedViewPresentationTransaction['begin']>(
        owner,
        'begin'
      ),
      apply: boundMethod<SavedViewPresentationTransaction['apply']>(
        owner,
        'apply'
      ),
      dispose
    })
  } catch (error) {
    try {
      dispose()
    } catch (cleanup) {
      throw new AggregateError(
        [error, cleanup],
        'Invalid presentation transaction and cleanup failed.'
      )
    }
    throw error
  }
}
function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(field)
  return value as Record<string, unknown>
}
function array(value: unknown, field: string): readonly unknown[] {
  if (!Array.isArray(value)) fail(field)
  return value
}
function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(field)
  return value
}
function id(value: unknown, field: string): GraphId {
  if (
    typeof value !== 'string' &&
    !(typeof value === 'number' && Number.isFinite(value))
  )
    fail(field)
  return value
}
function ids(value: unknown, field: string): readonly GraphId[] {
  const seen = new Set<string>()
  return array(value, field).map((value) => {
    const next = id(value, field)
    if (seen.has(String(next))) fail(field)
    seen.add(String(next))
    return next
  })
}
/** The app may select an ID twice, or once as a number and once as text. */
function uniqueIds(values: readonly GraphId[]): readonly GraphId[] {
  const seen = new Map<string, GraphId>()
  for (const value of values)
    if (!seen.has(String(value))) seen.set(String(value), value)
  return [...seen.values()]
}
function point(value: unknown, field: string) {
  const next = object(value, field)
  if (
    typeof next.x !== 'number' ||
    typeof next.y !== 'number' ||
    !Number.isFinite(next.x) ||
    !Number.isFinite(next.y)
  )
    fail(field)
  return { x: next.x, y: next.y }
}
function positions(
  value: unknown,
  field: string
): readonly NodePositionUpdate[] {
  const seen = new Set<string>()
  return array(value, field).map((value) => {
    const entry = object(value, field),
      nodeId = id(entry.id, field)
    if (seen.has(String(nodeId))) fail(field)
    seen.add(String(nodeId))
    return {
      id: nodeId,
      position: entry.position === null ? null : point(entry.position, field)
    }
  })
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}
function jsonCopy(value: unknown): SavedViewJson {
  return JSON.parse(
    serializeRawGraph({ nodes: [{ id: 'saved-view', data: value }] })
  ).nodes[0].data as SavedViewJson
}
function groupJson(grouping: GraphViewGrouping | undefined): SavedViewJson {
  if (!grouping) return null
  return {
    ...(grouping.edgeTypeAttribute === undefined
      ? {}
      : { edgeTypeAttribute: grouping.edgeTypeAttribute }),
    groups: grouping.groups.map((group) => ({
      id: group.id,
      ...(group.parentId === undefined ? {} : { parentId: group.parentId }),
      ...(group.label === undefined ? {} : { label: group.label }),
      nodeIds: [...(group.nodeIds ?? [])],
      ...(group.attributes === undefined
        ? {}
        : { attributes: group.attributes as SavedViewJson })
    })),
    collapsedGroupIds: [...(grouping.collapsedGroupIds ?? [])]
  }
}
function parseGrouping(value: unknown): GraphViewGrouping | null {
  if (value === null) return null
  const input = object(value, 'grouping')
  const grouping: GraphViewGrouping = {
    ...(input.edgeTypeAttribute === undefined
      ? {}
      : {
          edgeTypeAttribute: text(input.edgeTypeAttribute, 'edgeTypeAttribute')
        }),
    groups: array(input.groups, 'groups').map((value) => {
      const group = object(value, 'group')
      return {
        id: text(group.id, 'group.id'),
        ...(group.parentId === undefined
          ? {}
          : { parentId: text(group.parentId, 'parentId') }),
        ...(group.label === undefined
          ? {}
          : {
              label:
                typeof group.label === 'string' ? group.label : fail('label')
            }),
        nodeIds: ids(group.nodeIds ?? [], 'group.nodeIds'),
        ...(group.attributes === undefined
          ? {}
          : {
              attributes: object(
                group.attributes,
                'group.attributes'
              ) as GraphViewGrouping['groups'][number]['attributes']
            })
      }
    }),
    collapsedGroupIds: array(input.collapsedGroupIds, 'collapsedGroupIds').map(
      (value) => text(value, 'collapsedGroupIds')
    )
  }
  return normalizeGrouping(grouping)!
}

/** Parse and defensively freeze a versioned JSON-only saved view. */
export function parseSavedView(
  input: unknown,
  options: Pick<SavedViewOptions, 'migrate'> = {}
): SavedView {
  let supplied: unknown = typeof input === 'string' ? JSON.parse(input) : input
  let presentation = readPresentation(supplied)
  let candidate = jsonCopy(supplied)
  if (object(candidate, 'record').version !== 1) {
    if (!options.migrate) fail('version')
    supplied = options.migrate(freeze(candidate))
    presentation = readPresentation(supplied)
    candidate = jsonCopy(supplied)
  }
  const record = object(candidate, 'record')
  if (record.version !== 1) fail('version')
  const camera = object(record.camera, 'camera'),
    interaction = object(record.interaction, 'interaction')
  if (
    typeof camera.zoom !== 'number' ||
    !Number.isFinite(camera.zoom) ||
    camera.zoom <= 0
  )
    fail('camera.zoom')
  const seen = new Set<string>()
  const filters = array(record.filters, 'filters').map((value) => {
    const filter = object(value, 'filter'),
      filterId = text(filter.id, 'filter.id')
    if (
      seen.has(filterId) ||
      typeof filter.enabled !== 'boolean' ||
      !Object.hasOwn(filter, 'config')
    )
      fail('filter')
    seen.add(filterId)
    return {
      id: filterId,
      codecId: text(filter.codecId, 'codecId'),
      enabled: filter.enabled,
      config: filter.config as SavedViewJson
    }
  })
  const grouping = parseGrouping(record.grouping)
  // An absent v1 field deterministically means disabled. Explicit malformed
  // values (including unknown fields or budget violations) never get ignored.
  const projection =
    record.projection === undefined || record.projection === null
      ? null
      : normalizeProjection(record.projection as GraphViewProjection)!
  let edgeAggregation: SavedViewEdgeAggregation | undefined
  if (record.edgeAggregation !== undefined && record.edgeAggregation !== null) {
    const descriptor = object(record.edgeAggregation, 'edgeAggregation')
    if (
      Object.keys(descriptor).some(
        (name) => !['id', 'codecId', 'config'].includes(name)
      ) ||
      !Object.hasOwn(descriptor, 'config')
    )
      fail('edgeAggregation descriptor')
    const id = text(descriptor.id, 'edgeAggregation.id'),
      codecId = text(descriptor.codecId, 'edgeAggregation.codecId')
    if (id.length > 1024 || codecId.length > 1024)
      fail('edgeAggregation identity budget')
    edgeAggregation = {
      id,
      codecId,
      config: descriptor.config as SavedViewJson
    }
  }
  const annotations =
    record.annotations === undefined || record.annotations === null
      ? undefined
      : parseGraphAnnotations(record.annotations, ANNOTATION_LIMITS)
  const syntheticPositions = positions(
    record.syntheticPositions,
    'syntheticPositions'
  )
  const configured = new Set(
    grouping?.groups.map((group) => groupViewNodeId(group.id)) ?? []
  )
  for (const update of syntheticPositions)
    if (!configured.has(String(update.id))) fail('syntheticPositions')
  const layoutId =
    record.layoutId === null ? null : text(record.layoutId, 'layoutId')
  // Files from before pins existed have none.
  const pinnedNodeIds =
    record.pinnedNodeIds === undefined
      ? []
      : ids(record.pinnedNodeIds, 'pinnedNodeIds')
  const hidden =
    record.hiddenItems === undefined
      ? null
      : object(record.hiddenItems, 'hiddenItems')
  const hiddenItems = hidden && {
    nodeIds: ids(hidden.nodeIds, 'hiddenItems.nodeIds'),
    edgeIds: ids(hidden.edgeIds, 'hiddenItems.edgeIds')
  }
  // Rebuild grouping without undefined optional fields so serializing the result
  // remains valid JSON under the core's strict opaque-data serialization rules.
  return freeze({
    version: 1,
    camera: {
      center: point(camera.center, 'camera.center'),
      zoom: camera.zoom
    },
    sourcePositions: positions(record.sourcePositions, 'sourcePositions'),
    syntheticPositions,
    filters,
    grouping: groupJson(
      grouping ?? undefined
    ) as unknown as GraphViewGrouping | null,
    ...(projection === null ? {} : { projection }),
    ...(edgeAggregation === undefined ? {} : { edgeAggregation }),
    ...(presentation === undefined ? {} : { presentation }),
    ...(annotations && { annotations }),
    ...(pinnedNodeIds.length === 0 ? {} : { pinnedNodeIds }),
    ...(hiddenItems &&
      hiddenItems.nodeIds.length + hiddenItems.edgeIds.length > 0 && {
        hiddenItems
      }),
    interaction: {
      selectedNodeIds: ids(interaction.selectedNodeIds, 'selectedNodeIds'),
      selectedEdgeIds: ids(interaction.selectedEdgeIds, 'selectedEdgeIds'),
      focusedNodeId:
        interaction.focusedNodeId === null
          ? null
          : id(interaction.focusedNodeId, 'focusedNodeId'),
      focusedEdgeId:
        interaction.focusedEdgeId === null
          ? null
          : id(interaction.focusedEdgeId, 'focusedEdgeId')
    },
    layoutId
  })
}

function registry<N, E>(options: SavedViewOptions<N, E>) {
  const codecs = new Map<string, SavedViewFilterCodec<N, E>>()
  for (const codec of options.codecs ?? []) {
    if (
      codecs.has(text(codec.id, 'codec.id')) ||
      typeof codec.encode !== 'function' ||
      typeof codec.decode !== 'function'
    )
      fail('codec')
    codecs.set(codec.id, codec)
  }
  return codecs
}
function aggregationRegistry<N, E>(options: SavedViewOptions<N, E>) {
  const values = options.edgeAggregationCodecs ?? []
  if (!Array.isArray(values) || values.length > 1000)
    fail('aggregation codec budget')
  const codecs = new Map<string, SavedViewEdgeAggregationCodec<N, E>>()
  for (let i = 0; i < values.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(values, String(i)),
      codec =
        descriptor && 'value' in descriptor
          ? (descriptor.value as SavedViewEdgeAggregationCodec<N, E>)
          : undefined
    if (
      !codec ||
      codecs.has(text(codec.id, 'aggregation codec id')) ||
      codec.id.length > 1024 ||
      typeof codec.encode !== 'function' ||
      typeof codec.decode !== 'function'
    )
      fail('aggregation codec')
    codecs.set(codec.id, codec)
  }
  return codecs
}
function validateLayout(
  layoutId: string | null,
  options: Pick<SavedViewOptions, 'layoutIds'>
) {
  if (layoutId !== null && !(options.layoutIds ?? []).includes(layoutId))
    fail('unknown layoutId')
}

/** Capture configuration and runtime geometry, never source business data. */
export function captureSavedView<N, E>(
  engine: GraphEngine<N, E>,
  options: SavedViewOptions<N, E> & { readonly layoutId?: string | null } = {}
): SavedView {
  const viewBefore = engine.viewSnapshot()
  const codecs = registry(options),
    config = engine.getViewConfiguration(),
    camera = engine.getViewport(),
    interaction = engine.getInteractionState()
  const source = engine.snapshot(),
    sourceVersion = source.version
  const positionRevision = engine.getPositionRevision()
  const intent = restoreIntents.get(engine)
  const presentation = presentationCodec(options)
  const filters = config.filters.map((filter) => {
    const codecId = options.filterCodecIds?.[filter.id],
      codec = codecId === undefined ? undefined : codecs.get(codecId)
    if (!codec) fail(`unregistered filter ${filter.id}`)
    return {
      id: filter.id,
      codecId: codec.id,
      enabled: filter.enabled ?? true,
      config: codec.encode(filter)
    }
  })
  let edgeAggregation: SavedViewEdgeAggregation | undefined
  if (config.edgeAggregation !== undefined) {
    const codec = aggregationRegistry(options).get(
      options.edgeAggregationCodecId ?? ''
    )
    if (!codec) fail('unregistered aggregation codec')
    edgeAggregation = {
      id: config.edgeAggregation.id,
      codecId: codec.id,
      config: codec.encode(config.edgeAggregation)
    }
  }
  const layoutId = options.layoutId ?? null
  if (presentation !== undefined) validateLayout(layoutId, options)
  // The presentation capture is last: earlier app codecs cannot change its
  // native host after a camera checkpoint was read.
  const presentationConfig = presentation?.capture()
  const capturedPresentation =
    presentation === undefined || presentationConfig === null
      ? undefined
      : {
          codecId: presentation.id,
          config: copyPresentationJson(presentationConfig)
        }
  if (
    engine.snapshot().version !== sourceVersion ||
    engine.viewSnapshot() !== viewBefore ||
    (presentation !== undefined &&
      (engine.getPositionRevision() !== positionRevision ||
        engine.getViewport() !== camera ||
        engine.getInteractionState() !== interaction ||
        restoreIntents.get(engine) !== intent))
  )
    fail('source changed during codec encoding')
  if (presentation === undefined) validateLayout(layoutId, options)
  return parseSavedView({
    version: 1,
    camera: { center: camera.center, zoom: camera.zoom },
    sourcePositions: source.nodes.map((node) => ({
      id: node.id,
      position: node.position
    })),
    syntheticPositions: config.syntheticPositions,
    filters,
    grouping: groupJson(config.grouping),
    ...(config.projection === undefined
      ? {}
      : { projection: config.projection }),
    ...(edgeAggregation === undefined ? {} : { edgeAggregation }),
    pinnedNodeIds: engine.getPinnedNodeIds(),
    hiddenItems: engine.getHiddenItems(),
    ...(capturedPresentation === undefined
      ? {}
      : { presentation: capturedPresentation }),
    ...(options.annotations && {
      annotations: options.annotations.capture()
    }),
    interaction: {
      selectedNodeIds: uniqueIds(interaction.selectedNodeIds),
      selectedEdgeIds: uniqueIds(interaction.selectedEdgeIds),
      focusedNodeId: interaction.focusedNodeId,
      focusedEdgeId: interaction.focusedEdgeId
    },
    layoutId
  })
}

/** Validate the complete candidate before applying runtime-only restore phases. */
export function restoreSavedView<N, E>(
  engine: GraphEngine<N, E>,
  input: unknown,
  options: SavedViewOptions<N, E> = {}
): SavedViewRestoreResult {
  // Pure rejected requests do not take ownership from an in-flight restore.
  let intent = restoreIntents.get(engine)
  const viewBefore = engine.getViewState()
  const state = parseSavedView(input, options),
    codecs = registry(options)
  const presentation = presentationCodec(options)
  if (state.presentation && presentation?.id !== state.presentation.codecId)
    fail('unknown presentation codec')
  validateLayout(state.layoutId, options)
  const before = engine.snapshot(),
    missingNodes = new Map<string, GraphId>(),
    missingEdges = new Map<string, GraphId>()
  const sourceNodes = new Map(before.nodes.map((node) => [node.key, node])),
    sourceEdges = new Map(before.edges.map((edge) => [edge.key, edge]))
  const sourcePositions = state.sourcePositions.flatMap((update) => {
    const node = sourceNodes.get(String(update.id))
    if (!node) {
      missingNodes.set(String(update.id), update.id)
      return []
    }
    return [{ id: node.id, position: update.position }]
  })
  /** The look belongs to the app, so groups keep the one they have now. */
  const looks = new Map(
    engine
      .getViewConfiguration()
      .grouping?.groups.map(({ id, style, summary }) => [
        id,
        { ...(style && { style }), ...(summary && { summary }) }
      ])
  )
  const grouping =
    state.grouping === null
      ? undefined
      : normalizeGrouping({
          ...state.grouping,
          groups: state.grouping.groups.map((group) => ({
            ...group,
            ...looks.get(group.id),
            nodeIds: (group.nodeIds ?? []).flatMap((nodeId) => {
              const node = sourceNodes.get(String(nodeId))
              if (node) return [node.id]
              missingNodes.set(String(nodeId), nodeId)
              return []
            })
          }))
        })
  const proposed = new Map(
    sourcePositions.map((update) => [String(update.id), update.position])
  )
  const previewSource: GraphSnapshot<N, E> = Object.freeze({
    ...before,
    nodes: Object.freeze(
      before.nodes.map((node) =>
        proposed.has(node.key)
          ? Object.freeze({
              ...node,
              position: proposed.get(node.key)!,
              needsLayout: proposed.get(node.key) === null
            })
          : node
      )
    )
  })
  const filters = state.filters.map((descriptor) => {
    const codec = codecs.get(descriptor.codecId)
    if (!codec) fail(`unknown codec ${descriptor.codecId}`)
    const filter = codec.decode(descriptor.config, descriptor)
    if (filter.id !== descriptor.id) fail('decoded filter identity')
    return { ...filter, enabled: descriptor.enabled } as GraphViewFilter<N, E>
  })
  const preflightGuard = () => {
    if (
      engine.snapshot().version !== before.version ||
      engine.getViewState() !== viewBefore ||
      (presentation !== undefined && restoreIntents.get(engine) !== intent)
    )
      fail('source changed during aggregation codec/predicate preflight')
  }
  preflightGuard()
  let aggregation: GraphViewEdgeAggregation<N, E> | undefined
  if (state.edgeAggregation) {
    const codec = aggregationRegistry(options).get(
      state.edgeAggregation.codecId
    )
    if (!codec) fail('unknown aggregation codec')
    const decoded = codec.decode(
      state.edgeAggregation.config,
      state.edgeAggregation
    )
    preflightGuard()
    aggregation = normalizeEdgeAggregation(decoded)
    preflightGuard()
    if (aggregation?.id !== state.edgeAggregation.id)
      fail('decoded aggregation identity')
  }
  const preview = new GraphViewRuntime(previewSource)
  let visibleNodes: Map<string, GraphId>, visibleEdges: Map<string, GraphId>
  let candidateView: GraphViewSnapshot<N, E>
  try {
    const config = preview.setConfiguration(
      previewSource,
      filters,
      grouping,
      state.projection ?? null,
      aggregation ?? null
    )
    if (!config.ok) throw config.error
    // Lines that stand for several edges can be selected too.
    const merging = engine['state'].viewRuntime.getEdgeMerging()
    if (merging) preview.setEdgeMerging(previewSource, merging)
    const positions = preview.setSyntheticPositions(
      previewSource,
      state.syntheticPositions
    )
    if (!positions.ok) throw positions.error
    candidateView = positions.snapshot
    visibleNodes = new Map(
      positions.snapshot.nodes.map((node) => [node.key, node.id])
    )
    visibleEdges = new Map(
      positions.snapshot.edges.map((edge) => [edge.key, edge.id])
    )
  } finally {
    preview.destroy()
  }
  if (
    engine.snapshot().version !== before.version ||
    engine.getViewState() !== viewBefore
  )
    fail('source changed during codec/predicate preflight')
  const keepNode = (nodeId: GraphId): GraphId | null => {
    const present =
      sourceNodes.get(String(nodeId))?.id ?? visibleNodes.get(String(nodeId))
    if (present !== undefined) return present
    missingNodes.set(String(nodeId), nodeId)
    return null
  }
  const keepEdge = (edgeId: GraphId): GraphId | null => {
    const present =
      sourceEdges.get(String(edgeId))?.id ?? visibleEdges.get(String(edgeId))
    if (present !== undefined) return present
    missingEdges.set(String(edgeId), edgeId)
    return null
  }
  const interaction = {
    selectedNodeIds: state.interaction.selectedNodeIds.flatMap((nodeId) => {
      const kept = keepNode(nodeId)
      return kept === null ? [] : [kept]
    }),
    selectedEdgeIds: state.interaction.selectedEdgeIds.flatMap((edgeId) => {
      const kept = keepEdge(edgeId)
      return kept === null ? [] : [kept]
    }),
    focusedNodeId:
      state.interaction.focusedNodeId === null
        ? null
        : keepNode(state.interaction.focusedNodeId),
    focusedEdgeId:
      state.interaction.focusedEdgeId === null
        ? null
        : keepEdge(state.interaction.focusedEdgeId)
  }
  const pinnedNodeIds = (state.pinnedNodeIds ?? []).flatMap(
    (nodeId) => keepNode(nodeId) ?? []
  )
  const hiddenItems: GraphHiddenItems = {
    nodeIds: (state.hiddenItems?.nodeIds ?? []).flatMap(
      (nodeId) => keepNode(nodeId) ?? []
    ),
    edgeIds: (state.hiddenItems?.edgeIds ?? []).flatMap(
      (edgeId) => keepEdge(edgeId) ?? []
    )
  }
  const constraints = engine.getViewportConstraints()
  const requestedViewport = createViewport({
    ...engine.getViewport(),
    ...state.camera
  })
  const viewport = constraints
    ? constrainViewportToBounds(requestedViewport, constraints.panExtent)
    : requestedViewport
  const effective = parseSavedView({
    ...state,
    camera: { center: viewport.center, zoom: viewport.zoom },
    grouping: groupJson(grouping),
    sourcePositions,
    pinnedNodeIds,
    hiddenItems,
    interaction
  })
  const phases: SavedViewRestorePhase[] = []
  let phase: SavedViewRestorePhase = 'positions'
  let prepared: SavedViewPresentationTransaction | undefined
  let presentationReport: SavedViewJson | null = null
  let failure: unknown
  let expectedCamera = engine.getViewport()
  let completed:
    | {
        source: number
        view: ReturnType<typeof engine.getViewState>
        camera: ReturnType<typeof engine.getViewport>
        interaction: ReturnType<typeof engine.getInteractionState>
        position: number
      }
    | undefined
  try {
    if (presentation !== undefined) {
      phase = 'presentation-prepare'
      const positionBefore = engine.getPositionRevision()
      const interactionBefore = engine.getInteractionState()
      prepared = presentationTransaction(
        presentation.prepare(
          state.presentation?.config ?? null,
          Object.freeze({
            state: effective,
            source: previewSource,
            view: candidateView!
          })
        )
      )
      preflightGuard()
      if (
        engine.getViewportConstraints() !== constraints ||
        engine.getViewport() !== expectedCamera ||
        engine.getInteractionState() !== interactionBefore ||
        engine.getPositionRevision() !== positionBefore
      )
        fail('presentation preparation changed canonical ownership')
    }
    if (restoreIntents.get(engine) !== intent)
      fail('restore superseded during preflight')
    intent = (intent ?? 0) + 1
    restoreIntents.set(engine, intent)
    if (prepared !== undefined) {
      const interactionBefore = engine.getInteractionState()
      phase = 'presentation-begin'
      prepared.begin()
      preflightGuard()
      if (
        engine.getViewport() !== expectedCamera ||
        engine.getInteractionState() !== interactionBefore
      )
        fail('presentation begin changed canonical camera/interaction')
      phases.push(phase)
      phase = 'positions'
    }
    const updates = sourcePositions.filter((update) => {
      const old = sourceNodes.get(String(update.id))!.position
      return old?.x !== update.position?.x || old?.y !== update.position?.y
    })
    const expectedPosition =
      engine.getPositionRevision() + (updates.length ? 1 : 0)
    if (updates.length) engine.store.updateNodePositions(updates)
    const expectedVersion = before.version + (updates.length ? 1 : 0)
    const guard = (configuration = false) => {
      if (prepared !== undefined && restoreIntents.get(engine) !== intent)
        throw new Error('Saved view presentation restore was superseded.')
      if (
        prepared !== undefined &&
        (engine.getViewport() !== expectedCamera ||
          engine.getPositionRevision() !== expectedPosition)
      )
        throw new Error('Saved view canonical ownership changed reentrantly.')
      if (engine.getViewportConstraints() !== constraints)
        throw new Error(
          'Viewport policy changed reentrantly during saved view restoration.'
        )
      if (engine.snapshot().version !== expectedVersion)
        throw new Error(
          'Source changed reentrantly during saved view restoration.'
        )
      if (configuration) {
        const current = engine.getViewConfiguration()
        if (
          current.filters.length !== filters.length ||
          current.filters.some(
            (filter, i) =>
              filter.id !== filters[i].id ||
              filter.kind !== filters[i].kind ||
              filter.predicate !== filters[i].predicate ||
              (filter.enabled ?? true) !== (filters[i].enabled ?? true)
          ) ||
          JSON.stringify(groupJson(current.grouping)) !==
            JSON.stringify(groupJson(grouping)) ||
          JSON.stringify(current.projection ?? null) !==
            JSON.stringify(state.projection ?? null) ||
          !sameEdgeAggregation(current.edgeAggregation, aggregation)
        )
          throw new Error(
            'View configuration changed reentrantly during restore.'
          )
      }
    }
    guard()
    phases.push(phase)
    phase = 'configuration'
    const configured = engine.setViewConfiguration(
      filters,
      grouping,
      state.projection ?? null,
      aggregation ?? null
    )
    if (!configured.ok) throw configured.error
    engine.setHiddenItems(hiddenItems)
    guard(true)
    phases.push(phase)
    phase = 'synthetic-positions'
    const synthetic = engine.setSyntheticNodePositions(state.syntheticPositions)
    if (!synthetic.ok) throw synthetic.error
    guard(true)
    phases.push(phase)
    phase = 'interaction'
    engine.setInteractionState(interaction)
    engine.setPinnedNodeIds(pinnedNodeIds)
    guard(true)
    phases.push(phase)
    phase = 'camera'
    expectedCamera = engine.setViewport(effective.camera)
    guard(true)
    const restoredCamera = engine.getViewport(),
      restoredInteraction = engine.getInteractionState()
    if (
      restoredCamera.zoom !== effective.camera.zoom ||
      restoredCamera.center.x !== effective.camera.center.x ||
      restoredCamera.center.y !== effective.camera.center.y ||
      JSON.stringify({
        selectedNodeIds: restoredInteraction.selectedNodeIds,
        selectedEdgeIds: restoredInteraction.selectedEdgeIds,
        focusedNodeId: restoredInteraction.focusedNodeId,
        focusedEdgeId: restoredInteraction.focusedEdgeId
      }) !== JSON.stringify(interaction)
    )
      throw new Error(
        'Camera or interaction changed reentrantly during restore.'
      )
    phases.push(phase)
    if (prepared !== undefined) {
      phase = 'presentation'
      const positionRevision = engine.getPositionRevision()
      const cameraBefore = engine.getViewport()
      const interactionBefore = engine.getInteractionState()
      presentationReport = copyPresentationJson(prepared.apply())
      guard(true)
      if (
        engine.getPositionRevision() !== positionRevision ||
        engine.getViewport() !== cameraBefore ||
        engine.getInteractionState() !== interactionBefore
      )
        fail('presentation apply changed canonical state')
      phases.push(phase)
      completed = {
        source: engine.snapshot().version,
        view: engine.getViewState(),
        camera: engine.getViewport(),
        interaction: engine.getInteractionState(),
        position: engine.getPositionRevision()
      }
    }
    if (options.annotations && state.annotations) {
      phase = 'annotations'
      options.annotations.replace(state.annotations.annotations)
      phases.push(phase)
    }
  } catch (error) {
    failure = new SavedViewRestoreError(phase, phases, error)
  } finally {
    if (prepared !== undefined) {
      try {
        prepared.dispose()
        if (
          completed !== undefined &&
          (restoreIntents.get(engine) !== intent ||
            engine.snapshot().version !== completed.source ||
            engine.getViewState() !== completed.view ||
            engine.getViewport() !== completed.camera ||
            engine.getInteractionState() !== completed.interaction ||
            engine.getPositionRevision() !== completed.position)
        )
          fail('presentation cleanup changed or superseded restored state')
      } catch (error) {
        failure = new SavedViewRestoreError(
          phase,
          phases,
          failure === undefined
            ? error
            : new AggregateError(
                [failure, error],
                'Saved view restore and cleanup failed.'
              )
        )
      }
    }
  }
  if (failure !== undefined) throw failure
  return freeze({
    state: effective,
    layoutId: effective.layoutId,
    missingNodeIds: [...missingNodes.values()],
    missingEdgeIds: [...missingEdges.values()],
    zoomClamped: viewport.zoom !== state.camera.zoom,
    centerClamped:
      viewport.center.x !== state.camera.center.x ||
      viewport.center.y !== state.camera.center.y,
    appliedPhases: phases,
    ...(prepared === undefined ? {} : { presentationReport })
  })
}

export interface SavedViewHistoryOptions<
  N = unknown,
  E = unknown
> extends SavedViewOptions<N, E> {
  readonly maxEntries?: number
  readonly maxBookmarks?: number
}
export interface SavedViewRecordOptions {
  readonly layoutId?: string | null
  readonly gestureKey?: string
}
export interface SavedViewHistory {
  readonly record: (options?: SavedViewRecordOptions) => SavedView
  readonly endGesture: () => void
  readonly back: () => SavedViewRestoreResult | null
  readonly forward: () => SavedViewRestoreResult | null
  readonly restore: (input: unknown) => SavedViewRestoreResult
  readonly bookmark: (id: string, options?: SavedViewRecordOptions) => SavedView
  readonly restoreBookmark: (id: string) => SavedViewRestoreResult
  readonly deleteBookmark: (id: string) => boolean
  readonly getState: () => {
    readonly entries: readonly SavedView[]
    readonly cursor: number
    readonly canBack: boolean
    readonly canForward: boolean
    readonly layoutId: string | null
  }
  readonly getBookmarks: () => readonly {
    readonly id: string
    readonly state: SavedView
  }[]
}

/** Explicit bounded navigation; record complete gestures rather than source-data edits. */
export function createSavedViewHistory<N, E>(
  engine: GraphEngine<N, E>,
  options: SavedViewHistoryOptions<N, E> = {}
): SavedViewHistory {
  const maxEntries = options.maxEntries ?? 50,
    maxBookmarks = options.maxBookmarks ?? 20
  for (const [name, value] of [
    ['maxEntries', maxEntries],
    ['maxBookmarks', maxBookmarks]
  ] as const)
    if (!Number.isSafeInteger(value) || value < 1) fail(name)
  const entries: SavedView[] = [],
    bookmarks = new Map<string, SavedView>()
  let cursor = -1,
    gesture: string | undefined,
    layoutId: string | null = null
  const append = (state: SavedView, key?: string) => {
    if (key !== undefined) text(key, 'gestureKey')
    const same =
      cursor >= 0 && JSON.stringify(entries[cursor]) === JSON.stringify(state)
    if (!same) {
      entries.splice(cursor + 1)
      if (key !== undefined && key === gesture && cursor >= 0)
        entries[cursor] = state
      else {
        entries.push(state)
        cursor++
      }
      if (entries.length > maxEntries) {
        entries.splice(0, entries.length - maxEntries)
        cursor = entries.length - 1
      }
    }
    layoutId = state.layoutId
    if (!same) gesture = key
    else if (key !== gesture) gesture = undefined
    return state
  }
  const capture = (record: SavedViewRecordOptions = {}) =>
    captureSavedView(engine, {
      ...options,
      layoutId: record.layoutId === undefined ? layoutId : record.layoutId
    })
  const navigate = (next: number) => {
    if (next < 0 || next >= entries.length) return null
    const result = restoreSavedView(engine, entries[next], options)
    cursor = next
    layoutId = result.layoutId
    gesture = undefined
    return result
  }
  const restore = (input: unknown) => {
    const result = restoreSavedView(engine, input, options)
    append(result.state)
    return result
  }
  return Object.freeze({
    record: (record: SavedViewRecordOptions = {}) =>
      append(capture(record), record.gestureKey),
    endGesture: () => {
      gesture = undefined
    },
    back: () => navigate(cursor - 1),
    forward: () => navigate(cursor + 1),
    restore,
    bookmark: (bookmarkId: string, record: SavedViewRecordOptions = {}) => {
      text(bookmarkId, 'bookmarkId')
      if (!bookmarks.has(bookmarkId) && bookmarks.size >= maxBookmarks)
        fail('bookmark capacity')
      const state = capture(record)
      bookmarks.set(bookmarkId, state)
      return state
    },
    restoreBookmark: (bookmarkId: string) => {
      const state = bookmarks.get(bookmarkId)
      if (!state) fail('unknown bookmark')
      return restore(state)
    },
    deleteBookmark: (bookmarkId: string) => bookmarks.delete(bookmarkId),
    getState: () =>
      Object.freeze({
        entries: Object.freeze([...entries]),
        cursor,
        canBack: cursor > 0,
        canForward: cursor >= 0 && cursor < entries.length - 1,
        layoutId
      }),
    getBookmarks: () =>
      Object.freeze(
        [...bookmarks].map(([bookmarkId, state]) =>
          Object.freeze({ id: bookmarkId, state })
        )
      )
  })
}
