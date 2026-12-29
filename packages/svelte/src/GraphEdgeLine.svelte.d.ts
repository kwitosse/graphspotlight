import type { Component } from 'svelte'
import type { GraphEdgeLineProps } from './props.js'

/**
 * Your own SVG elements as the lines of edges. Its snippet gets the edge with
 * its `path` and both ends. The lines lie below the nodes and follow them.
 * Hovering, clicking and the keyboard work as with drawn lines. Put it inside
 * `Graph`, with `GraphEdgeContent` next to it for HTML such as buttons.
 *
 * Exported images show ordinary lines instead. Works with Canvas and WebGL.
 *
 * @experimental
 */
declare const GraphEdgeLine: Component<GraphEdgeLineProps>
export default GraphEdgeLine
