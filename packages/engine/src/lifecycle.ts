/** Why the engine requested a render. */
export type GraphEngineRenderReason =
  | 'mount'
  | 'graph'
  | 'viewport'
  | 'resize'
  | 'interaction'
  | 'layout'
  | 'manual'

export type GraphEngineRenderMode = 'scheduled' | 'immediate'

export interface GraphEngineRenderScheduledEvent {
  readonly type: 'render:scheduled'
  readonly reason: GraphEngineRenderReason
  readonly snapshotVersion: number
}

interface GraphEngineRenderEventBase {
  readonly mode: GraphEngineRenderMode
  readonly reasons: readonly GraphEngineRenderReason[]
  readonly snapshotVersion: number
}

export interface GraphEngineRenderBeforeEvent extends GraphEngineRenderEventBase {
  readonly type: 'render:before'
}

export interface GraphEngineRenderAfterEvent extends GraphEngineRenderEventBase {
  readonly type: 'render:after'
}

export interface GraphEngineRenderErrorEvent extends GraphEngineRenderEventBase {
  readonly type: 'render:error'
  readonly error: unknown
}

interface GraphEngineLayoutEventBase {
  readonly runId: number
  readonly layoutName: string
  readonly snapshotVersion: number
}

export interface GraphEngineLayoutStartedEvent extends GraphEngineLayoutEventBase {
  readonly type: 'layout:started'
}

export interface GraphEngineLayoutCompletedEvent extends GraphEngineLayoutEventBase {
  readonly type: 'layout:completed'
  readonly appliedVersion: number
  readonly appliedNodeCount: number
}

export interface GraphEngineLayoutStaleEvent extends GraphEngineLayoutEventBase {
  readonly type: 'layout:stale'
  readonly currentVersion: number
  readonly reason: 'graph-changed' | 'geometry-changed'
}

export interface GraphEngineLayoutCancelledEvent extends GraphEngineLayoutEventBase {
  readonly type: 'layout:cancelled'
  readonly reason: 'superseded' | 'destroyed'
}

export interface GraphEngineLayoutErrorEvent extends GraphEngineLayoutEventBase {
  readonly type: 'layout:error'
  readonly error: unknown
}

export interface GraphEngineDestroyedEvent {
  readonly type: 'engine:destroyed'
  readonly snapshotVersion: number
}

/** Engine work events, intentionally separate from core graph mutations. */
export type GraphEngineLifecycleEvent =
  | GraphEngineRenderScheduledEvent
  | GraphEngineRenderBeforeEvent
  | GraphEngineRenderAfterEvent
  | GraphEngineRenderErrorEvent
  | GraphEngineLayoutStartedEvent
  | GraphEngineLayoutCompletedEvent
  | GraphEngineLayoutStaleEvent
  | GraphEngineLayoutCancelledEvent
  | GraphEngineLayoutErrorEvent
  | GraphEngineDestroyedEvent

export type GraphEngineLifecycleEventType = GraphEngineLifecycleEvent['type']

export type GraphEngineLifecycleListener = (
  event: GraphEngineLifecycleEvent
) => void

export type GraphEngineLifecycleObserverErrorHandler = (
  error: unknown,
  event: GraphEngineLifecycleEvent
) => void
