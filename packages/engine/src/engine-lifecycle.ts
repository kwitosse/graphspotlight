import { warnFlatHost } from './setup-warnings.js'
import type { EngineState } from './engine-state.js'
import { assertActive, unsubscribeOnce } from './engine-lifecycle-events.js'
import {
  resizeRenderer,
  prepareFirstPicture,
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

export interface EngineMount {
  readonly container: HTMLElement
  observer: GraphEngineResizeObserver | null
  registeringObserver: boolean
  observing: boolean
}

export function mount<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  container: HTMLElement
): void {
  assertActive(runtime)

  if (runtime.mounted) {
    runtime.engine.unmount()
    if (runtime.destroyed || runtime.mountOwner !== null) return
  }
  const owner: EngineMount = {
    container,
    observer: null,
    registeringObserver: false,
    observing: false
  }
  runtime.mountOwner = owner
  runtime.regionBlocked = false

  try {
    runtime.renderer?.mount(container)
  } catch (error) {
    if (runtime.mountOwner === owner) runtime.mountOwner = null
    throw error
  }
  if (runtime.mountOwner !== owner) {
    if (!runtime.destroyed && runtime.mountOwner === null)
      runtime.renderer?.unmount()
    return
  }
  runtime.mounted = true
  const size = measureContainer(container) ?? runtime.viewport
  if (runtime.mountOwner !== owner) return
  resizeRenderer(runtime, size)
  if (runtime.mountOwner !== owner) return
  observeContainer(runtime, owner, container)
  if (runtime.mountOwner !== owner) return
  scheduleRenderIfMounted(runtime, 'mount')
  void prepareFirstPicture(runtime)
  warnFlatHost(runtime, container)
}

export function unmount<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.regionBlocked = true
  const wasMounted = runtime.mounted
  const owner = runtime.mountOwner
  runtime.mountOwner = null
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
  runtime.lastDrawn = null
  runtime.heldPlaces = null
  if (!wasMounted) {
    if (errors.length)
      throw new AggregateError(errors, 'Engine unmount cleanup failed.')
    return
  }

  for (const cleanup of [
    () => {
      if (runtime.mountOwner === null) cancelPendingRender(runtime)
    },
    () => disconnectResizeObserver(runtime, owner),
    () => {
      if (runtime.mountOwner === null) runtime.renderer?.unmount()
    }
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
  runtime.lastDrawn = null
  runtime.heldPlaces = null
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
  const owner = runtime.mountOwner
  runtime.mountOwner = null
  runtime.mounted = false
  try {
    cancelPendingRender(runtime)
  } catch (error) {
    errors.push(error)
  }
  runtime.deferredRenderReasons.clear()
  try {
    disconnectResizeObserver(runtime, owner)
  } catch (error) {
    errors.push(error)
  }
  if (wasMounted || owner !== null) {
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
  runtime.syntheticInteractionMembership = new Map()
  runtime.styleEvaluation = null
  runtime.nodeMeasurements.clear()
  runtime.fittedNodes.clear()
  runtime.styleRules = normalizeStyleRules({})
  runtime.layoutArtifacts = EMPTY_LAYOUT_ARTIFACTS
  runtime.routesCheckedFor = null
  runtime.routedFor = null
  runtime.reroutes = null
  runtime.shownArtifacts = null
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

function observeContainer<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  owner: EngineMount,
  container: HTMLElement
): void {
  if (runtime.resizeObserverFactory === null) return
  owner.observing = true
  owner.registeringObserver = true
  const isCurrent = () =>
    runtime.mountOwner === owner &&
    owner.observing &&
    runtime.mounted &&
    !runtime.destroyed
  try {
    owner.observer = runtime.resizeObserverFactory((size) => {
      // Mounting measures whole pixels, the observer fractions of them. The
      // difference is no resize and must not move the camera.
      const { width, height } = runtime.viewport
      if (
        isCurrent() &&
        (Math.abs(size.width - width) >= 1 ||
          Math.abs(size.height - height) >= 1)
      )
        resizeToContainer(runtime, container, size, isCurrent)
    })
    if (isCurrent()) owner.observer?.observe(container)
  } catch (error) {
    owner.registeringObserver = false
    try {
      disconnectResizeObserver(runtime, owner)
    } catch {
      // Keep the original registration error if cleanup also fails.
    }
    throw error
  }
  owner.registeringObserver = false
  if (!isCurrent() || owner.observer === null)
    disconnectResizeObserver(runtime, owner)
}

function resizeToContainer<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  container: HTMLElement,
  size: ViewportSize,
  isCurrent: () => boolean
): void {
  const beforeWidth = container.clientWidth
  const beforeHeight = container.clientHeight
  if (!isCurrent()) return
  runtime.engine.resize(size)
  if (!isCurrent()) return

  const grownWidth = container.clientWidth - beforeWidth
  const grownHeight = container.clientHeight - beforeHeight
  if (!(grownWidth > 0.5) && !(grownHeight > 0.5)) return

  const fitted = {
    width: grownWidth > 0.5 ? size.width - grownWidth : size.width,
    height: grownHeight > 0.5 ? size.height - grownHeight : size.height
  }
  if (isCurrent() && isUsableViewportSize(fitted)) runtime.engine.resize(fitted)
}

function disconnectResizeObserver<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  owner: EngineMount | null
): void {
  if (owner === null) return
  owner.observing = false
  // Registration can still add its observation after a reentrant teardown.
  // Let the registering call release it as soon as it returns.
  if (owner.registeringObserver) return
  const observer = owner.observer
  owner.observer = null
  if (observer !== runtime.mountOwner?.observer) observer?.disconnect()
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

/** The size the host gives the drawing, or null while it has none. */
export function measureContainer(container: HTMLElement): ViewportSize | null {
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

  return null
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
