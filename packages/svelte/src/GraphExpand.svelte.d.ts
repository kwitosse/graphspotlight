import type { Component } from 'svelte'
import type { GraphExpandExports, GraphExpandProps } from './props.js'

/**
 * Lets people grow the graph: a button on a node, or a double click, loads its
 * neighbors, shows them beside it and closes them again. Everything else keeps
 * its place. Put it inside `Graph`. The buttons need the Canvas or WebGL renderer.
 *
 * @experimental
 */
declare const GraphExpand: Component<GraphExpandProps, GraphExpandExports>
export default GraphExpand
