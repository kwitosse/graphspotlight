import type { GraphAttributes, GraphId, GraphNode } from '@graphspotlight/core'
import {
  resolveEdgeStyle,
  resolveNodeStyle
} from '@graphspotlight/renderer/internal'

import type { EngineState } from './engine-state.js'
import { getEvaluatedStyles } from './evaluated-styles.js'
import type { GraphViewSnapshot } from './view.js'

/**
 * The colors of the items in the order of the view, without what the pointer or
 * a selection changes. For controls that draw the same items once more.
 */
export function readItemColors<NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>,
  view: GraphViewSnapshot<NodeData, EdgeData>
): { readonly nodes: readonly string[]; readonly edges: readonly string[] } {
  const { theme } = state
  const styles = getEvaluatedStyles(state, view)
  return {
    nodes: view.nodes.map(
      sharedColor(
        (key) => styles.nodes.get(key)?.node,
        (item) => {
          const { fill, stroke } = resolveNodeStyle({ ...item, theme })
          // A card has the color of the page and shows its own in the outline.
          return fill === theme.backgroundColor || fill === 'transparent'
            ? stroke
            : fill
        }
      )
    ),
    edges: view.edges.map(
      sharedColor(
        (key) => styles.edges.get(key)?.edge,
        (item) => resolveEdgeStyle({ ...item, theme }).stroke
      )
    )
  }
}

/** Most items of a large graph share their attributes and the result of a rule. */
function sharedColor<Style extends object>(
  baseOf: (key: string) => Style | undefined,
  resolve: (item: {
    readonly id: GraphId
    readonly attributes: Readonly<GraphAttributes>
    readonly baseStyle: Style | undefined
  }) => string
) {
  const known = new Map<unknown, Map<unknown, string>>()
  return ({
    id,
    key,
    attributes
  }: Pick<GraphNode, 'id' | 'key' | 'attributes'>): string => {
    const baseStyle = baseOf(key)
    let colors = known.get(attributes)
    if (!colors) known.set(attributes, (colors = new Map<unknown, string>()))
    let color = colors.get(baseStyle)
    if (color === undefined) {
      color = resolve({ id, attributes, baseStyle })
      colors.set(baseStyle, color)
    }
    return color
  }
}
