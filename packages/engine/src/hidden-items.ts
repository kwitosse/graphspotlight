import type { GraphId, GraphSnapshot } from '@graphspotlight/core'

import { assertActive, emitLifecycle } from './engine-lifecycle-events.js'
import type { EngineState } from './engine-state.js'
import { setControlFilters } from './engine-view.js'
import { groupMembers } from './grouped-view.js'

/** Nodes and edges by their IDs. */
export interface GraphItemIds {
  readonly nodeIds?: readonly GraphId[]
  readonly edgeIds?: readonly GraphId[]
}

/**
 * The items that were hidden on purpose. The edges of a hidden node are hidden
 * too, but not listed.
 */
export type GraphHiddenItems = Readonly<Required<GraphItemIds>>

type Ids = ReadonlyMap<string, GraphId>
interface HiddenSets {
  readonly nodes: Ids
  readonly edges: Ids
}

const SLOT = 'hidden'
const MAX_STEPS = 100
const NONE: HiddenSets = { nodes: new Map(), edges: new Map() }

export class HiddenItems {
  sets = NONE
  /** Filters are out of the way while a layout runs. */
  suspended = false
  private readonly past: HiddenSets[] = []
  private list = toList(NONE)

  /** The same object until something changes. */
  get current(): GraphHiddenItems {
    return this.list
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }

  replace(sets: HiddenSets): void {
    this.sets = sets
    this.list = toList(sets)
  }

  remember(sets: HiddenSets): void {
    this.past.push(sets)
    if (this.past.length > MAX_STEPS) this.past.shift()
  }

  takeStep(): HiddenSets | undefined {
    return this.past.pop()
  }

  forget(): void {
    this.past.length = 0
  }
}

function toList({ nodes, edges }: HiddenSets): GraphHiddenItems {
  return Object.freeze({
    nodeIds: Object.freeze([...nodes.values()]),
    edgeIds: Object.freeze([...edges.values()])
  })
}

function toIds(ids: readonly GraphId[] = []): Ids {
  if (!Array.isArray(ids))
    throw new TypeError('The IDs of hidden items must be arrays.')
  const byKey = new Map<string, GraphId>()
  for (const id of ids as readonly GraphId[]) {
    if (
      typeof id !== 'string' &&
      (typeof id !== 'number' || !Number.isFinite(id))
    )
      throw new TypeError('IDs of items must be strings or finite numbers.')
    if (!byKey.has(String(id))) byKey.set(String(id), id)
  }
  return byKey
}

const isEmpty = ({ nodes, edges }: HiddenSets) =>
  nodes.size === 0 && edges.size === 0
const isSame = (a: Ids, b: Ids) =>
  a.size === b.size && [...a.keys()].every((key) => b.has(key))

/** The items in the data. A closed group and a merged edge stand for several. */
function resolve<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  { nodeIds, edgeIds }: GraphItemIds,
  source: GraphSnapshot<NodeData, EdgeData>
): HiddenSets {
  const nodes = new Map(toIds(nodeIds))
  const edges = new Map(toIds(edgeIds))
  const { grouping } = runtime.viewRuntime.getConfiguration()
  const members = [...nodes.keys()].flatMap((key) => {
    const own = groupMembers(grouping, key)
    if (own) nodes.delete(key)
    return own ?? []
  })
  if (members.length > 0) {
    const inGroups = new Set(members)
    for (const { key, id } of source.nodes)
      if (inGroups.has(key)) nodes.set(key, id)
  }
  const state = runtime.viewRuntime.getState()
  const view =
    state.status === 'current' ? state.snapshot : state.lastCommittedSnapshot
  const merged = new Set<string>()
  if (edges.size > 0)
    for (const { kind, visibleKey, sourceEdgeKeys } of view.provenance.edges)
      if (kind !== 'source' && edges.delete(visibleKey))
        for (const key of sourceEdgeKeys) merged.add(key)
  if (merged.size > 0)
    for (const { key, id } of source.edges)
      if (merged.has(key)) edges.set(key, id)
  return { nodes, edges }
}

