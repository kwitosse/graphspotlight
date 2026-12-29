import type { Component } from 'svelte'
import type { GraphEdgeContentProps } from './props.js'

/**
 * Your own content on edges, for example a button, a badge or a field. Its
 * snippet gets the edge. It follows the line when the camera or a node moves. A
 * click on it is a click on the edge, except on its buttons, links and fields.
 * Put it inside `Graph`, more than once for content at several places of a line.
 *
 * The drawn name of an edge with content is hidden. Exported images do not
 * contain the content. Works with Canvas and WebGL.
 *
 * @experimental
 */
declare const GraphEdgeContent: Component<GraphEdgeContentProps>
export default GraphEdgeContent
