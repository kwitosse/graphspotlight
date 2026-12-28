import type { GraphId, NodePositionUpdate } from '@graphspotlight/core'
import type { GraphHiddenItems } from './hidden-items.js'
import type { GraphViewIdentity, GraphViewRefreshReason } from './view.js'
import type {
  GraphSimulationProgress,
  GraphSimulationResult
} from './simulation.js'

export type GraphEngineSimulationEvent =
  | {
      readonly type: 'simulation:started'
      readonly runId: number
      readonly simulationName: string
      readonly snapshotVersion: number
    }
  | {
      readonly type: 'simulation:progress'
      readonly runId: number
      readonly simulationName: string
      readonly snapshotVersion: number
      readonly progress: GraphSimulationProgress
    }
  | {
      readonly type: 'simulation:terminal'
      readonly runId: number
      readonly simulationName: string
      readonly snapshotVersion: number
      readonly result: GraphSimulationResult
    }

/** Why the engine requested a render. */
export type GraphEngineRenderReason =
  | 'mount'
  | 'graph'
  | 'viewport'
  | 'resize'
  | 'interaction'
  | 'layout'
  | 'view'
  | 'manual'
  | 'renderer-frame'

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
  readonly reason: 'graph-changed' | 'view-changed' | 'geometry-changed'
}

export interface GraphEngineLayoutCancelledEvent extends GraphEngineLayoutEventBase {
  readonly type: 'layout:cancelled'
  readonly reason: 'superseded' | 'destroyed' | 'cancelled'
}

export interface GraphEngineLayoutErrorEvent extends GraphEngineLayoutEventBase {
  readonly type: 'layout:error'
  readonly error: unknown
}

export interface GraphEngineDestroyedEvent {
  readonly type: 'engine:destroyed'
  readonly snapshotVersion: number
}

export interface GraphEngineViewChangedEvent {
  readonly type: 'view:changed'
  readonly reason: GraphViewRefreshReason
  readonly sourceVersion: number
  readonly view?: GraphViewIdentity
  readonly nodeCount: number
  readonly edgeCount: number
}

export interface GraphEngineViewErrorEvent {
  readonly type: 'view:error'
  readonly reason: GraphViewRefreshReason
  readonly attemptedSourceVersion: number
  readonly lastCommittedSourceVersion: number
  readonly error: unknown
}

/** Someone or the application pinned or unpinned nodes. */
export interface GraphEnginePinsChangedEvent {
  readonly type: 'pins:changed'
  readonly snapshotVersion: number
  /** All nodes that are pinned now. */
  readonly pinnedNodeIds: readonly GraphId[]
}

/**
 * A person has moved nodes with the pointer, a key or the control panel. After a
 * cancelled drag too, unless the nodes went back. A layout that arranges only
 * some nodes, with `nodeIds`, reports them as well.
 */
export interface GraphEngineNodesMovedEvent {
  readonly type: 'nodes:moved'
  readonly snapshotVersion: number
  /** Where the nodes were before. */
  readonly from: readonly NodePositionUpdate[]
}

/** Someone or the application hid items or showed them again. */
export interface GraphEngineHiddenChangedEvent {
  readonly type: 'hidden:changed'
  readonly snapshotVersion: number
  /** Everything that is hidden now. */
  readonly hiddenItems: GraphHiddenItems
}

/** Engine work events, intentionally separate from core graph mutations. */
export type GraphEngineLifecycleEvent =
  | GraphEngineSimulationEvent
  | GraphEngineRenderScheduledEvent
  | GraphEngineRenderBeforeEvent
  | GraphEngineRenderAfterEvent
  | GraphEngineRenderErrorEvent
  | GraphEngineLayoutStartedEvent
  | GraphEngineLayoutCompletedEvent
  | GraphEngineLayoutStaleEvent
  | GraphEngineLayoutCancelledEvent
  | GraphEngineLayoutErrorEvent
  | GraphEngineViewChangedEvent
  | GraphEngineViewErrorEvent
  | GraphEngineHiddenChangedEvent
  | GraphEnginePinsChangedEvent
  | GraphEngineNodesMovedEvent
  | GraphEngineDestroyedEvent

export type GraphEngineLifecycleEventType = GraphEngineLifecycleEvent['type']

export type GraphEngineLifecycleListener = (
  event: GraphEngineLifecycleEvent
) => void

export type GraphEngineLifecycleObserverErrorHandler = (
  error: unknown,
  event: GraphEngineLifecycleEvent
) => void
