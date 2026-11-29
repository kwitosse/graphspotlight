import type { EngineState } from './engine-state.js'
import {
  resizeRenderer,
  scheduleRenderIfMounted,
  cancelPendingRender
} from './engine-rendering.js'
import { invalidateRegion } from './engine-position-work.js'
import {
  cancelLayoutPreviews,
  cancelActiveLayoutRuns
} from './engine-layout.js'
import { normalizeStyleRules } from './style-rules.js'
import { EMPTY_LAYOUT_ARTIFACTS } from './layout-artifacts.js'
import type {
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleListener
} from './lifecycle.js'
import type { Unsubscribe } from '@graphspotlight/core'
import type { ViewportSize, ViewportState } from '@graphspotlight/renderer'
import type { GraphEngineResizeObserver } from './engine-options.js'
import { RenderRecordCache } from './render-record-cache.js'

export function mount<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  container: HTMLElement
): void {
  assertActive(runtime)

  if (runtime.mounted) {
    runtime.engine.unmount()
  }
  runtime.regionBlocked = false

  runtime.renderer?.mount(container)
  runtime.mounted = true
  resizeRenderer(runtime, readContainerSize(container, runtime.viewport))
  observeContainer(runtime, container)
  scheduleRenderIfMounted(runtime, 'mount')
}

export function unmount<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.regionBlocked = true
  const wasMounted = runtime.mounted
  runtime.mounted = false
  runtime.nodeDragSequence++
  const errors: unknown[] = []
  try {
    invalidateRegion(runtime, 'unmounted')
  } catch (error) {
    errors.push(error)
  }
  try {
    runtime.nodeDragGroup?.end('unmounted')
  } catch (error) {
    errors.push(error)
  }
  cancelLayoutPreviews(runtime, 'cancelled')
  runtime.simulation?.cancel('unmounted')
  runtime.animation?.cancel()
  if (!wasMounted) {
    if (errors.length)
      throw new AggregateError(errors, 'Engine unmount cleanup failed.')
    return
  }

  for (const cleanup of [
    () => cancelPendingRender(runtime),
    () => disconnectResizeObserver(runtime),
    () => runtime.renderer?.unmount()
  ])
    try {
      cleanup()
    } catch (error) {
      errors.push(error)
    }
  if (errors.length)
    throw new AggregateError(errors, 'Engine unmount cleanup failed.')
}

export function destroy<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  if (runtime.destroyed) {
    return
  }

  runtime.regionBlocked = true
  const errors: unknown[] = []
  try {
    invalidateRegion(runtime, 'destroyed')
  } catch (error) {
    errors.push(error)
  }
  try {
    runtime.nodeDragGroup?.end('destroyed')
  } catch (error) {
    errors.push(error)
  }
  if (runtime.destroyed) {
    if (errors.length)
      throw new AggregateError(errors, 'Engine destroy cleanup failed.')
    return
  }
  runtime.destroyed = true
  runtime.simulation?.cancel('destroyed')
  runtime.animation?.cancel()
  runtime.motionOwners.clear()
  cancelActiveLayoutRuns(runtime, 'destroyed')
  runtime.layoutGeometry = null
  runtime.layoutGeometryGeneration += 1

  for (const cleanup of [...runtime.cleanups]) {
    try {
      cleanup()
    } catch (error) {
      errors.push(error)
    }
  }
  runtime.cleanups.clear()

  const wasMounted = runtime.mounted
  runtime.mounted = false
  try {
    cancelPendingRender(runtime)
  } catch (error) {
    errors.push(error)
  }
  runtime.deferredRenderReasons.clear()
  try {
    disconnectResizeObserver(runtime)
  } catch (error) {
    errors.push(error)
  }
  if (wasMounted) {
    try {
      runtime.renderer?.unmount()
    } catch (error) {
      errors.push(error)
    }
  }
  try {
    runtime.renderer?.destroy?.()
  } catch (error) {
    errors.push(error)
  }
  try {
    runtime.renderer?.setInvalidationHandler?.(null)
  } catch (error) {
    errors.push(error)
  }
  runtime.viewRuntime.destroy()
  runtime.syntheticInteractionMembership = new Map<string, string>()
  runtime.styleEvaluation = null
  runtime.nodeMeasurements.clear()
  runtime.styleRules = normalizeStyleRules({})
  runtime.layoutArtifacts = EMPTY_LAYOUT_ARTIFACTS
  runtime.layoutGeometry = null
  runtime.renderSnapshotCache = null
  runtime.renderRecords = new RenderRecordCache()

  if (
    runtime.publishingLayoutRun !== null ||
    runtime.terminatingLayoutDepth > 0
  ) {
    runtime.destroyLifecyclePending = true
  } else {
    finishDestroyLifecycle(runtime)
  }

  throwDestroyErrors(errors)
}

