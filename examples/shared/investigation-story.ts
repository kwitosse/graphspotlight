import {
  captureSavedView,
  groupViewNodeId,
  parseSavedView,
  type GraphEngine,
  type SavedView,
  type SavedViewHistory,
  type SavedViewOptions,
  type SavedViewRestoreResult
} from '@graphspotlight/engine'
import {
  parseGraphAnnotations,
  type GraphAnnotations,
  type GraphAnnotationsDocument
} from '@graphspotlight/renderer'

/**
 * App-owned recipe for shareable investigation stories (EXP-05).
 *
 * A story is a versioned local JSON document: an ordered list of steps, each
 * holding an existing SavedView, an existing annotations document and a plain
 * text explanation. It adds no runtime package, no store and no history
 * engine: playback restores steps through the app's SavedViewHistory, and
 * diagnosis only reads the current engine snapshot.
 */
export const INVESTIGATION_STORY_FORMAT = 'graphora.investigation-story'
export const INVESTIGATION_STORY_VERSION = 1

export interface InvestigationStoryDataset {
  /** Stable app-owned dataset identity. A different ID is incompatible. */
  readonly id: string
  /** Human-readable data state the author looked at, e.g. an export date. */
  readonly revision: string
  /** Hash of node IDs and edge IDs/endpoints only, never business data. */
  readonly fingerprint: string
}
export interface InvestigationStoryRequirements {
  readonly filterCodecs: readonly string[]
  readonly edgeAggregationCodecs: readonly string[]
  readonly presentationCodecs: readonly string[]
  readonly layouts: readonly string[]
}
export interface InvestigationStoryStep {
  readonly id: string
  readonly title: string
  readonly text: string
  readonly view: SavedView
  readonly annotations: GraphAnnotationsDocument
}
export interface InvestigationStory {
  readonly format: typeof INVESTIGATION_STORY_FORMAT
  readonly version: typeof INVESTIGATION_STORY_VERSION
  readonly title: string
  readonly dataset: InvestigationStoryDataset
  readonly requires: InvestigationStoryRequirements
  readonly steps: readonly InvestigationStoryStep[]
}

export interface InvestigationStoryLimits {
  readonly maxDocumentLength?: number
  readonly maxSteps?: number
  readonly maxTitleLength?: number
  readonly maxTextLength?: number
}
const defaults = {
  maxDocumentLength: 4 * 1024 * 1024,
  maxSteps: 100,
  maxTitleLength: 200,
  maxTextLength: 4000
} as const

export class InvestigationStoryFormatError extends TypeError {
  constructor(readonly field: string) {
    super(`Invalid investigation story: ${field}.`)
    this.name = 'InvestigationStoryFormatError'
  }
}
const fail = (field: string): never => {
  throw new InvestigationStoryFormatError(field)
}

function plain(
  value: unknown,
  field: string,
  keys: readonly string[]
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    return fail(field)
  const own = Reflect.ownKeys(value)
  if (own.some((key) => typeof key !== 'string' || !keys.includes(key)))
    return fail(`${field} has unknown fields`)
  const copy: Record<string, unknown> = Object.create(null) as Record<
    string,
    unknown
  >
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor) return fail(`${field}.${key}`)
    if (!('value' in descriptor)) return fail(`${field}.${key}`)
    copy[key] = descriptor.value
  }
  return copy
}
function text(
  value: unknown,
  field: string,
  max: number,
  allowEmpty = false
): string {
  if (typeof value !== 'string' || value.length > max) return fail(field)
  if (!allowEmpty && !value.trim()) return fail(field)
  return value
}
function list(value: unknown, field: string, max = 1000): readonly unknown[] {
  if (!Array.isArray(value) || value.length > max) return fail(field)
  return value
}
function names(value: unknown, field: string): readonly string[] {
  const seen = new Set<string>()
  return list(value, field).map((item) => {
    const name = text(item, field, 1024)
    if (seen.has(name)) fail(field)
    seen.add(name)
    return name
  })
}
const sorted = (values: Iterable<string>) => [...new Set(values)].sort()

/** Codec and layout identities every step needs, derived from the steps. */
export function storyRequirements(
  steps: readonly Pick<InvestigationStoryStep, 'view'>[]
): InvestigationStoryRequirements {
  return {
    filterCodecs: sorted(
      steps.flatMap((step) => step.view.filters.map((f) => f.codecId))
    ),
    edgeAggregationCodecs: sorted(
      steps.flatMap((step) =>
        step.view.edgeAggregation ? [step.view.edgeAggregation.codecId] : []
      )
    ),
    presentationCodecs: sorted(
      steps.flatMap((step) =>
        step.view.presentation ? [step.view.presentation.codecId] : []
      )
    ),
    layouts: sorted(
      steps.flatMap((step) => (step.view.layoutId ? [step.view.layoutId] : []))
    )
  }
}

