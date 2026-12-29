import type { GraphId } from '@graphspotlight/core'

import { emitLifecycle, assertActive } from './engine-lifecycle-events.js'
import { scheduleRenderIfMounted } from './engine-rendering.js'
import type { EngineState } from './engine-state.js'

/** The nodes that no layout moves. */
export class PinnedNodes {
  private readonly idByKey = new Map<string, GraphId>()
  private list: readonly GraphId[] = Object.freeze([])

  /** The same array until something changes. */
  get ids(): readonly GraphId[] {
    return this.list
  }

  has(key: string): boolean {
    return this.idByKey.has(key)
  }

  /** Returns false when these nodes are pinned already. */
  set(ids: readonly GraphId[]): boolean {
    const next = readIds(ids)
    if (
      next.size === this.idByKey.size &&
      [...next.keys()].every((key) => this.idByKey.has(key))
    )
      return false
    this.idByKey.clear()
    for (const [key, id] of next) this.idByKey.set(key, id)
    this.list = Object.freeze([...next.values()])
    return true
  }
}

function readIds(ids: readonly GraphId[]): Map<string, GraphId> {
  if (!Array.isArray(ids)) throw new TypeError('Pinned nodes must be an array.')
  const byKey = new Map<string, GraphId>()
  for (const id of ids) {
    if (
      typeof id !== 'string' &&
      (typeof id !== 'number' || !Number.isFinite(id))
    )
      throw new TypeError('Pinned node IDs must be strings or finite numbers.')
    if (!byKey.has(String(id))) byKey.set(String(id), id)
  }
  return byKey
}

export function setPinnedNodeIds<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  ids: readonly GraphId[]
): boolean {
  assertActive(runtime)
  if (!runtime.pins.set(ids)) return false
  runtime.renderSnapshotCache = null
  scheduleRenderIfMounted(runtime, 'manual')
  emitLifecycle(runtime, {
    type: 'pins:changed',
    snapshotVersion: runtime.engine.store.getVersion(),
    pinnedNodeIds: runtime.pins.ids
  })
  return true
}

export function changePins<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  ids: readonly GraphId[],
  pinned: boolean
): boolean {
  const changed = readIds(ids)
  const { pins } = runtime
  return setPinnedNodeIds(
    runtime,
    pinned
      ? [...pins.ids, ...changed.values()]
      : pins.ids.filter((id) => !changed.has(String(id)))
  )
}