export function onLifecycle<
  NodeData,
  EdgeData,
  TType extends GraphEngineLifecycleEvent['type']
>(
  runtime: EngineState<NodeData, EdgeData>,
  type: TType,
  handler: (event: Extract<GraphEngineLifecycleEvent, { type: TType }>) => void
): Unsubscribe {
  assertActive(runtime)
  const listeners = runtime.lifecycleListenersByType.get(type) ?? new Map()
  const listener = handler as GraphEngineLifecycleListener
  runtime.lifecycleListenersByType.set(type, listeners)
  return subscribeLifecycle(listeners, listener, () => {
    if (listeners.size === 0) runtime.lifecycleListenersByType.delete(type)
  })
}

export function onAnyLifecycle<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  handler: GraphEngineLifecycleListener
): Unsubscribe {
  assertActive(runtime)
  return subscribeLifecycle(runtime.anyLifecycleListeners, handler)
}

export function trackCleanup<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  cleanup: Unsubscribe
): Unsubscribe {
  const unsubscribe = unsubscribeOnce(() => {
    runtime.cleanups.delete(unsubscribe)
    cleanup()
  })
  runtime.cleanups.add(unsubscribe)
  return unsubscribe
}

export function assertActive<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  if (runtime.destroyed) {
    throw new Error('GraphEngine has been destroyed.')
  }
}

export function emitLifecycle<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  event: GraphEngineLifecycleEvent
): void {
  const frozenEvent = Object.freeze(event) as GraphEngineLifecycleEvent
  runtime.lifecycleEventQueue.push({
    event: frozenEvent,
    deliverAfterDestroy: runtime.destroyed
  })
  if (runtime.dispatchingLifecycle) {
    return
  }

  runtime.dispatchingLifecycle = true
  try {
    while (runtime.lifecycleEventQueue.length > 0) {
      const queued = runtime.lifecycleEventQueue.shift()
      if (queued === undefined) {
        break
      }
      const listeners = runtime.lifecycleListenersByType.get(queued.event.type)

      for (const listener of [
        ...(listeners?.keys() ?? []),
        ...runtime.anyLifecycleListeners.keys()
      ]) {
        try {
          listener(queued.event)
        } catch (error) {
          reportLifecycleObserverError(runtime, error, queued.event)
        }

        if (runtime.destroyLifecycleFinished && !queued.deliverAfterDestroy) {
          break
        }
      }

      if (queued.event.type === 'engine:destroyed') {
        for (const subscriptions of runtime.lifecycleListenersByType.values()) {
          for (const unsubscribe of subscriptions.values()) unsubscribe()
        }
        for (const unsubscribe of runtime.anyLifecycleListeners.values())
          unsubscribe()
        runtime.lifecycleListenersByType.clear()
        runtime.anyLifecycleListeners.clear()
        runtime.lifecycleEventQueue.length = 0
        break
      }
    }
  } finally {
    runtime.dispatchingLifecycle = false
    finishPendingDestroyLifecycle(runtime)
  }
}

export function reportLifecycleObserverError<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  error: unknown,
  event: GraphEngineLifecycleEvent
): void {
  if (runtime.lifecycleObserverErrorHandler !== undefined) {
    try {
      runtime.lifecycleObserverErrorHandler(error, event)
      return
    } catch (observerErrorHandlerError) {
      reportUnhandledLifecycleObserverError(observerErrorHandlerError)
      return
    }
  }

  reportUnhandledLifecycleObserverError(error)
}

export function finishPendingDestroyLifecycle<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  if (
    !runtime.destroyLifecyclePending ||
    runtime.publishingLayoutRun !== null ||
    runtime.terminatingLayoutDepth > 0 ||
    runtime.dispatchingLifecycle
  ) {
    return
  }

  runtime.destroyLifecyclePending = false
  finishDestroyLifecycle(runtime)
}

