import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'
import type { ViewportState } from '@graphspotlight/renderer'

import { awaitsHostSize } from './engine-camera.js'
import { setControlFilters } from './engine-view.js'
import type { GraphEngine } from './graph-engine.js'
import { moveCamera, type GraphItemControlOptions } from './graph-items.js'
import { groupViewNodeId, type GraphViewGrouping } from './grouped-view.js'
import type { GraphViewSnapshot } from './view.js'

/**
 * Which edges the steps follow. `out` finds what a node leads to, `in` what
 * leads to it. Edges without a direction count both ways.
 */
export type GraphNeighborhoodDirection = 'out' | 'in' | 'both'

export interface GraphNeighborhoodOptions extends Pick<
  GraphItemControlOptions,
  'onViewportChange'
> {
  /**
   * The node in the middle, or a group, which stands for all of its members.
   * `null` shows the whole graph again.
   */
  readonly nodeId: GraphId | null | undefined
  /**
   * How many edges away from the node the neighborhood reaches. `Infinity`
   * follows them to the end. Defaults to 1.
   */
  readonly steps?: number
  /** Defaults to `both`. */
  readonly direction?: GraphNeighborhoodDirection
  /** What happens to everything else. Defaults to `hide`. */
  readonly others?: 'hide' | 'fade'
  /**
   * Moves the camera to the neighborhood, and back when it ends. Defaults to
   * true.
   */
  readonly fitToView?: boolean
  /** Receives an error that a later update causes. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphNeighborhoodHandle {
  /** Shows the whole graph again, with the camera where it was before. */
  (): void
  update(options: GraphNeighborhoodOptions): void
}

const SLOT = 'neighborhood'
/** Cameras on their way back. A new neighborhood returns to the same place. */
const returning = new WeakMap<object, ViewportState>()

/**
 * Shows only what is within a number of steps of a node, and hides or fades the
 * rest. Nodes keep their places, and layouts always arrange every node. Steps
 * count along the nodes and edges that filters and a timeline leave visible.
 * Works with every renderer.
 */