/** FNV-1a over sorted node IDs and edge IDs with endpoints. No labels or data. */
export function storyDatasetFingerprint(snapshot: {
  readonly nodes: readonly { readonly key: string }[]
  readonly edges: readonly {
    readonly key: string
    readonly sourceKey: string
    readonly targetKey: string
  }[]
}): string {
  const parts = [
    ...snapshot.nodes.map((node) => `n:${node.key}`).sort(),
    ...snapshot.edges
      .map((edge) => `e:${edge.key}:${edge.sourceKey}>${edge.targetKey}`)
      .sort()
  ]
  let hash = 0x811c9dc5
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      hash ^= part.charCodeAt(i)
      hash = Math.imul(hash, 0x01000193) >>> 0
    }
    hash ^= 0x0a
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `fnv1a32:${snapshot.nodes.length}n:${snapshot.edges.length}e:${hash
    .toString(16)
    .padStart(8, '0')}`
}

/**
 * Fully validate a story before anything is restored. Unknown versions,
 * unknown fields and malformed steps are rejected here, not halfway through
 * playback. Codec/ID compatibility with the current data is a separate,
 * read-only {@link diagnoseInvestigationStory} step.
 */
export function parseInvestigationStory(
  input: unknown,
  options: InvestigationStoryLimits = {}
): InvestigationStory {
  const limits = { ...defaults, ...options }
  if (typeof input === 'string') {
    if (input.length > limits.maxDocumentLength)
      return fail('document exceeds its pre-parse limit')
    try {
      input = JSON.parse(input) as unknown
    } catch {
      return fail('document is not JSON')
    }
  }
  const head =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : fail('document')
  if (head.format !== INVESTIGATION_STORY_FORMAT) fail('format')
  if (head.version !== INVESTIGATION_STORY_VERSION)
    fail(
      `version ${JSON.stringify(head.version)} (this app reads version ${INVESTIGATION_STORY_VERSION})`
    )
  const record = plain(input, 'document', [
    'format',
    'version',
    'title',
    'dataset',
    'requires',
    'steps'
  ])
  const dataset = plain(record.dataset, 'dataset', [
    'id',
    'revision',
    'fingerprint'
  ])
  const seen = new Set<string>()
  const steps = list(record.steps, 'steps', limits.maxSteps).map(
    (value, index) => {
      const step = plain(value, `steps[${index}]`, [
        'id',
        'title',
        'text',
        'view',
        'annotations'
      ])
      const id = text(step.id, `steps[${index}].id`, 200)
      if (seen.has(id)) fail(`duplicate step id ${id}`)
      seen.add(id)
      let view: SavedView, annotations: GraphAnnotationsDocument
      try {
        view = parseSavedView(step.view)
      } catch (error) {
        throw new InvestigationStoryFormatError(
          `steps[${index}].view (${error instanceof Error ? error.message : String(error)})`
        )
      }
      try {
        annotations = parseGraphAnnotations(step.annotations)
      } catch (error) {
        throw new InvestigationStoryFormatError(
          `steps[${index}].annotations (${error instanceof Error ? error.message : String(error)})`
        )
      }
      return Object.freeze({
        id,
        title: text(step.title, `steps[${index}].title`, limits.maxTitleLength),
        text: text(
          step.text,
          `steps[${index}].text`,
          limits.maxTextLength,
          true
        ),
        view,
        annotations
      })
    }
  )
  if (!steps.length) fail('steps (a story needs at least one step)')
  const requires = plain(record.requires, 'requires', [
    'filterCodecs',
    'edgeAggregationCodecs',
    'presentationCodecs',
    'layouts'
  ])
  const declared: InvestigationStoryRequirements = {
    filterCodecs: names(requires.filterCodecs, 'requires.filterCodecs'),
    edgeAggregationCodecs: names(
      requires.edgeAggregationCodecs,
      'requires.edgeAggregationCodecs'
    ),
    presentationCodecs: names(
      requires.presentationCodecs,
      'requires.presentationCodecs'
    ),
    layouts: names(requires.layouts, 'requires.layouts')
  }
  // The header lets a reader see codec needs at a glance; it must not lie.
  const derived = storyRequirements(steps)
  for (const key of Object.keys(derived) as (keyof typeof derived)[])
    if (JSON.stringify(sorted(declared[key])) !== JSON.stringify(derived[key]))
      fail(`requires.${key} does not match the steps`)
  return deepFreeze({
    format: INVESTIGATION_STORY_FORMAT,
    version: INVESTIGATION_STORY_VERSION,
    title: text(record.title, 'title', limits.maxTitleLength),
    dataset: {
      id: text(dataset.id, 'dataset.id', 200),
      revision: text(dataset.revision, 'dataset.revision', 200),
      fingerprint: text(dataset.fingerprint, 'dataset.fingerprint', 200)
    },
    requires: derived,
    steps
  })
}
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child)
    Object.freeze(value)
  }
  return value
}

