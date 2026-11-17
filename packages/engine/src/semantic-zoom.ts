import type { GraphEngine } from './index.js'
import { normalizeGrouping, type GraphViewGroup } from './grouped-view.js'

export type SemanticZoomMode = 'overview' | 'detail'
export type SemanticGroupOverride = 'expanded' | 'collapsed' | 'auto'
export interface SemanticZoomOptions {
  readonly groups: readonly GraphViewGroup[]
  readonly overviewCollapsedGroupIds?: readonly string[]
  readonly overviewBelow?: number
  readonly detailAbove?: number
  readonly initialMode?: SemanticZoomMode
  readonly maxRefreshPasses?: number
}
export interface SemanticZoomState {
  readonly status: 'active' | 'suspended' | 'error' | 'disposed'
  readonly mode: SemanticZoomMode
  readonly collapsedGroupIds: readonly string[]
  readonly manualOverrides: readonly {
    readonly groupId: string
    readonly state: Exclude<SemanticGroupOverride, 'auto'>
  }[]
  readonly sourceVersion: number
  readonly revision: number
  readonly reason?: 'paused' | 'external-grouping'
  readonly error?: unknown
}
export interface SemanticZoomController {
  readonly getState: () => SemanticZoomState
  readonly refresh: () => SemanticZoomState
  readonly resume: () => SemanticZoomState
  readonly suspend: () => SemanticZoomState
  readonly setManualStates: (
    updates: readonly {
      readonly groupId: string
      readonly state: SemanticGroupOverride
    }[]
  ) => SemanticZoomState
  readonly clearManualOverrides: () => SemanticZoomState
  readonly setGroups: (
    groups: readonly GraphViewGroup[],
    overviewCollapsedGroupIds?: readonly string[]
  ) => SemanticZoomState
  readonly dispose: () => void
}

