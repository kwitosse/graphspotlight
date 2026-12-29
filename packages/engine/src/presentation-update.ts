import { validateRawGraph, type RawGraphInput } from '@graphspotlight/core'

import type { GraphEdgeAnchorResolver } from './edge-anchors.js'
import type { GraphEngine } from './graph-engine.js'
import type { GraphViewProjection } from './projection.js'
import { groupViewNodeId, type GraphViewGrouping } from './grouped-view.js'
import type { GraphStyleRules } from './style-rules.js'
import type {
  GraphViewFilter,
  GraphViewRefreshResult,
  GraphViewSnapshot
} from './view.js'

/** Declarative view inputs that change without replacing the engine. */
export interface GraphPresentation<NodeData = unknown, EdgeData = unknown> {
  readonly styleRules?: GraphStyleRules<NodeData, EdgeData>
  readonly edgeAnchors?: GraphEdgeAnchorResolver<NodeData, EdgeData> | null
  readonly viewFilters?: readonly GraphViewFilter<NodeData, EdgeData>[]
  readonly viewGroups?: GraphViewGrouping
  readonly viewProjection?: GraphViewProjection
}

/** @internal */
export interface GraphPresentationUpdate {
  /**
   * True when the change stopped a running layout, or shows nodes that no
   * layout has placed yet or that were only placed separately.
   */
  readonly needsLayout: boolean
  /** Rejected inputs. The engine keeps its previous value for each of them. */
  readonly errors: readonly unknown[]
}

/**
 * Applies the inputs whose reference differs from `previous`. An input that is
 * undefined in both is left to the application. The framework bindings use
 * this for their props.
 *
 * @internal
 */
export function updateGraphPresentation<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  previous: GraphPresentation<NodeData, EdgeData>,
  next: GraphPresentation<NodeData, EdgeData>
): GraphPresentationUpdate {
  const errors: unknown[] = []
  const attempt = (update: () => void) => {
    try {
      update()
    } catch (error) {
      errors.push(error)
    }
  }
  const activeLayouts = () => engine.getDiagnostics().runtime.activeLayouts
  const filtersChanged = previous.viewFilters !== next.viewFilters
  const groupsChanged = previous.viewGroups !== next.viewGroups
  if (
    !filtersChanged &&
    !groupsChanged &&
    previous.viewProjection === next.viewProjection &&
    previous.edgeAnchors === next.edgeAnchors &&
    previous.styleRules === next.styleRules
  )
    return { needsLayout: false, errors }

  // Items that a control hides must count too when looking for unplaced ones.
  if (filtersChanged || groupsChanged)
    for (const suspend of engine['state'].suspendFilters.values()) suspend()
  const wasRunning = activeLayouts() > 0
  let revealed = false
  const refresh = (
    update: () => GraphViewRefreshResult<NodeData, EdgeData>,
    needsLayout: (snapshot: GraphViewSnapshot<NodeData, EdgeData>) => boolean
  ) =>
    attempt(() => {
      const result = update()
      if (!result.ok) throw result.error
      revealed = needsLayout(result.snapshot)
    })
  const unplaced = (nodes: readonly { readonly position: unknown }[]) =>
    nodes.some((node) => node.position === null)
  const { arrangedTogether } = engine['state']
  if (filtersChanged)
    refresh(
      () => engine.setViewFilters(next.viewFilters ?? []),
      ({ nodes }) => unplaced(nodes) || arrangedTogether.areMixed(nodes)
    )
  // A closed group keeps its place. Opening one calls for a layout when its
  // members have no place yet, or one in an older picture. The first groups of
  // a graph do too, or their boxes would overlap. When all groups are closed
  // that made others move aside, the automatic layout brings those back.
  if (groupsChanged)
    refresh(
      () => engine.setViewGroups(next.viewGroups),
      ({ nodes, groups }) =>
        // Groups that a person chose know what they need.
        engine['state'].grouping?.shown() ??
        (revealed ||
          unplaced(nodes) ||
          arrangedTogether.earlier?.canReturn(nodes) ||
          (!previous.viewGroups?.groups.length &&
            !!groups?.length &&
            arrangedTogether.wouldArrangeGroups) ||
          groups?.some(
            ({ id, collapsed, visibleNodeKeys }) =>
              !collapsed &&
              arrangedTogether.movedWithout(
                groupViewNodeId(id),
                visibleNodeKeys
              )
          ) === true)
    )
  if (previous.viewProjection !== next.viewProjection)
    refresh(
      () => engine.setViewProjection(next.viewProjection),
      () => revealed
    )
  if (previous.edgeAnchors !== next.edgeAnchors)
    attempt(() => engine.setEdgeAnchors(next.edgeAnchors ?? null))
  if (previous.styleRules !== next.styleRules)
    attempt(() => engine.setStyleRules(next.styleRules ?? {}))
  return {
    needsLayout: revealed || (wasRunning && activeLayouts() === 0),
    errors
  }
}

/**
 * Takes filters and bridges that change with the graph away before the new
 * graph arrives, because the old ones do not fit it, or the reverse. Data that
 * is rejected here keeps both. Returns what applies until the next update.
 *
 * @internal
 */
export function clearViewForGraph<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  previous: GraphPresentation<NodeData, EdgeData>,
  next: GraphPresentation<NodeData, EdgeData>,
  graph: RawGraphInput<NodeData, EdgeData>
): GraphPresentation<NodeData, EdgeData> {
  const { viewFilters, viewProjection, ...rest } = previous
  const keepsFilters = viewFilters === next.viewFilters
  const keepsProjection = viewProjection === next.viewProjection
  if (keepsFilters && keepsProjection) return previous
  validateRawGraph(graph)
  if (!keepsProjection) engine.setViewProjection(undefined)
  if (!keepsFilters) engine.setViewFilters([])
  return {
    ...rest,
    ...(keepsFilters && { viewFilters }),
    ...(keepsProjection && { viewProjection })
  }
}

/**
 * Reports a filter that fails on new graph data. The engine then keeps the last
 * frame, so without a report the graph would look frozen for no reason. Further
 * changes on top of the same frame do not report again.
 *
 * @internal
 */
export function reportFailedDataFilters<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  report: (error: unknown) => void
): void {
  let reportedVersion: number | undefined
  engine.onLifecycle('view:error', (event) => {
    const { reason, lastCommittedSourceVersion } = event
    if (reason !== 'source' || reportedVersion === lastCommittedSourceVersion)
      return
    reportedVersion = lastCommittedSourceVersion
    report(event.error)
  })
}