export function finishDestroyLifecycle<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.destroyLifecycleFinished = true
  emitLifecycle(runtime, {
    type: 'engine:destroyed',
    snapshotVersion: runtime.engine.snapshot().version
  })
}

export function observeContainer<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  container: HTMLElement
): void {
  disconnectResizeObserver(runtime)

  const observer = runtime.resizeObserverFactory?.((size) => {
    if (runtime.destroyed || !runtime.mounted) {
      return
    }

    resizeToContainer(runtime, container, size)
  })

  if (observer === null || observer === undefined) {
    return
  }

  observer.observe(container)
  runtime.resizeObserver = observer
}

export function resizeToContainer<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  container: HTMLElement,
  size: ViewportSize
): void {
  const beforeWidth = container.clientWidth
  const beforeHeight = container.clientHeight
  runtime.engine.resize(size)
  if (runtime.destroyed || !runtime.mounted) return

  const grownWidth = container.clientWidth - beforeWidth
  const grownHeight = container.clientHeight - beforeHeight
  if (!(grownWidth > 0.5) && !(grownHeight > 0.5)) return

  const fitted = {
    width: grownWidth > 0.5 ? size.width - grownWidth : size.width,
    height: grownHeight > 0.5 ? size.height - grownHeight : size.height
  }
  if (isUsableViewportSize(fitted)) runtime.engine.resize(fitted)
}

export function disconnectResizeObserver<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  const observer = runtime.resizeObserver
  runtime.resizeObserver = null
  observer?.disconnect()
}

export interface QueuedLifecycleEvent {
  readonly event: GraphEngineLifecycleEvent
  readonly deliverAfterDestroy: boolean
}

function subscribeLifecycle(
  listeners: Map<GraphEngineLifecycleListener, Unsubscribe>,
  listener: GraphEngineLifecycleListener,
  prune?: () => void
): Unsubscribe {
  const existing = listeners.get(listener)
  if (existing !== undefined) return existing
  const unsubscribe = unsubscribeOnce(() => {
    listeners.delete(listener)
    prune?.()
  })
  listeners.set(listener, unsubscribe)
  return unsubscribe
}

function unsubscribeOnce(cleanup: Unsubscribe | undefined): Unsubscribe {
  return () => {
    const pending = cleanup
    cleanup = undefined
    pending?.()
  }
}

export function createDefaultResizeObserver(
  callback: (size: ViewportSize) => void
): GraphEngineResizeObserver | null {
  if (typeof globalThis.ResizeObserver !== 'function') {
    return null
  }

  return new globalThis.ResizeObserver((entries) => {
    const entry = entries[0]

    if (entry === undefined || !isUsableViewportSize(entry.contentRect)) {
      return
    }

    callback({
      width: entry.contentRect.width,
      height: entry.contentRect.height
    })
  })
}

function readContainerSize(
  container: HTMLElement,
  fallback: ViewportSize
): ViewportSize {
  const clientSize = {
    width: container.clientWidth,
    height: container.clientHeight
  }

  if (isUsableViewportSize(clientSize)) {
    return clientSize
  }

  const bounds = container.getBoundingClientRect?.()

  if (bounds !== undefined && isUsableViewportSize(bounds)) {
    return {
      width: bounds.width,
      height: bounds.height
    }
  }

  return {
    width: fallback.width,
    height: fallback.height
  }
}

function isUsableViewportSize(size: ViewportSize): boolean {
  return (
    Number.isFinite(size.width) &&
    Number.isFinite(size.height) &&
    size.width > 0 &&
    size.height > 0
  )
}

export function hasViewportSizeChanged(
  previousViewport: ViewportState,
  nextViewport: ViewportState
): boolean {
  return (
    previousViewport.width !== nextViewport.width ||
    previousViewport.height !== nextViewport.height
  )
}

function reportUnhandledLifecycleObserverError(error: unknown): void {
  const reporter = (
    globalThis as typeof globalThis & {
      reportError?: (reportedError: unknown) => void
    }
  ).reportError

  if (typeof reporter === 'function') {
    reporter.call(globalThis, error)
    return
  }

  queueMicrotask(() => {
    throw error
  })
}

function throwDestroyErrors(errors: readonly unknown[]): void {
  if (errors.length === 1) {
    throw errors[0]
  }
  if (errors.length > 1) {
    throw new AggregateError(errors, 'GraphEngine destroy failed.')
  }
}
