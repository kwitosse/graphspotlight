import type { Point } from '@graphspotlight/core'
import type {
  EdgeAutoPanOptions,
  GraphRegionCaptureData,
  GraphRegionContext,
  GraphRegionProposal,
  GraphRegionSelection
} from '@graphspotlight/renderer'
import { skippedItems } from '@graphspotlight/renderer/internal'
import {
  reprojectLasso,
  startLasso,
  updateLasso,
  type LassoState
} from './lasso.js'
import type {
  GraphInputControllerOptions,
  GraphInputHost,
  GraphInputPolicy,
  GraphPointerInput
} from './pointer-controller.js'
import {
  regionPolicyKey,
  resolveRegionSelectionPolicy,
  type RegionSelectionPolicy,
  type ResolvedRegionSelectionPolicy
} from './region-policy.js'
import { dragThreshold } from './touch-reach.js'
import { guardRegionPolicy } from './region-proposal.js'
import {
  applyRegionSelection,
  queryRegionSelection,
  RegionSelectionError,
  type GraphRegionEvent
} from './region-selection.js'

/** What the region gesture uses of the pointer controller that owns it. */
export interface RegionGestureOwner<N, E> {
  readonly host: GraphInputHost<N, E>
  readonly options: GraphInputControllerOptions<N, E>
  readonly pointers: Map<number, GraphPointerInput>
  policy(): Required<GraphInputPolicy>
  canTouch(
    input: GraphPointerInput,
    policy: Required<GraphInputPolicy>
  ): boolean
  isDisposed(): boolean
  /** Counts the gestures, so that a callback notices a newer one. */
  revision(): number
  owner(): object | null
  clearHover(): void
  clearTimer(): void
  /** Forgets the press, so that it becomes neither a pan nor a click. */
  endPress(): void
  endMotion(): void
  /** A press that stayed in place is a click after all. */
  click(input: GraphPointerInput, keepsSelection: boolean): void
  autoPan(point: Readonly<Point>, settings: false | EdgeAutoPanOptions): void
}

export interface RegionGesture {
  readonly active: boolean
  /** The input that made the open proposal. Undefined without a proposal. */
  readonly pendingOwner: object | null | undefined
  begin(
    input: GraphPointerInput,
    settings: RegionSelectionPolicy,
    alreadyCaptured: boolean
  ): boolean
  pointerMove(
    input: GraphPointerInput,
    policy: Required<GraphInputPolicy>
  ): boolean
  finish(input: GraphPointerInput): boolean
  cancel(reason: string, keepPointers?: boolean): void
  /** Cancels the region and an open proposal, even when a callback throws. */
  cancelAll(reason: string): void
  invalidatePending(reason: string): void
  /**
   * Call it before the camera moves under the region. The result moves the
   * region along and is false when that failed. Undefined when the region is
   * out of date.
   */
  beforeCamera(): ((input: GraphPointerInput) => boolean) | undefined
}

