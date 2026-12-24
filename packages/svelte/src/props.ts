import type { Snippet } from 'svelte'
import type { GraphEvent, GraphId, RawGraph } from '@graphspotlight/core'
import type {
  GraphControlsOptions,
  GraphEdgeAnchorResolver,
  GraphEngine,
  GraphEngineFitOptions,
  GraphGroupBackgroundOptions,
  GraphStyleRules,
  GraphTreeTraversal,
  GraphViewFilter,
  GraphViewGroup
} from '@graphspotlight/engine'
import type {
  GraphItemListOptions,
  GraphHoverEffectOptions,
  GraphInputPolicy,
  GraphNodeDoubleClickEvent,
  SelectionState
} from '@graphspotlight/interactions'
import type { MinimapAppearance } from '@graphspotlight/layer-minimap'
import type { GraphLayout } from '@graphspotlight/layouts'
import type { ViewportState } from '@graphspotlight/renderer'

// Component props are not generic here. `any` lets an app pass values that are
// typed with its own records, such as `GraphStyleRules<Service>`.
/* eslint-disable @typescript-eslint/no-explicit-any */
/** @experimental */
export interface GraphProps {
  readonly graph: RawGraph<any, any>
  /**
   * Creates a layout owned by this mounted component. When omitted and no node
   * has a position, a force layout arranges the graph. Pass `null` to leave
   * placement to the application.
   */
  readonly createLayout?:
    (() => GraphLayout<any, any> & { dispose?(): void }) | null
  /**
   * Brings the graph into view after a layout, and when a graph with its own
   * positions is loaded. Pass `extent: 'rendered'` to make room for the labels
   * and the full size of the nodes, or `false` to leave the camera alone.
   */
  readonly fitToViewOnLayout?: boolean | GraphEngineFitOptions
  /** Styles nodes, edges and labels from their data. Changes apply in place. */
  readonly styleRules?: GraphStyleRules<any, any>
  /** Attaches edges at your own points, for example ports. */
  readonly edgeAnchors?: GraphEdgeAnchorResolver<any, any> | null
  /**
   * Hides nodes and edges without changing `graph`. The layout runs again when
   * a filter reveals nodes without a position.
   */
  readonly viewFilters?: readonly GraphViewFilter<any, any>[]
  /**
   * Named sets of nodes, drawn as boxes. Set `parentId` to put a group inside
   * another one. A node can belong directly to one group only.
   */
  readonly groups?: readonly GraphViewGroup[]
  /**
   * Closed groups. Each is drawn as one node, and its connections to the
   * outside are merged. Update it in `oncollapsedGroupsChange`.
   */
  readonly collapsedGroupIds?: readonly string[]
  /** Groups that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedGroupIds?: readonly string[]
  /** The boxes behind open groups. `false` draws none. */
  readonly groupBackground?: boolean | GraphGroupBackgroundOptions
  /**
   * Lets people close the branches of a tree. Every node with children gets a
   * button. `true` means that edges point from parent to child. Use `incoming`
   * when they point from child to parent. The layout from `createLayout` runs
   * again after each change, and the node that was pressed stays in place.
   */
  readonly collapsible?: boolean | GraphTreeTraversal
  /** Nodes whose branches are closed. Update it in `oncollapsedNodesChange`. */
  readonly collapsedNodeIds?: readonly GraphId[]
  /** Nodes that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedNodeIds?: readonly GraphId[]
  /**
   * The buttons that open and close groups and branches. Pass `false` when the
   * app has its own. Defaults to true.
   */
  readonly collapseControls?: boolean
  /** `GraphControls`, `GraphMinimap`, `GraphPanel` or your own components. */
  readonly children?: Snippet
  /** What input does, for example `{ wheelAction: 'page' }`. */
  readonly interactive?: GraphInputPolicy
  /** Show a pointer over nodes and edges. Defaults to true. */
  readonly cursorFeedback?: boolean
  /** Highlight the neighbors of the hovered node and dim everything else. */
  readonly highlightNeighbors?: GraphHoverEffectOptions['highlightNeighbors']
  /**
   * Show a tooltip over the hovered node or edge. `true` shows its label. A
   * function returns your own text or element, or null for no tooltip.
   */
  readonly tooltip?: GraphHoverEffectOptions<any, any>['tooltip']
  readonly ariaLabel?: string
  /**
   * Visually hidden list of the nodes and edges for keyboard and screen reader
   * users. On by default. Pass texts to translate it, or `false` when the app
   * provides its own keyboard access.
   */
  readonly itemList?: boolean | GraphItemListOptions<any, any>
  readonly onready?: (engine: GraphEngine<any, any>) => void
  readonly ongraphEvent?: (event: GraphEvent<any, any>) => void
  readonly onnodeDoubleClick?: (event: GraphNodeDoubleClickEvent<any>) => void
  readonly onselectionChange?: (selection: SelectionState) => void
  readonly oncollapsedGroupsChange?: (groupIds: readonly string[]) => void
  readonly oncollapsedNodesChange?: (nodeIds: readonly GraphId[]) => void
  readonly onviewportChange?: (viewport: ViewportState) => void
  readonly onerror?: (error: unknown) => void
}

/** @experimental */
export type GraphPanelPosition =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** @experimental */
export interface GraphPanelProps {
  /** Corner of the graph. Defaults to `top-left`. */
  readonly position?: GraphPanelPosition
  readonly class?: string
  readonly style?: string
  readonly children?: Snippet
}

/** @experimental */
export interface GraphControlsProps
  extends GraphPanelProps, Omit<GraphControlsOptions, 'onViewportChange'> {
  /** Defaults to `bottom-left`. */
  readonly position?: GraphPanelPosition
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
}

/** @experimental */
export interface GraphMinimapProps extends Omit<GraphPanelProps, 'children'> {
  /** Defaults to `bottom-right`. */
  readonly position?: GraphPanelPosition
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** Defaults to 180. */
  readonly width?: number
  /** Defaults to 120. */
  readonly height?: number
  /** Accessible name. Defaults to `Graph overview`. */
  readonly label?: string
  /**
   * Colors and node drawing. By default, nodes keep their color and shape, and
   * everything else follows the theme of the graph.
   */
  readonly appearance?: MinimapAppearance<any, any>
}
/* eslint-enable @typescript-eslint/no-explicit-any */
