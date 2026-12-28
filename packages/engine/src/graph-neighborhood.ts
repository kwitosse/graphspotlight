import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'
import type { ViewportState } from '@graphspotlight/renderer'

import { createClearItems, setClearItems } from './clear-items.js'
import { awaitsHostSize } from './engine-camera.js'
import { setControlFilters } from './engine-view.js'
import type { GraphEngine } from './graph-engine.js'
import { moveCamera, type GraphItemControlOptions } from './graph-items.js'
import { groupMembers } from './grouped-view.js'
import { setViewPart } from './view-parts.js'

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
  /**
   * A `GraphHistory` went back or forward to another neighborhood, which already
   * shows. Keep it in your own state. The next `nodeId`, `steps` or `direction`
   * that differs from your last ones wins.
   */
  readonly onFocusChange?: (focus: GraphNeighborhoodFocus) => void
  /** Receives an error that a later update causes. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

/** Which neighborhood shows. */
export interface GraphNeighborhoodFocus {
  readonly nodeId: GraphId | null
  readonly steps: number
  readonly direction: GraphNeighborhoodDirection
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
  /** What the app asked for. The history can show something else. */
  let asked = initialOptions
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
  const findClear = () =>
    createClearItems(engine, (nodes, edges) => {
      reach(nodes, edges)
      return reached && { nodes: reached }
    })

  function apply(): void {
    const { nodeId, others = 'hide' } = options
    const shows = nodeId !== null && nodeId !== undefined
    const fades = shows && others === 'fade'
    setClearItems(state, SLOT, fades ? findClear() : null)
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
    if (fades) state.clearItems.get(SLOT)!(engine.viewSnapshot())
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
      state.clearItems.get(SLOT)?.(engine.viewSnapshot())
      show()
    })
  })

  const removePart = setViewPart<GraphNeighborhoodFocus>(engine, 'focus', {
    read: () => focusOf(options),
    write(next) {
      if (!active) return
      // A stored history has null instead of Infinity.
      const focus = { ...next, steps: next.steps ?? Infinity }
      options = { ...options, ...focus }
      change()
      options.onFocusChange?.(focus)
    }
  })

  const dispose = () => {
    removePart()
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
      try {
        validate(next)
      } catch (error) {
        if (!next.onError) throw error
        next.onError(error)
        return
      }
      const previous = options
      const isSame = isSameFocus(asked, next)
      asked = next
      options = isSame ? { ...next, ...focusOf(previous) } : next
      if (
        active &&
        (!isSameFocus(previous, options) ||
          previous.others !== next.others ||
          previous.fitToView !== next.fitToView)
      )
        change()
    }
  })
}

const focusOf = ({
  nodeId = null,
  steps = 1,
  direction = 'both'
}: GraphNeighborhoodOptions): GraphNeighborhoodFocus => ({
  nodeId,
  steps,
  direction
})

function isSameFocus(
  a: GraphNeighborhoodOptions,
  b: GraphNeighborhoodOptions
): boolean {
  const [one, other] = [focusOf(a), focusOf(b)]
  return (
    one.nodeId === other.nodeId &&
    one.steps === other.steps &&
    one.direction === other.direction
  )
}

function validate({ steps = 1 }: GraphNeighborhoodOptions): void {
  if (steps !== Infinity && !(Number.isInteger(steps) && steps >= 0))
    throw new TypeError(
      'The steps of a neighborhood must be a whole number from 0, or Infinity.'
    )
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
