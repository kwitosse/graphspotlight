import type { GraphEdge, GraphId } from '@graphspotlight/core'
import { graphScreenPoint } from '@graphspotlight/renderer/internal'

import type { GraphMenuItem } from './context-menu-entries.js'
import { setEdgeMerging } from './engine-view.js'
import { isGraphDrawing, type GraphMenuTarget } from './graph-context-menu.js'
import type { GraphEngine } from './graph-engine.js'
import { graphSurface } from './graph-items.js'
import {
  type EdgeMerging,
  mergeEdges,
  type EdgeMergeRules,
  type GraphMergedEdge
} from './merged-edges.js'
import type { GraphViewRuntime } from './view.js'
import { setViewPart } from './view-parts.js'

export type { GraphMergedEdge }

export interface GraphMergedEdgesOptions<EdgeData = unknown> {
  /**
   * Edges with different values get a line of their own, for example one for each
   * kind. Without it, all edges in one direction between two nodes share a line,
   * or in both with `bothWays`.
   */
  readonly by?: (
    edge: GraphEdge<EdgeData>
  ) => string | number | boolean | null | undefined
  /**
   * What the width of a line stands for, for example a sum of money. The largest
   * one gets the widest line. Defaults to the number of edges.
   */
  readonly amount?: (edge: GraphEdge<EdgeData>) => number | null | undefined
  /**
   * The label of a line, or false for none. Defaults to `Transfer ×12` when all
   * edges have the label `Transfer`, otherwise to `×12`. A function also labels
   * edges that have a line for themselves, so that all lines read alike.
   */
  readonly label?:
    false | ((merged: GraphMergedEdge<EdgeData>) => string | undefined)
  /**
   * The `data` of a line, for your style rules, the details and the tooltip. A
   * line has none by default, because its edges can differ.
   */
  readonly data?: (merged: GraphMergedEdge<EdgeData>) => EdgeData | undefined
  /**
   * One line for both directions, with an arrowhead at each end that an edge
   * leads to. Defaults to false.
   */
  readonly bothWays?: boolean
  /** Fewer edges than this stay on their own. Defaults to 2. */
  readonly minEdges?: number
  /** Wider lines for larger amounts. Defaults to true. */
  readonly showAmount?: boolean
  /**
   * A double click on a line shows each edge on its own, and a double click on
   * one of them merges them again. Defaults to true.
   */
  readonly doubleClick?: boolean
  /** Lines that are open at first, as `getOpened` returned them. Read once. */
  readonly defaultOpened?: readonly GraphId[]
  /** Reports the ids of the open lines after each change. */
  readonly onOpenedChange?: (edgeIds: readonly GraphId[]) => void
  /**
   * Receives what is wrong with new options or what your functions throw. The
   * picture before stays. Without `onError`, it is thrown.
   */
  readonly onError?: (error: unknown) => void
}

export interface GraphMergedEdgesHandle<EdgeData = unknown> {
  /** Draws each edge on its own again. */
  (): void
  update(options: GraphMergedEdgesOptions<EdgeData>): void
  /** Shows each edge of a line. Takes the id of the line or of an edge in it. */
  open(edgeId: GraphId): void
  /** Draws the edges as one line again. Without an id, all of them. */
  close(edgeId?: GraphId): void
  getOpened(): readonly GraphId[]
}

export interface GraphMergeMenuTexts {
  /** Defaults to `Show 12 edges`. */
  readonly open?: (count: number) => string
  /** Defaults to `Show as one line`. */
  readonly close?: string
  /** Defaults to `Merge open lines again`. */
  readonly closeAll?: string
}

function readRules<EdgeData>({
  by,
  amount,
  label,
  data,
  bothWays = false,
  minEdges = 2,
  showAmount = true
}: GraphMergedEdgesOptions<EdgeData>): EdgeMergeRules<EdgeData> {
  if (!(Number.isInteger(minEdges) && minEdges >= 2))
    throw new RangeError(
      '`minEdges` of merged edges must be a whole number from 2.'
    )
  return { by, amount, label, data, bothWays, minEdges, showAmount }
}

const isSameRules = <EdgeData>(
  a: EdgeMergeRules<EdgeData>,
  b: EdgeMergeRules<EdgeData>
): boolean =>
  (Object.keys(a) as (keyof EdgeMergeRules)[]).every(
    (name) => a[name] === b[name]
  )

const handles = new WeakMap<object, GraphMergedEdgesHandle>()

/** The line that an edge belongs to, by the id of either. */
function findMerged<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  edgeId: GraphId
): GraphMergedEdge<EdgeData> | undefined {
  const view = engine.getViewState()
  const merged =
    view.status === 'current' ? view.snapshot.mergedEdges : undefined
  const key = String(edgeId)
  const line = merged?.get(key)
  if (line || !merged) return line
  for (const other of merged.values())
    if (other.edges.some((edge) => edge.key === key)) return other
  return undefined
}

/**
 * Whether other rules lead to the same picture. The view uses them from now on.
 * It is not a method of the view, so that only apps with this control load it.
 */
