import type { Component } from 'svelte'
import type { GraphHandle, GraphProps } from './props.js'

/**
 * Interactive graph from nodes and edges. The parent element sets its size.
 *
 * @experimental
 */
declare const Graph: Component<GraphProps, GraphHandle>
export default Graph
