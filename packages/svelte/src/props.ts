import type { GraphEvent, RawGraph } from '@graphspotlight/core'
import type {
  GraphEdgeAnchorResolver,
  GraphEngine,
  GraphStyleRules,
  GraphViewFilter
} from '@graphspotlight/engine'
import type {
  GraphNodeDoubleClickEvent,
  SelectionState
} from '@graphspotlight/interactions'
import type { GraphLayout } from '@graphspotlight/layouts'
import type { ViewportState } from '@graphspotlight/renderer'

export interface GraphProps {
  readonly graph: RawGraph
  /**
   * Creates a layout owned by this mounted component. When omitted and no node
   * has a position, a force layout arranges the graph. Pass `null` to leave
   * placement to the application.
   */
  readonly createLayout?: (() => GraphLayout & { dispose?(): void }) | null
  /** Styles nodes, edges and labels from their data. Changes apply in place. */
  readonly styleRules?: GraphStyleRules
  /** Attaches edges at your own points, for example ports. */
  readonly edgeAnchors?: GraphEdgeAnchorResolver | null
  /**
   * Hides nodes and edges without changing `graph`. The layout runs again when
   * a filter reveals nodes without a position.
   */
  readonly viewFilters?: readonly GraphViewFilter[]
  readonly ariaLabel?: string
  readonly onready?: (engine: GraphEngine) => void
  readonly ongraphEvent?: (event: GraphEvent) => void
  readonly onnodeDoubleClick?: (event: GraphNodeDoubleClickEvent) => void
  readonly onselectionChange?: (selection: SelectionState) => void
  readonly onviewportChange?: (viewport: ViewportState) => void
  readonly onerror?: (error: unknown) => void
}
