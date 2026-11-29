import type { Unsubscribe } from '@graphspotlight/core'
import type {
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleListener,
  GraphEngineLifecycleObserverErrorHandler
} from './lifecycle.js'

interface LifecycleEventHost {
  readonly destroyed: boolean
  readonly lifecycleObserverErrorHandler?: GraphEngineLifecycleObserverErrorHandler
  readonly publishingLayoutRun: object | null
  readonly terminatingLayoutDepth: number
  readonly engine: { snapshot(): { readonly version: number } }
}

interface QueuedLifecycleEvent {
  readonly event: GraphEngineLifecycleEvent
  readonly deliverAfterDestroy: boolean
}

export class LifecycleEventDispatcher {
  private readonly listenersByType = new Map<
    GraphEngineLifecycleEvent['type'],
    Map<GraphEngineLifecycleListener, Unsubscribe>
  >()

  private readonly anyListeners = new Map<
    GraphEngineLifecycleListener,
    Unsubscribe
  >()

  private readonly queue: QueuedLifecycleEvent[] = []
  private dispatchingEvents = false
  private destroyPending = false
  private destroyFinished = false

  constructor(private readonly host: LifecycleEventHost) {}

  get dispatching(): boolean {
    return this.dispatchingEvents
  }

  on<TType extends GraphEngineLifecycleEvent['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEngineLifecycleEvent, { type: TType }>
    ) => void
  ): Unsubscribe {
    assertActive(this.host)
    const listeners = this.listenersByType.get(type) ?? new Map()
    const listener = handler as GraphEngineLifecycleListener
    this.listenersByType.set(type, listeners)
    return subscribeLifecycle(listeners, listener, () => {
      if (listeners.size === 0) this.listenersByType.delete(type)
    })
  }

  onAny(handler: GraphEngineLifecycleListener): Unsubscribe {
    assertActive(this.host)
    return subscribeLifecycle(this.anyListeners, handler)
  }

  emit(event: GraphEngineLifecycleEvent): void {
    this.queue.push({
      event: Object.freeze(event),
      deliverAfterDestroy: this.host.destroyed
    })
    if (this.dispatchingEvents) {
      return
    }

    this.dispatchingEvents = true
    try {
      while (this.queue.length > 0) {
        const queued = this.queue.shift()
        if (queued === undefined) {
          break
        }
        const listeners = this.listenersByType.get(queued.event.type)

        for (const listener of [
          ...(listeners?.keys() ?? []),
          ...this.anyListeners.keys()
        ]) {
          try {
            listener(queued.event)
          } catch (error) {
            this.reportObserverError(error, queued.event)
          }

          if (this.destroyFinished && !queued.deliverAfterDestroy) {
            break
          }
        }

        if (queued.event.type === 'engine:destroyed') {
          for (const subscriptions of this.listenersByType.values()) {
            for (const unsubscribe of subscriptions.values()) unsubscribe()
          }
          for (const unsubscribe of this.anyListeners.values()) unsubscribe()
          this.listenersByType.clear()
          this.anyListeners.clear()
          this.queue.length = 0
          break
        }
      }
    } finally {
      this.dispatchingEvents = false
      this.finishPendingDestroy()
    }
  }

  reportObserverError(error: unknown, event: GraphEngineLifecycleEvent): void {
    if (this.host.lifecycleObserverErrorHandler !== undefined) {
      try {
        this.host.lifecycleObserverErrorHandler(error, event)
        return
      } catch (observerErrorHandlerError) {
        reportUnhandledLifecycleObserverError(observerErrorHandlerError)
        return
      }
    }

    reportUnhandledLifecycleObserverError(error)
  }

  notifyDestroy(): void {
    if (this.layoutTerminalPending()) {
      this.destroyPending = true
    } else {
      this.finishDestroy()
    }
  }

  finishPendingDestroy(): void {
    if (
      !this.destroyPending ||
      this.layoutTerminalPending() ||
      this.dispatchingEvents
    ) {
      return
    }

    this.destroyPending = false
    this.finishDestroy()
  }

  private layoutTerminalPending(): boolean {
    return (
      this.host.publishingLayoutRun !== null ||
      this.host.terminatingLayoutDepth > 0
    )
  }

  private finishDestroy(): void {
    this.destroyFinished = true
    this.emit({
      type: 'engine:destroyed',
      snapshotVersion: this.host.engine.snapshot().version
    })
  }
}

export function assertActive(runtime: { readonly destroyed: boolean }): void {
  if (runtime.destroyed) {
    throw new Error('GraphEngine has been destroyed.')
  }
}

export function emitLifecycle(
  runtime: { readonly lifecycleEvents: LifecycleEventDispatcher },
  event: GraphEngineLifecycleEvent
): void {
  runtime.lifecycleEvents.emit(event)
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

export function unsubscribeOnce(cleanup: Unsubscribe | undefined): Unsubscribe {
  return () => {
    const pending = cleanup
    cleanup = undefined
    pending?.()
  }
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