/** Serialize a parsed or authored story as stable, pretty JSON. */
export function serializeInvestigationStory(story: InvestigationStory): string {
  return `${JSON.stringify(parseInvestigationStory(story), null, 2)}\n`
}

export interface StoryCaptureContext<N, E> {
  readonly engine: GraphEngine<N, E>
  readonly annotations: GraphAnnotations
  readonly savedView?: SavedViewOptions<N, E> & {
    readonly layoutId?: string | null
  }
}
/** Capture the current view, notes and explanation as one story step. */
export function captureStoryStep<N, E>(
  context: StoryCaptureContext<N, E>,
  step: { readonly id: string; readonly title: string; readonly text: string }
): InvestigationStoryStep {
  return Object.freeze({
    id: step.id,
    title: step.title,
    text: step.text,
    view: captureSavedView(context.engine, context.savedView),
    annotations: parseGraphAnnotations(context.annotations.capture())
  })
}
/** Assemble and validate a story for the current dataset state. */
export function createInvestigationStory<N, E>(
  engine: GraphEngine<N, E>,
  input: {
    readonly title: string
    readonly dataset: { readonly id: string; readonly revision: string }
    readonly steps: readonly InvestigationStoryStep[]
  }
): InvestigationStory {
  return parseInvestigationStory({
    format: INVESTIGATION_STORY_FORMAT,
    version: INVESTIGATION_STORY_VERSION,
    title: input.title,
    dataset: {
      ...input.dataset,
      fingerprint: storyDatasetFingerprint(engine.snapshot())
    },
    requires: storyRequirements(input.steps),
    steps: input.steps
  })
}

export type StoryIssueCode =
  | 'dataset-mismatch'
  | 'dataset-changed'
  | 'unknown-filter-codec'
  | 'filter-codec-rejected'
  | 'unknown-edge-aggregation-codec'
  | 'unknown-presentation-codec'
  | 'unknown-layout'
  | 'missing-nodes'
  | 'missing-edges'
  | 'missing-annotation-anchors'
export interface StoryIssue {
  readonly code: StoryIssueCode
  /** blocking: never restored. stale: restorable after explicit confirmation. */
  readonly severity: 'blocking' | 'stale'
  /** story: affects every step; step: only the reported step. */
  readonly scope: 'story' | 'step'
  readonly message: string
  readonly ids?: readonly string[]
}
export interface StoryStepDiagnosis {
  readonly stepId: string
  readonly status: 'ready' | 'stale' | 'blocked'
  readonly issues: readonly StoryIssue[]
}
export interface StoryDiagnosis {
  readonly status: 'ready' | 'stale' | 'blocked'
  readonly storyIssues: readonly StoryIssue[]
  readonly steps: readonly StoryStepDiagnosis[]
  readonly currentFingerprint: string
}
export interface StoryDiagnosisOptions<N, E> {
  /** The dataset the receiving app has loaded right now. */
  readonly dataset: { readonly id: string; readonly revision: string }
  readonly savedView?: SavedViewOptions<N, E>
}

const preview = (ids: readonly string[], limit = 8) =>
  ids.length > limit
    ? `${ids.slice(0, limit).join(', ')} and ${ids.length - limit} more`
    : ids.join(', ')
const statusOf = (issues: readonly StoryIssue[]) =>
  issues.some((issue) => issue.severity === 'blocking')
    ? ('blocked' as const)
    : issues.length
      ? ('stale' as const)
      : ('ready' as const)

/**
 * Read-only compatibility check. It never restores, decodes into the engine
 * or mutates notes, so incompatible data and codecs are explained before any
 * mutating restore runs.
 */