/** Selects with a rectangle or a lasso. Loads when a policy asks for it. */
export function createRegionGesture<N, E>(
  gesture: RegionGestureOwner<N, E>
): RegionGesture {
  const { host, options, pointers, policy } = gesture
  let region: {
    context: GraphRegionContext
    data: GraphRegionCaptureData
    state: LassoState
    policy: ResolvedRegionSelectionPolicy
    id: number
    pointerId: number
    off: () => void
    cameraTracked: boolean
  } | null = null
  let pendingRegion: {
    context: GraphRegionContext
    proposal: GraphRegionProposal
    selection: GraphRegionSelection
    id: number
    off: () => void
    publishing: boolean
    reason?: string
    owner: object | null
  } | null = null
  const emitRegion = (event: GraphRegionEvent) =>
    options.onRegionChange?.(Object.freeze(event))
  const isSamePolicy = (
    { selection, regionSelection }: Required<GraphInputPolicy>,
    key: string
  ) =>
    selection &&
    regionSelection !== false &&
    regionPolicyKey(resolveRegionSelectionPolicy(regionSelection)) === key
  const sameSelection = (a: GraphRegionSelection, b: GraphRegionSelection) =>
    a.selectedNodeIds.length === b.selectedNodeIds.length &&
    a.selectedEdgeIds.length === b.selectedEdgeIds.length &&
    a.selectedNodeIds.every((id, index) => id === b.selectedNodeIds[index]) &&
    a.selectedEdgeIds.every((id, index) => id === b.selectedEdgeIds[index])
  const invalidatePendingRegion = (reason: string) => {
    const item = pendingRegion
    if (!item) return
    pendingRegion = null
    item.reason = reason
    const errors: unknown[] = []
    for (const close of [
      item.off,
      () => item.context.end(reason),
      () => {
        if (!item.publishing)
          emitRegion({
            regionId: item.id,
            phase: 'invalidated',
            reason,
            proposal: item.proposal,
            selectionOutcome: 'proposed'
          })
      }
    ])
      try {
        close()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(errors, 'Pending region cleanup failed.')
  }
  const installPendingRegion = (
    context: GraphRegionContext,
    proposal: GraphRegionProposal,
    selection: GraphRegionSelection,
    id: number
  ) => {
    const item: NonNullable<typeof pendingRegion> = {
      context,
      proposal,
      selection,
      id,
      off: () => {},
      publishing: true,
      owner: gesture.owner()
    }
    pendingRegion = item
    item.off = context.onInvalidated((reason) => {
      if (pendingRegion !== item) return
      pendingRegion = null
      item.reason = reason
      item.off()
      if (!item.publishing) {
        const accepted =
          reason === 'interaction-changed' &&
          sameSelection(host.getInteractionState(), item.selection)
        emitRegion({
          regionId: id,
          phase: accepted ? 'accepted' : 'invalidated',
          reason,
          proposal,
          ...(accepted ? { selection: item.selection } : {}),
          selectionOutcome: accepted ? 'applied' : 'proposed'
        })
      }
    })
    return item
  }
  const cancelRegion = (
    reason: string,
    keepPointers = false,
    phase: 'cancelled' | 'rejected' = 'cancelled'
  ) => {
    const item = region
    if (!item) return
    region = null
    const ids = keepPointers ? [] : [...pointers.keys()]
    if (!keepPointers) {
      pointers.clear()
      gesture.endPress()
    }
    gesture.clearTimer()
    const errors: unknown[] = []
    for (const action of [
      gesture.endMotion,
      item.off,
      () => item.context.end(reason),
      ...ids.map((id) => () => {
        if (!pointers.has(id)) options.onCapture?.(id, false)
      }),
      () =>
        emitRegion({
          regionId: item.id,
          phase,
          reason,
          selectionOutcome: 'none'
        })
    ])
      try {
        action()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(errors, 'Region gesture cleanup failed.')
  }
  const regionPoint = (
    input: GraphPointerInput,
    data: GraphRegionCaptureData
  ) => ({
    x: Math.min(data.viewport.width, Math.max(0, input.point.x)),
    y: Math.min(data.viewport.height, Math.max(0, input.point.y))
  })
  const beginRegion = (
    input: GraphPointerInput,
    settings: RegionSelectionPolicy,
    alreadyCaptured = false
  ) => {
    const id = gesture.revision(),
      normalized = resolveRegionSelectionPolicy(settings)
    const reject = (reason: string) => {
      if (
        gesture.revision() === id &&
        pointers.get(input.pointerId) === input
      ) {
        pointers.delete(input.pointerId)
        gesture.endPress()
        if (alreadyCaptured) options.onCapture?.(input.pointerId, false)
      }
      emitRegion({
        regionId: id,
        phase: 'rejected',
        reason,
        selectionOutcome: 'none'
      })
      return true
    }
    gesture.clearTimer()
    gesture.clearHover()
    if (
      gesture.isDisposed() ||
      gesture.revision() !== id ||
      pointers.get(input.pointerId) !== input
    )
      return false
    const cameraTracked = policy().edgeAutoPan !== false
    host.setViewport(host.getViewport())
    if (gesture.isDisposed() || pointers.get(input.pointerId) !== input)
      return false
    const result = captureRegion(normalized, cameraTracked)
    if (!result?.ok) return reject(result?.reason ?? 'unsupported-host')
    const context = result.context,
      data = context.getData()
    if (
      !data ||
      !context.isCurrent() ||
      gesture.isDisposed() ||
      gesture.revision() !== id ||
      pointers.get(input.pointerId) !== input
    ) {
      context.end('superseded')
      return reject('owner-changed')
    }
    let state: LassoState
    try {
      state = startLasso({
        pointerId: input.pointerId,
        screenPoint: regionPoint(input, data),
        viewport: data.viewport,
        mode: normalized.shape
      }).state
    } catch {
      context.end('geometry')
      return reject('geometry')
    }
    const item: NonNullable<typeof region> = {
      context,
      data,
      state,
      policy: normalized,
      id,
      pointerId: input.pointerId,
      off: () => {},
      cameraTracked
    }
    region = item
    watchRegion(item)
    if (region !== item || !pointers.has(input.pointerId)) return false
    if (!alreadyCaptured) options.onCapture?.(input.pointerId, true)
    if (region === item)
      emitRegion({
        regionId: id,
        phase: 'started',
        state,
        viewport: data.viewport,
        selectionOutcome: 'none'
      })
    return true
  }
  const moveRegion = (input: GraphPointerInput) => {
    const item = region
    if (!item || item.pointerId !== input.pointerId) return false
    const current = policy()
    if (
      !gesture.canTouch(input, current) ||
      !isSamePolicy(current, regionPolicyKey(item.policy))
    ) {
      if (region === item) cancelRegion('policy-changed')
      return true
    }
    if (!item.context.isCurrent() || region !== item) return false
    let next: LassoState
    try {
      next = updateLasso(item.state, {
        pointerId: input.pointerId,
        screenPoint: regionPoint(input, item.data),
        viewport: item.data.viewport,
        appendThreshold: 2
      }).state
    } catch {
      cancelRegion('geometry', false, 'rejected')
      return true
    }
    if (next.screenPoints.length > item.policy.limits.maxPoints) {
      cancelRegion('point-budget', false, 'rejected')
      return true
    }
    item.state = next
    emitRegion({
      regionId: item.id,
      phase: 'updated',
      state: next,
      viewport: item.data.viewport,
      selectionOutcome: 'none'
    })
    return true
  }
  const captureRegion = (
    settings: ResolvedRegionSelectionPolicy,
    includeOffscreen: boolean
  ) =>
    host.captureRegionSelection?.({
      limits: settings.limits,
      includeNodeBounds: settings.nodeMatch !== 'center',
      nodeBounds: settings.nodeBounds,
      includeOffscreen
    })
  const watchRegion = (item: NonNullable<typeof region>) => {
    item.off = item.context.onInvalidated((reason) => {
      if (region === item) cancelRegion(reason)
    })
  }

  const finishRegion = (input: GraphPointerInput) => {
    const item = region
    if (!item) return false
    gesture.endMotion()
    moveRegion(input)
    if (region !== item || !item.context.isCurrent()) return true
    const first = item.state.startScreenPoint!
    if (
      !item.state.screenPoints.some(
        (point) =>
          Math.hypot(point.x - first.x, point.y - first.y) >
          dragThreshold(policy(), input)
      )
    ) {
      const { activation, operation } = item.policy
      cancelRegion('below-threshold')
      if (activation === 'background')
        gesture.click(input, operation !== 'replace')
      return true
    }
    let hits: ReturnType<typeof queryRegionSelection>,
      selection: GraphRegionSelection,
      changed: boolean
    try {
      hits = queryRegionSelection(item.state, item.data, item.policy)
      const skips = skippedItems.get(host)?.and()
      if (skips)
        hits = {
          ...hits,
          nodeIds: hits.nodeIds.filter((id) => !skips('node', String(id))),
          edgeIds: hits.edgeIds.filter((id) => !skips('edge', String(id)))
        }
      const composed = applyRegionSelection(
        item.data.selection,
        hits,
        item.policy
      )
      selection = composed.state
      changed = composed.changed
    } catch (error) {
      if (error instanceof RegionSelectionError) {
        cancelRegion(error.code, false, 'rejected')
        return true
      }
      throw error
    }
    const controlledValue =
      typeof options.selectionControlled === 'function'
        ? options.selectionControlled()
        : (options.selectionControlled ??
          options.onSelectionChange !== undefined)
    if (
      typeof controlledValue !== 'boolean' ||
      (controlledValue && !options.onSelectionChange)
    )
      throw new TypeError('Invalid controlled region selection policy.')
    if (region !== item || !item.context.isCurrent()) return true
    const base = changed ? item.context.prepareProposal(item.id) : null
    const expectedPolicy = regionPolicyKey(item.policy)
    const proposal = base
      ? guardRegionPolicy(item.context, base, () => {
          const settings = policy()
          return !gesture.isDisposed() && isSamePolicy(settings, expectedPolicy)
        })
      : null
    if (changed && !proposal) {
      cancelRegion('owner-changed')
      return true
    }
    const trackedPointer = pointers.get(input.pointerId)
    item.off()
    region = null
    const pending = proposal
      ? installPendingRegion(item.context, proposal, selection, item.id)
      : null
    if (!changed) item.context.end('unchanged')
    if (
      gesture.revision() === item.id &&
      pointers.get(input.pointerId) === trackedPointer
    ) {
      pointers.delete(input.pointerId)
      gesture.endPress()
      gesture.clearTimer()
      options.onCapture?.(input.pointerId, false)
    }
    if (gesture.revision() !== item.id) {
      pending?.context.end('superseded')
      emitRegion({
        regionId: item.id,
        phase: 'cancelled',
        reason: 'superseded',
        selectionOutcome: 'none'
      })
      return true
    }
    if (!changed) {
      emitRegion({
        regionId: item.id,
        phase: 'unchanged',
        selectionOutcome: 'none',
        nodeHits: hits.nodeIds.length,
        edgeHits: hits.edgeIds.length,
        checks: hits.checks
      })
      return true
    }
    let outcome: GraphRegionEvent['selectionOutcome'] = 'none',
      failed = false,
      cause: unknown
    try {
      if (!proposal!.isCurrent())
        throw new RegionSelectionError(
          'owner-changed',
          'Region owner changed before proposal.'
        )
      if (options.onSelectionChange) {
        outcome = 'proposed'
        options.onSelectionChange(selection, proposal!)
      }
      if (
        !controlledValue &&
        !sameSelection(host.getInteractionState(), selection)
      ) {
        if (!proposal!.isCurrent())
          throw new RegionSelectionError(
            'owner-changed',
            'Region owner changed before selection publication.'
          )
        outcome = 'unknown'
        host.setInteractionState({
          ...host.getInteractionState(),
          ...selection
        })
      }
      if (
        !controlledValue &&
        sameSelection(host.getInteractionState(), selection)
      )
        outcome = 'applied'
    } catch (error) {
      failed = true
      cause = error
      try {
        if (sameSelection(host.getInteractionState(), selection))
          outcome = 'applied'
      } catch {
        /* A destroyed host cannot prove whether its setter published. */
      }
    }
    if (pending && controlledValue && !failed) pending.publishing = false
    if ((!controlledValue || failed) && pendingRegion === pending) {
      try {
        invalidatePendingRegion(failed ? 'callback-error' : 'completed')
      } catch (error) {
        if (failed)
          cause = new AggregateError(
            [cause, error],
            'Region proposal and cleanup failed.'
          )
        else {
          failed = true
          cause = error
        }
      }
    }
    try {
      emitRegion({
        regionId: item.id,
        phase: failed
          ? 'rejected'
          : controlledValue
            ? 'proposed'
            : outcome === 'applied'
              ? 'applied'
              : 'cancelled',
        reason: failed
          ? cause instanceof RegionSelectionError
            ? cause.code
            : 'callback-error'
          : undefined,
        proposal: proposal!,
        selection,
        proposalSent: options.onSelectionChange !== undefined,
        selectionOutcome: outcome,
        nodeHits: hits.nodeIds.length,
        edgeHits: hits.edgeIds.length,
        checks: hits.checks
      })
    } catch (error) {
      if (failed)
        throw new AggregateError(
          [cause, error],
          'Region proposal and terminal observer failed.'
        )
      throw error
    }
    if (failed) throw cause
    return true
  }

  return {
    get active() {
      return region !== null
    },
    get pendingOwner() {
      return pendingRegion?.owner
    },
    begin: beginRegion,
    pointerMove(input, p) {
      const item = region
      if (!item) return false
      if (
        !gesture.canTouch(input, p) ||
        !isSamePolicy(p, regionPolicyKey(item.policy))
      ) {
        cancelRegion('policy-changed')
        return true
      }
      pointers.set(input.pointerId, input)
      gesture.autoPan(input.point, item.cameraTracked ? p.edgeAutoPan : false)
      return moveRegion(input)
    },
    finish: finishRegion,
    cancel: cancelRegion,
    cancelAll(reason) {
      const owned = region,
        pending = pendingRegion,
        errors: unknown[] = []
      for (const action of [
        gesture.endMotion,
        () => {
          if (pendingRegion === pending) invalidatePendingRegion(reason)
        },
        () => {
          if (region === owned) cancelRegion(reason)
        }
      ])
        try {
          action()
        } catch (error) {
          errors.push(error)
        }
      if (errors.length)
        throw new AggregateError(errors, 'Region input cleanup failed.')
    },
    invalidatePending: invalidatePendingRegion,
    beforeCamera() {
      const item = region
      if (!item?.context.isCurrent()) return undefined
      item.off()
      return (input) => {
        if (region !== item) return true
        const captured = captureRegion(item.policy, item.cameraTracked)
        const data = captured?.ok ? captured.context.getData() : null
        if (!captured?.ok || !data) {
          cancelRegion('camera-changed')
          return false
        }
        item.context = captured.context
        item.state = reprojectLasso(
          item.state,
          item.data.viewport,
          data.viewport
        )
        item.data = data
        watchRegion(item)
        if (region === item) moveRegion(input)
        return true
      }
    }
  }
}
