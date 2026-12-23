import type { GraphEdgeAnchorResolver } from './edge-anchors.js'
import type { GraphEngine } from './graph-engine.js'
import type { GraphStyleRules } from './style-rules.js'
import type { GraphViewFilter } from './view.js'

/** Declarative view inputs that change without replacing the engine. */
export interface GraphPresentation<NodeData = unknown, EdgeData = unknown> {
  readonly styleRules?: GraphStyleRules<NodeData, EdgeData>
  readonly edgeAnchors?: GraphEdgeAnchorResolver<NodeData, EdgeData> | null
  readonly viewFilters?: readonly GraphViewFilter<NodeData, EdgeData>[]
}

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
  if (
    !filtersChanged &&
    previous.edgeAnchors === next.edgeAnchors &&
    previous.styleRules === next.styleRules
  )
    return { needsLayout: false, errors }

  const wasRunning = activeLayouts() > 0
  let revealed = false
  if (filtersChanged)
    attempt(() => {
      const result = engine.setViewFilters(next.viewFilters ?? [])
      if (!result.ok) throw result.error
      const { nodes } = result.snapshot
      revealed =
        nodes.some((node) => node.position === null) ||
        engine['state'].arrangedTogether.areMixed(nodes)
    })
  if (previous.edgeAnchors !== next.edgeAnchors)
    attempt(() => engine.setEdgeAnchors(next.edgeAnchors ?? null))
  if (previous.styleRules !== next.styleRules)
    attempt(() => engine.setStyleRules(next.styleRules ?? {}))
  return {
    needsLayout: revealed || (wasRunning && activeLayouts() === 0),
    errors
  }
}