export function diagnoseInvestigationStory<N, E>(
  story: InvestigationStory,
  engine: GraphEngine<N, E>,
  options: StoryDiagnosisOptions<N, E>
): StoryDiagnosis {
  const snapshot = engine.snapshot()
  const currentFingerprint = storyDatasetFingerprint(snapshot)
  const storyIssues: StoryIssue[] = []
  if (story.dataset.id !== options.dataset.id)
    storyIssues.push({
      code: 'dataset-mismatch',
      severity: 'blocking',
      scope: 'story',
      message: `The story was written for dataset "${story.dataset.id}", but "${options.dataset.id}" is loaded.`
    })
  else if (story.dataset.fingerprint !== currentFingerprint)
    storyIssues.push({
      code: 'dataset-changed',
      severity: 'stale',
      scope: 'story',
      message: `The story describes data state "${story.dataset.revision}"; the loaded data ("${options.dataset.revision}") has different node or edge IDs.`
    })
  const savedView = options.savedView ?? {}
  const filterCodecs = new Map(
    (savedView.codecs ?? []).map((codec) => [codec.id, codec])
  )
  const aggregationCodecs = new Set(
    (savedView.edgeAggregationCodecs ?? []).map((codec) => codec.id)
  )
  const layouts = new Set(savedView.layoutIds ?? [])
  const nodes = new Set(snapshot.nodes.map((node) => node.key))
  const edges = new Set(snapshot.edges.map((edge) => edge.key))
  const steps = story.steps.map((step): StoryStepDiagnosis => {
    const issues: StoryIssue[] = [...storyIssues]
    const view = step.view
    for (const filter of view.filters) {
      const codec = filterCodecs.get(filter.codecId)
      if (!codec) {
        issues.push({
          code: 'unknown-filter-codec',
          severity: 'blocking',
          scope: 'step',
          message: `Filter "${filter.id}" needs codec "${filter.codecId}", which this app does not provide.`,
          ids: [filter.codecId]
        })
        continue
      }
      try {
        // Decoding is required to be pure; the decoded filter is discarded.
        const decoded = codec.decode(filter.config, filter)
        if (decoded.id !== filter.id) throw new Error('identity changed')
      } catch (error) {
        issues.push({
          code: 'filter-codec-rejected',
          severity: 'blocking',
          scope: 'step',
          message: `Codec "${filter.codecId}" rejected the saved configuration of filter "${filter.id}": ${error instanceof Error ? error.message : String(error)}`,
          ids: [filter.codecId]
        })
      }
    }
    if (
      view.edgeAggregation &&
      !aggregationCodecs.has(view.edgeAggregation.codecId)
    )
      issues.push({
        code: 'unknown-edge-aggregation-codec',
        severity: 'blocking',
        scope: 'step',
        message: `Edge aggregation needs codec "${view.edgeAggregation.codecId}", which this app does not provide.`,
        ids: [view.edgeAggregation.codecId]
      })
    if (
      view.presentation &&
      savedView.presentationCodec?.id !== view.presentation.codecId
    )
      issues.push({
        code: 'unknown-presentation-codec',
        severity: 'blocking',
        scope: 'step',
        message: `Presentation needs codec "${view.presentation.codecId}", which this app does not provide.`,
        ids: [view.presentation.codecId]
      })
    if (view.layoutId !== null && !layouts.has(view.layoutId))
      issues.push({
        code: 'unknown-layout',
        severity: 'blocking',
        scope: 'step',
        message: `Layout "${view.layoutId}" is not registered in this app.`,
        ids: [view.layoutId]
      })
    const groupNodes = new Set(
      (view.grouping?.groups ?? []).map((group) =>
        String(groupViewNodeId(group.id))
      )
    )
    const knownNode = (id: unknown) =>
      nodes.has(String(id)) || groupNodes.has(String(id))
    const missingNodes = sorted(
      [
        ...view.sourcePositions.map((update) => update.id),
        ...view.interaction.selectedNodeIds,
        ...(view.interaction.focusedNodeId === null
          ? []
          : [view.interaction.focusedNodeId]),
        ...(view.grouping?.groups ?? []).flatMap((group) => group.nodeIds ?? [])
      ]
        .filter((id) => !knownNode(id))
        .map(String)
    )
    const missingEdges = sorted(
      [
        ...view.interaction.selectedEdgeIds,
        ...(view.interaction.focusedEdgeId === null
          ? []
          : [view.interaction.focusedEdgeId])
      ]
        .filter((id) => !edges.has(String(id)))
        .map(String)
    )
    if (missingNodes.length)
      issues.push({
        code: 'missing-nodes',
        severity: 'stale',
        scope: 'step',
        message: `Missing nodes are skipped: ${preview(missingNodes)}.`,
        ids: missingNodes
      })
    if (missingEdges.length)
      issues.push({
        code: 'missing-edges',
        severity: 'stale',
        scope: 'step',
        message: `Missing edges are skipped: ${preview(missingEdges)}.`,
        ids: missingEdges
      })
    const orphaned = step.annotations.annotations
      .filter((note) =>
        note.anchor.type === 'node'
          ? !knownNode(note.anchor.id)
          : note.anchor.type === 'edge'
            ? !edges.has(String(note.anchor.id))
            : false
      )
      .map((note) => note.id)
    if (orphaned.length)
      issues.push({
        code: 'missing-annotation-anchors',
        severity: 'stale',
        scope: 'step',
        message: `Notes without their item anchor stay hidden: ${preview(orphaned)}.`,
        ids: orphaned
      })
    return Object.freeze({
      stepId: step.id,
      status: statusOf(issues),
      issues: Object.freeze(issues)
    })
  })
  const all = steps.flatMap((step) => step.issues)
  return deepFreeze({
    status: statusOf(all),
    storyIssues,
    steps,
    currentFingerprint
  })
}

