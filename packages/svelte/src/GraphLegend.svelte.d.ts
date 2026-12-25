import type { Component } from 'svelte'
import type { GraphLegendProps } from './props.js'

/**
 * Explains colors, sizes and lines. Pointing at an entry highlights its nodes
 * or edges, and a click hides them.
 *
 * @experimental
 */
declare const GraphLegend: Component<GraphLegendProps>
export default GraphLegend
