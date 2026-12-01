import type { EngineState } from './engine-state.js'
import { assertActive, unsubscribeOnce } from './engine-lifecycle-events.js'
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
import type { Unsubscribe } from '@graphspotlight/core'
import type { ViewportSize } from '@graphspotlight/renderer'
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

  runtime.lifecycleEvents.notifyDestroy()

  throwDestroyErrors(errors)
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

  runtime.resizeObserver = observer
  try {
    observer.observe(container)
  } catch (error) {
    if (runtime.resizeObserver === observer) {
      try {
        disconnectResizeObserver(runtime)
      } catch {
        // Preserve the registration error when cleanup also fails.
      }
    }
    throw error
  }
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

function throwDestroyErrors(errors: readonly unknown[]): void {
  if (errors.length === 1) {
    throw errors[0]
  }
  if (errors.length > 1) {
    throw new AggregateError(errors, 'GraphEngine destroy failed.')
  }
}