export interface StoryPlayerState {
  /** -1 before the first step and after reset. */
  readonly index: number
  readonly stepCount: number
  readonly canPrevious: boolean
  readonly canNext: boolean
}
export type StoryNavigation =
  | {
      readonly applied: true
      readonly index: number
      readonly diagnosis: StoryStepDiagnosis
      readonly result: SavedViewRestoreResult
    }
  | {
      readonly applied: false
      readonly index: number
      readonly reason: 'blocked' | 'needs-confirmation'
      readonly diagnosis: StoryStepDiagnosis
    }
export interface InvestigationStoryPlayer {
  readonly goTo: (
    index: number,
    options?: { readonly acceptStale?: boolean }
  ) => StoryNavigation
  readonly next: (options?: {
    readonly acceptStale?: boolean
  }) => StoryNavigation | null
  readonly previous: (options?: {
    readonly acceptStale?: boolean
  }) => StoryNavigation | null
  /** Return to the view and notes the reader had before opening the story. */
  readonly reset: () => SavedViewRestoreResult
  readonly getState: () => StoryPlayerState
}

/**
 * Step navigation over the app's existing SavedViewHistory. Every applied
 * step is a normal history entry, so the history's own back/forward still
 * works. Navigation restores views and notes only: it never reloads,
 * edits or reverts graph data, so it is not a data undo.
 */
export function createInvestigationStoryPlayer<N, E>(
  story: InvestigationStory,
  context: {
    readonly engine: GraphEngine<N, E>
    readonly annotations: GraphAnnotations
    readonly history: SavedViewHistory
    /** Pass a function when the loaded dataset revision can change later. */
    readonly diagnosis:
      StoryDiagnosisOptions<N, E> | (() => StoryDiagnosisOptions<N, E>)
  }
): InvestigationStoryPlayer {
  const { engine, annotations, history } = context
  const currentOptions = () =>
    typeof context.diagnosis === 'function'
      ? context.diagnosis()
      : context.diagnosis
  const baseline = {
    view: captureSavedView(engine, currentOptions().savedView),
    notes: annotations.capture()
  }
  let index = -1
  const state = (): StoryPlayerState =>
    Object.freeze({
      index,
      stepCount: story.steps.length,
      canPrevious: index > 0,
      canNext: index < story.steps.length - 1
    })
  const goTo = (
    next: number,
    options: { readonly acceptStale?: boolean } = {}
  ): StoryNavigation => {
    if (!Number.isSafeInteger(next) || next < 0 || next >= story.steps.length)
      throw new RangeError(`Story step ${next} does not exist.`)
    // Diagnose against the data loaded *now*; it may have changed since open.
    const diagnosis = diagnoseInvestigationStory(
      story,
      engine,
      currentOptions()
    ).steps[next]!
    if (diagnosis.status === 'blocked')
      return Object.freeze({
        applied: false,
        index: next,
        reason: 'blocked',
        diagnosis
      })
    if (diagnosis.status === 'stale' && !options.acceptStale)
      return Object.freeze({
        applied: false,
        index: next,
        reason: 'needs-confirmation',
        diagnosis
      })
    const step = story.steps[next]!
    const result = history.restore(step.view)
    annotations.replace(step.annotations.annotations)
    index = next
    return Object.freeze({ applied: true, index, diagnosis, result })
  }
  return Object.freeze({
    goTo,
    next: (options?: { readonly acceptStale?: boolean }) =>
      index < story.steps.length - 1 ? goTo(index + 1, options) : null,
    previous: (options?: { readonly acceptStale?: boolean }) =>
      index > 0 ? goTo(index - 1, options) : null,
    reset: () => {
      const result = history.restore(baseline.view)
      annotations.replace(baseline.notes.annotations)
      index = -1
      return result
    },
    getState: state
  })
}