export function attachGraphNeighborhood<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphNeighborhoodOptions
): GraphNeighborhoodHandle {
  const state = engine['state']
  if (state.suspendFilters.has(SLOT))
    throw new Error('This graph already shows a neighborhood.')
  validate(initialOptions)
  let options = initialOptions
  let active = true
  let hides = false
  /** A layout runs and needs every item. */
  let suspended = engine.getDiagnostics().runtime.activeLayouts > 0
  /** The camera is, or was, on the current neighborhood. */
  let framed = false
  let before: ViewportState | null = null
  let atSuspend: ViewportState | null = null
  /** Keys of the nodes within reach, or null while the graph lacks the node. */
  let reached: ReadonlySet<string> | null = null

  function reach(
    nodes: readonly GraphNode<NodeData>[],
    edges: readonly GraphEdge<EdgeData>[]
  ): void {
    const { nodeId, steps = 1, direction = 'both' } = options
    const key = String(nodeId)
    const isKnown = (snapshot: Pick<GraphSnapshot, 'nodes'>) =>
      snapshot.nodes.some((node) => node.key === key)
    const start = isKnown({ nodes })
      ? [key]
      : (groupMembers(state.viewRuntime.getConfiguration().grouping, key) ??
        (isKnown(engine.snapshot()) ? [] : null))
    reached = start && follow(start, nodes, edges, steps, direction)
  }

  /** The nodes and edges on screen that stay clear while the rest fades. */
  function createClearItems(): NonNullable<typeof state.clearItems> {
    let view: GraphViewSnapshot<NodeData, EdgeData> | undefined
    let clear: ReturnType<NonNullable<typeof state.clearItems>> = null
    return (next) => {
      if (next === view) return clear
      view = next
      const source = engine.snapshot()
      const nodeKeys = new Set(
        next.provenance.nodes.flatMap((item) => item.sourceNodeKeys)
      )
      const edgeKeys = new Set(
        [...next.provenance.nodes, ...next.provenance.edges].flatMap(
          (item) => item.sourceEdgeKeys
        )
      )
      reach(
        source.nodes.filter(({ key }) => nodeKeys.has(key)),
        source.edges.filter(({ key }) => edgeKeys.has(key))
      )
      if (reached === null) return (clear = null)
      const visible = new Set(
        next.provenance.nodes
          .filter((item) =>
            item.sourceNodeKeys.some((key) => reached!.has(key))
          )
          .map((item) => item.visibleKey)
      )
      const found = {
        highlightedNodeIds: next.nodes
          .filter(({ key }) => visible.has(key))
          .map(({ id }) => id),
        highlightedEdgeIds: next.edges
          .filter(
            ({ sourceKey, targetKey }) =>
              visible.has(sourceKey) && visible.has(targetKey)
          )
          .map(({ id }) => id)
      }
      return (clear = found)
    }
  }

  function apply(): void {
    const { nodeId, others = 'hide' } = options
    const shows = nodeId !== null && nodeId !== undefined
    const fades = shows && others === 'fade'
    if (fades || state.clearItems) {
      state.clearItems = fades ? createClearItems() : null
      state.renderSnapshotCache = null
      engine.invalidateRender()
    }
    const wasHiding = hides
    hides = shows && !fades
    if (hides) {
      let seen: unknown
      const result = setControlFilters(
        state,
        SLOT,
        [
          {
            id: 'graphspotlight-neighborhood',
            kind: 'node-filter',
            predicate(node, context) {
              if (context !== seen) {
                seen = context
                reach(context.nodes, context.edges)
              }
              return reached === null || reached.has(node.key)
            }
          }
        ],
        true
      )
      if (!result.ok) throw result.error
    } else if (wasHiding) setControlFilters(state, SLOT, [], true)
    if (fades) state.clearItems!(engine.viewSnapshot())
    if (!shows) reached = null
  }

  function moveTo(target: ViewportState): Promise<void> {
    return moveCamera(engine, target, {
      onViewportChange: options.onViewportChange
    })
  }

  function show(): void {
    if (options.fitToView === false || !reached?.size) return
    // The fit that waits for a size comes first.
    if (awaitsHostSize(state)) return
    before ??= returning.get(state) ?? engine.getViewport()
    framed = true
    void moveTo(engine.getFitViewport({ nodeIds: [...reached], padding: 24 }))
  }

  function goBack(): void {
    const target = before
    before = null
    framed = false
    // A running layout places the camera itself.
    if (!target || suspended) return
    returning.set(state, target)
    void moveTo(target).finally(() => {
      if (returning.get(state) === target) returning.delete(state)
    })
  }

  function change(movesCamera = true): void {
    if (suspended) return
    try {
      apply()
      if (!movesCamera) return
      if (options.nodeId === null || options.nodeId === undefined) goBack()
      else show()
    } catch (error) {
      if (!options.onError) throw error
      options.onError(error)
    }
  }

  function suspend(): void {
    if (!suspended) {
      suspended = true
      atSuspend = engine.getViewport()
      if (hides) setControlFilters(state, SLOT, [])
      hides = false
    }
    globalThis.queueMicrotask(resume)
  }
  let arranged = suspended
  function resume(): void {
    if (!active || !suspended) return
    if (engine.getDiagnostics().runtime.activeLayouts > 0) return
    suspended = false
    const now = engine.getViewport()
    const moved =
      atSuspend?.zoom !== now.zoom ||
      atSuspend.center.x !== now.center.x ||
      atSuspend.center.y !== now.center.y
    // The camera of the new layout is the one to return to.
    if (moved) before = null
    change(moved || arranged || !framed)
    arranged = false
  }

  const stopEvents = engine.onAnyLifecycle((event) => {
    if (
      event.type === 'layout:completed' ||
      event.type === 'layout:stale' ||
      event.type === 'layout:cancelled' ||
      event.type === 'layout:error'
    ) {
      arranged = true
      globalThis.queueMicrotask(resume)
    } else if (event.type === 'engine:destroyed') active = false
  })
  // The node can arrive after the neighborhood was asked for.
  const stopGraph = engine.on('graph:changed', () => {
    if (framed || options.nodeId === null || options.nodeId === undefined)
      return
    globalThis.queueMicrotask(() => {
      if (!active || suspended || framed) return
      if (engine.getViewState().status === 'stale') return
      state.clearItems?.(engine.viewSnapshot())
      show()
    })
  })

  const dispose = () => {
    if (state.suspendFilters.get(SLOT) === suspend)
      state.suspendFilters.delete(SLOT)
    stopEvents()
    stopGraph()
    if (!active) return
    active = false
    options = { ...options, nodeId: null }
    apply()
    goBack()
  }
  state.suspendFilters.set(SLOT, suspend)
  try {
    if (!suspended) {
      apply()
      show()
    }
  } catch (error) {
    dispose()
    throw error
  }

  return Object.assign(dispose, {
    update(next: GraphNeighborhoodOptions) {
      const previous = options
      if (
        previous.nodeId === next.nodeId &&
        previous.steps === next.steps &&
        previous.direction === next.direction &&
        previous.others === next.others &&
        previous.fitToView === next.fitToView
      ) {
        options = next
        return
      }
      try {
        validate(next)
      } catch (error) {
        if (!next.onError) throw error
        next.onError(error)
        return
      }
      options = next
      if (active) change()
    }
  })
}

function validate({ steps = 1 }: GraphNeighborhoodOptions): void {
  if (steps !== Infinity && !(Number.isInteger(steps) && steps >= 0))
    throw new TypeError(
      'The steps of a neighborhood must be a whole number from 0, or Infinity.'
    )
}

/** The nodes of a group and of the groups inside it, or null without one. */
function groupMembers(
  grouping: GraphViewGrouping | undefined,
  key: string
): readonly string[] | null {
  const groups = grouping?.groups ?? []
  const group = groups.find(({ id }) => groupViewNodeId(id) === key)
  if (!group) return null
  const inside = new Set([group.id])
  // Sets also visit what is added on the way.
  for (const id of inside)
    for (const child of groups) if (child.parentId === id) inside.add(child.id)
  return groups
    .filter(({ id }) => inside.has(id))
    .flatMap(({ nodeIds = [] }) => nodeIds.map(String))
}

function follow(
  start: readonly string[],
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  steps: number,
  direction: GraphNeighborhoodDirection
): ReadonlySet<string> {
  const next = new Map<string, string[]>(nodes.map(({ key }) => [key, []]))
  for (const { sourceKey, targetKey, directed } of edges) {
    if (direction !== 'in' || !directed) next.get(sourceKey)?.push(targetKey)
    if (direction !== 'out' || !directed) next.get(targetKey)?.push(sourceKey)
  }
  const reached = new Set(start.filter((key) => next.has(key)))
  let border: Iterable<string> = [...reached]
  for (let step = 0; step < steps; step++) {
    const found: string[] = []
    for (const key of border)
      for (const neighbor of next.get(key) ?? [])
        if (!reached.has(neighbor)) {
          reached.add(neighbor)
          found.push(neighbor)
        }
    if (found.length === 0) break
    border = found
  }
  return reached
}
