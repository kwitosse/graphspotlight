import type {
  GraphEvent,
  GraphSnapshot,
  Unsubscribe
} from '@graphspotlight/core'
import {
  createSpatialScene,
  validateSpatialBinding,
  type SpatialBinding,
  type SpatialScene
} from './scene.js'

/**
 * The read-only part of a Graphora `GraphStore` the spatial package needs.
 *
 * @experimental
 */
export interface SpatialGraphSource<NodeData = unknown, EdgeData = unknown> {
  snapshot(): GraphSnapshot<NodeData, EdgeData>
  getVersion(): number
  onAny(handler: (event: GraphEvent<NodeData, EdgeData>) => void): Unsubscribe
}

/** @experimental */
export interface SpatialSceneSource<NodeData = unknown> {
  /** Current scene; rebuilt lazily when the graph version or binding changed. */
  getScene(): SpatialScene
  getBinding(): SpatialBinding<NodeData>
  /** Replaces the binding. The graph itself is not touched. */
  setBinding(binding: SpatialBinding<NodeData>): void
  /** Called at most once per microtask after graph or binding changes. */
  subscribe(listener: (scene: SpatialScene) => void): Unsubscribe
  dispose(): void
  readonly disposed: boolean
}

/**
 * Keeps a spatial scene in sync with one canonical graph store. It only reads
 * the store; orbiting, rendering or picking never write positions back.
 *
 * @experimental
 */
export function createSpatialSceneSource<NodeData, EdgeData>(
  graph: SpatialGraphSource<NodeData, EdgeData>,
  initialBinding: SpatialBinding<NodeData>
): SpatialSceneSource<NodeData> {
  validateSpatialBinding(initialBinding as SpatialBinding<never>)
  let binding = initialBinding
  let cached: SpatialScene | null = null
  let cachedBinding: SpatialBinding<NodeData> | null = null
  let disposed = false
  let notifyQueued = false
  const listeners = new Set<(scene: SpatialScene) => void>()

  const getScene = (): SpatialScene => {
    if (
      cached === null ||
      cachedBinding !== binding ||
      cached.sourceVersion !== graph.getVersion()
    ) {
      cached = createSpatialScene(graph.snapshot(), binding)
      cachedBinding = binding
    }
    return cached
  }

  const queueNotify = () => {
    if (disposed || notifyQueued) return
    notifyQueued = true
    queueMicrotask(() => {
      notifyQueued = false
      if (disposed || listeners.size === 0) return
      const scene = getScene()
      for (const listener of [...listeners]) listener(scene)
    })
  }

  const unsubscribeGraph = graph.onAny(() => queueNotify())

  return {
    getScene() {
      if (disposed) throw new Error('This spatial scene source was disposed.')
      return getScene()
    },
    getBinding: () => binding,
    setBinding(next) {
      if (disposed) throw new Error('This spatial scene source was disposed.')
      validateSpatialBinding(next as SpatialBinding<never>)
      binding = next
      queueNotify()
    },
    subscribe(listener) {
      if (disposed) return () => undefined
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      unsubscribeGraph()
      listeners.clear()
      cached = null
    },
    get disposed() {
      return disposed
    }
  }
}