function keepsPicture<NodeData, EdgeData>(
  view: GraphViewRuntime<NodeData, EdgeData>,
  merging: EdgeMerging<EdgeData>
): boolean {
  const last = view['lastMerged']
  if (!last || view['state']?.status !== 'current') return false
  const { nodes, edges, provenance, source } = last.from
  const next = mergeEdges(nodes, edges, provenance, source, merging, last)
  if (next.edges !== last.edges || next.merged !== last.merged) return false
  view['edgeMerging'] = merging
  view['lastMerged'] = next
  return true
}

/**
 * Draws all edges in one direction between the same two nodes as one line that
 * gets wider with their number, and tells how many there are. A double click
 * shows each of them. Your graph stays as it is: search, filters, selection and
 * exports of the data still know each edge. Works with every renderer. Mount the
 * engine first.
 */
export function attachGraphMergedEdges<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphMergedEdgesOptions<EdgeData> = {}
): GraphMergedEdgesHandle<EdgeData> {
  const mounted = graphSurface(engine)
  if (mounted === null)
    throw new Error('Mount the engine before merging its edges.')
  if (handles.has(engine))
    throw new Error('The edges of this graph are merged already.')
  const surface = mounted
  let options = initialOptions
  let rules = readRules(options)
  let opened: ReadonlySet<string> = new Set(options.defaultOpened?.map(String))
  let active = true

  function apply(
    nextRules: EdgeMergeRules<EdgeData>,
    nextOpened: ReadonlySet<string>
  ): void {
    const merging = { rules: nextRules, open: nextOpened, merge: mergeEdges }
    // A component passes new functions each time that it renders.
    if (
      nextOpened !== opened ||
      !keepsPicture(engine['state'].viewRuntime, merging)
    ) {
      const result = setEdgeMerging(engine['state'], merging)
      if (!result.ok) throw result.error
    }
    rules = nextRules
    if (nextOpened === opened) return
    opened = nextOpened
    options.onOpenedChange?.([...opened])
  }

  const open = (edgeId: GraphId) => {
    const line = active && findMerged(engine, edgeId)
    if (line && !line.isOpen) apply(rules, new Set([...opened, line.id]))
  }
  const close = (edgeId?: GraphId) => {
    if (!active || opened.size === 0) return
    if (edgeId === undefined) return apply(rules, new Set())
    const id = findMerged(engine, edgeId)?.id ?? String(edgeId)
    if (opened.has(id))
      apply(rules, new Set([...opened].filter((other) => other !== id)))
  }

  apply(rules, opened)
  const listeners = new AbortController()
  surface.addEventListener(
    'dblclick',
    (event) => {
      if (options.doubleClick === false || event.defaultPrevented) return
      if (!isGraphDrawing(surface, event.target)) return
      const pick = engine.pick(graphScreenPoint(surface, event))
      const line =
        pick?.type === 'edge' ? findMerged(engine, pick.edgeId) : undefined
      if (line?.isOpen) close(line.id)
      else if (line) open(line.id)
    },
    { signal: listeners.signal }
  )
  const removePart = setViewPart<NodeData, EdgeData, readonly string[]>(
    engine,
    'merged',
    {
      read: () => [...opened],
      write: (next) => {
        if (active) apply(rules, new Set(next))
      }
    }
  )
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => dispose())

  function dispose(): void {
    if (!active) return
    active = false
    listeners.abort()
    removePart()
    stopDestroy()
    handles.delete(engine)
    if (!engine['state'].destroyed) setEdgeMerging(engine['state'], undefined)
  }

  const handle: GraphMergedEdgesHandle<EdgeData> = Object.assign(
    () => dispose(),
    {
      update(next: GraphMergedEdgesOptions<EdgeData>) {
        if (!active) return
        try {
          const nextRules = readRules(next)
          options = next
          if (!isSameRules(rules, nextRules)) apply(nextRules, opened)
        } catch (error) {
          if (!next.onError) throw error
          next.onError(error)
        }
      },
      open,
      close,
      getOpened: () => [...opened]
    }
  )
  handles.set(engine, handle as GraphMergedEdgesHandle)
  return handle
}

/**
 * Entries for a context menu that show each edge of a line, or draw them as one
 * line again. On the background, they close all open lines. Empty for everything
 * else and without `GraphMergedEdges`.
 */
export function getMergeMenuItems<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  target: GraphMenuTarget<NodeData, EdgeData>,
  texts: GraphMergeMenuTexts = {}
): readonly GraphMenuItem[] {
  const handle = handles.get(engine)
  if (!handle || target.type === 'node') return []
  if (target.type === 'canvas')
    return handle.getOpened().length > 0
      ? [
          {
            label: texts.closeAll ?? 'Merge open lines again',
            onSelect: () => handle.close()
          }
        ]
      : []
  const line = findMerged(engine, target.edge.id)
  if (!line) return []
  return [
    line.isOpen
      ? {
          label: texts.close ?? 'Show as one line',
          onSelect: () => handle.close(line.id)
        }
      : {
          label:
            texts.open?.(line.edges.length) ??
            `Show ${line.edges.length} edges`,
          onSelect: () => handle.open(line.id)
        }
  ]
}
