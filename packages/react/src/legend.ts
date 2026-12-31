import type * as React from 'react'
import {
  attachGraphLegend,
  type GraphLegendOptions
} from '@graphspotlight/engine'
import { PANEL_MAX_HEIGHT } from '@graphspotlight/engine/internal'

import { useCornerControl, type CornerProps, type Reports } from './control.js'
import type { GraphPanelPosition } from './controls.js'

export interface GraphLegendProps<NodeData = unknown, EdgeData = unknown>
  extends
    Omit<CornerProps<NodeData, EdgeData>, 'position'>,
    Omit<GraphLegendOptions<NodeData, EdgeData>, Reports> {
  /** Corner of the graph. Defaults to `top-right`. */
  readonly position?: GraphPanelPosition
}

// A long legend scrolls inside the graph.
const LEGEND_PANEL: React.CSSProperties = {
  display: 'flex',
  maxHeight: PANEL_MAX_HEIGHT
}

/**
 * Explains colors, sizes and lines. Put it inside `Graph` and give it your
 * style scales or your own entries. Pointing at an entry highlights its nodes
 * or edges, and a click hides them. Works with every renderer.
 */
export function GraphLegend<NodeData = unknown, EdgeData = unknown>(
  props: GraphLegendProps<NodeData, EdgeData>
): React.ReactElement {
  return useCornerControl(
    props,
    attachGraphLegend,
    'top-right',
    LEGEND_PANEL
  )[0]
}