/** Layouts place the hidden items too, or they would jump when they return. */
function suspendDuringLayouts<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  if (runtime.suspendFilters.has(SLOT)) return
  const { hiddenItems } = runtime
  hiddenItems.suspended = runtime.activeLayoutRuns.size > 0
  const resume = () => {
    if (
      runtime.destroyed ||
      !hiddenItems.suspended ||
      runtime.activeLayoutRuns.size > 0
    )
      return
    hiddenItems.suspended = false
    apply(runtime)
  }
  runtime.suspendFilters.set(SLOT, () => {
    if (!hiddenItems.suspended) {
      hiddenItems.suspended = true
      if (runtime.viewRuntime.hasFiltersOf(SLOT))
        setControlFilters(runtime, SLOT, [])
    }
    globalThis.queueMicrotask(resume)
  })
  runtime.engine.onAnyLifecycle(({ type }) => {
    if (
      type === 'layout:completed' ||
      type === 'layout:stale' ||
      type === 'layout:cancelled' ||
      type === 'layout:error'
    )
      globalThis.queueMicrotask(resume)
  })
}

function apply<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  const { sets, suspended } = runtime.hiddenItems
  if (suspended) return
  if (isEmpty(sets) && !runtime.viewRuntime.hasFiltersOf(SLOT)) return
  const { nodes, edges } = sets
  const result = setControlFilters(
    runtime,
    SLOT,
    isEmpty(sets)
      ? []
      : [
          {
            id: 'graphspotlight-hidden-nodes',
            kind: 'node-filter',
            predicate: ({ key }) => !nodes.has(key)
          },
          {
            id: 'graphspotlight-hidden-edges',
            kind: 'edge-filter',
            predicate: ({ key }) => !edges.has(key)
          }
        ],
    true
  )
  if (!result.ok) throw result.error
}

function change<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  next: HiddenSets
): boolean {
  const { hiddenItems } = runtime
  const previous = hiddenItems.sets
  if (isSame(previous.nodes, next.nodes) && isSame(previous.edges, next.edges))
    return false
  suspendDuringLayouts(runtime)
  hiddenItems.replace(next)
  try {
    apply(runtime)
  } catch (error) {
    hiddenItems.replace(previous)
    throw error
  }
  return true
}

function report<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): true {
  emitLifecycle(runtime, {
    type: 'hidden:changed',
    snapshotVersion: runtime.engine.store.getVersion(),
    hiddenItems: runtime.hiddenItems.current
  })
  return true
}

/** Changes what is hidden as one step that can be undone. */
function step<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  next: HiddenSets
): boolean {
  const { hiddenItems } = runtime
  const previous = hiddenItems.sets
  if (!change(runtime, next)) return false
  hiddenItems.remember(previous)
  return report(runtime)
}

export function hideItems<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  items: GraphItemIds
): boolean {
  assertActive(runtime)
  const added = resolve(runtime, items, runtime.engine.store.snapshot())
  const { nodes, edges } = runtime.hiddenItems.sets
  return step(runtime, {
    nodes: new Map([...nodes, ...added.nodes]),
    edges: new Map([...edges, ...added.edges])
  })
}

export function showOnlyItems<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  items: GraphItemIds
): boolean {
  assertActive(runtime)
  const source = runtime.engine.store.snapshot()
  const kept = resolve(runtime, items, source)
  if (isEmpty(kept)) return false
  const nodeKeys = new Set(kept.nodes.keys())
  for (const { key, sourceKey, targetKey } of source.edges)
    if (kept.edges.has(key)) nodeKeys.add(sourceKey).add(targetKey)
  const { edges } = runtime.hiddenItems.sets
  const onlyEdges = kept.nodes.size === 0
  return step(runtime, {
    nodes: new Map(
      source.nodes.flatMap(({ key, id }) =>
        nodeKeys.has(key) ? [] : [[key, id] as const]
      )
    ),
    edges: new Map(
      source.edges.flatMap(({ key, id, sourceKey, targetKey }) =>
        !kept.edges.has(key) &&
        (edges.has(key) ||
          (onlyEdges && nodeKeys.has(sourceKey) && nodeKeys.has(targetKey)))
          ? [[key, id] as const]
          : []
      )
    )
  })
}

export function showAllItems<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): boolean {
  assertActive(runtime)
  return step(runtime, NONE)
}

export function undoHide<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): boolean {
  assertActive(runtime)
  const { hiddenItems } = runtime
  const previous = hiddenItems.takeStep()
  if (!previous) return false
  try {
    change(runtime, previous)
  } catch (error) {
    hiddenItems.remember(previous)
    throw error
  }
  return report(runtime)
}

export function setHiddenItems<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  items: GraphItemIds
): boolean {
  assertActive(runtime)
  const { hiddenItems } = runtime
  const couldUndo = hiddenItems.canUndo
  const changed = change(runtime, {
    nodes: toIds(items.nodeIds),
    edges: toIds(items.edgeIds)
  })
  hiddenItems.forget()
  if (changed || couldUndo) report(runtime)
  return changed
}