/** Hysteretic topology reduction; never changes camera, layouts or source/interactions. */
export function createSemanticZoomController<N, E>(
  engine: GraphEngine<N, E>,
  options: SemanticZoomOptions
): SemanticZoomController {
  const overviewBelow = options.overviewBelow ?? 0.5,
    detailAbove = options.detailAbove ?? 0.8,
    maxRefreshPasses = options.maxRefreshPasses ?? 2
  if (
    !Number.isFinite(overviewBelow) ||
    !Number.isFinite(detailAbove) ||
    overviewBelow <= 0 ||
    overviewBelow >= detailAbove
  )
    throw new TypeError(
      'Semantic zoom requires positive overviewBelow < detailAbove.'
    )
  if (
    !Number.isSafeInteger(maxRefreshPasses) ||
    maxRefreshPasses < 1 ||
    maxRefreshPasses > 8
  )
    throw new TypeError(
      'Semantic zoom refresh passes must be an integer from 1 to 8.'
    )
  if (
    options.initialMode !== undefined &&
    options.initialMode !== 'overview' &&
    options.initialMode !== 'detail'
  )
    throw new TypeError('Invalid initial semantic zoom mode.')
  const prepare = (
    groups: readonly GraphViewGroup[],
    overview?: readonly string[]
  ) =>
    normalizeGrouping({
      groups,
      collapsedGroupIds:
        overview ??
        groups
          .filter((group) => group.parentId === undefined)
          .map((group) => group.id)
    })!
  let owned = prepare(options.groups, options.overviewCollapsedGroupIds)
  let parents = new Map(owned.groups.map((group) => [group.id, group.parentId]))
  const manual = new Map<string, Exclude<SemanticGroupOverride, 'auto'>>()
  const signature = () =>
    JSON.stringify(engine.getViewConfiguration().grouping ?? null)
  let expected = signature(),
    mode: SemanticZoomMode = options.initialMode ?? 'detail'
  let expectedGroupingRevision = engine.getViewConfiguration().groupingRevision
  let status: SemanticZoomState['status'] = 'active',
    reason: SemanticZoomState['reason'],
    error: unknown
  let collapsed: readonly string[] = [],
    sourceVersion = engine.store.getVersion(),
    revision = 0
  let running = false,
    pending = false,
    disposed = false
  let initialized = false,
    lastRuntime = engine.getViewState()
  const getState = (): SemanticZoomState =>
    Object.freeze({
      status,
      mode,
      collapsedGroupIds: Object.freeze([...collapsed]),
      manualOverrides: Object.freeze(
        [...manual].map(([groupId, state]) => Object.freeze({ groupId, state }))
      ),
      sourceVersion,
      revision,
      ...(reason === undefined ? {} : { reason }),
      ...(error === undefined ? {} : { error })
    })
  const assertActive = () => {
    if (disposed) throw new Error('Semantic zoom controller is disposed.')
  }
  const desired = (nextMode: SemanticZoomMode) => {
    const result = new Set(
      nextMode === 'overview' ? owned.collapsedGroupIds : []
    )
    for (const [id, state] of manual) {
      if (state === 'collapsed') result.add(id)
      else {
        let current: string | undefined = id
        while (current !== undefined) {
          result.delete(current)
          current = parents.get(current)
        }
      }
    }
    return owned.groups.map((group) => group.id).filter((id) => result.has(id))
  }
  const update = (explicit = false): SemanticZoomState => {
    if (disposed) return getState()
    if (running) {
      pending = true
      return getState()
    }
    if (!explicit && status !== 'active') return getState()
    const runtime = engine.getViewState(),
      zoom = engine.getViewport().zoom
    const unchangedMode =
      !(mode === 'detail' && zoom <= overviewBelow) &&
      !(mode === 'overview' && zoom >= detailAbove)
    if (
      !explicit &&
      initialized &&
      !pending &&
      runtime === lastRuntime &&
      unchangedMode &&
      engine.store.getVersion() === sourceVersion
    )
      return getState()
    if (explicit) {
      expected = signature()
      expectedGroupingRevision = engine.getViewConfiguration().groupingRevision
      status = 'active'
      reason = undefined
      error = undefined
    }
    running = true
    try {
      for (let pass = 0; pass < maxRefreshPasses; pass++) {
        pending = false
        const view = engine.getViewState()
        if (view.status === 'stale') throw view.error
        if (
          signature() !== expected ||
          engine.getViewConfiguration().groupingRevision !==
            expectedGroupingRevision
        ) {
          status = 'suspended'
          reason = 'external-grouping'
          collapsed =
            engine.getViewConfiguration().grouping?.collapsedGroupIds ?? []
          revision++
          break
        }
        const zoom = engine.getViewport().zoom
        const nextMode =
          mode === 'detail' && zoom <= overviewBelow
            ? 'overview'
            : mode === 'overview' && zoom >= detailAbove
              ? 'detail'
              : mode
        const collapsedGroupIds = desired(nextMode)
        const grouping = normalizeGrouping({
          groups: owned.groups,
          collapsedGroupIds
        })!
        const next = JSON.stringify(grouping)
        const previousVersion = engine.store.getVersion()
        if (next !== expected) {
          const result = engine.setViewGroups(grouping)
          if (!result.ok) throw result.error
          expected = next
          if (disposed) break
          if (
            signature() !== expected ||
            engine.getViewConfiguration().groupingRevision !==
              expectedGroupingRevision + 1
          )
            throw new Error(
              'Grouping changed reentrantly during semantic zoom publication.'
            )
          expectedGroupingRevision++
          revision++
        }
        if (nextMode !== mode) revision++
        mode = nextMode
        collapsed = collapsedGroupIds
        sourceVersion = engine.store.getVersion()
        lastRuntime = engine.getViewState()
        initialized = true
        if (sourceVersion !== previousVersion) pending = true
        if (!pending) break
        if (pass === maxRefreshPasses - 1)
          throw new Error(
            'Semantic zoom refresh work limit reached; explicit refresh required.'
          )
      }
    } catch (caught) {
      if (!disposed) {
        status = 'error'
        error = caught
        reason = undefined
        sourceVersion = engine.store.getVersion()
        revision++
      }
    } finally {
      running = false
    }
    return getState()
  }
  const cleanups: (() => void)[] = []
  const dispose = () => {
    if (disposed) return
    disposed = true
    status = 'disposed'
    reason = undefined
    revision++
    for (const cleanup of cleanups.splice(0)) cleanup()
  }
  cleanups.push(
    engine.onLifecycle('render:before', () => {
      if (!running) update()
    }),
    engine.onLifecycle('render:scheduled', () => {
      if (!running) update()
    }),
    engine.on('graph:changed', () => {
      if (running) pending = true
      else update()
    }),
    engine.onLifecycle('engine:destroyed', dispose)
  )
  const controller: SemanticZoomController = Object.freeze({
    getState,
    refresh: () => {
      assertActive()
      return update(true)
    },
    resume: () => {
      assertActive()
      return update(true)
    },
    suspend: () => {
      assertActive()
      status = 'suspended'
      reason = 'paused'
      error = undefined
      revision++
      return getState()
    },
    setManualStates: (
      updates: readonly {
        readonly groupId: string
        readonly state: SemanticGroupOverride
      }[]
    ) => {
      assertActive()
      for (const entry of updates)
        if (
          !parents.has(entry.groupId) ||
          !['expanded', 'collapsed', 'auto'].includes(entry.state)
        )
          throw new Error('Invalid semantic zoom manual group state.')
      for (const entry of updates) {
        manual.delete(entry.groupId)
        if (entry.state !== 'auto') manual.set(entry.groupId, entry.state)
      }
      revision++
      return update(true)
    },
    clearManualOverrides: () => {
      assertActive()
      manual.clear()
      revision++
      return update(true)
    },
    setGroups: (
      groups: readonly GraphViewGroup[],
      overview?: readonly string[]
    ) => {
      assertActive()
      const candidate = prepare(groups, overview)
      owned = candidate
      parents = new Map(owned.groups.map((group) => [group.id, group.parentId]))
      for (const key of manual.keys()) if (!parents.has(key)) manual.delete(key)
      revision++
      return update(true)
    },
    dispose
  })
  update()
  return controller
}
