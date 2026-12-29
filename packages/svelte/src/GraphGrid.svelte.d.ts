import type { Component } from 'svelte'
import type { GraphGridProps } from './props.js'

/**
 * A grid of dots or lines behind the graph. It moves and scales with the camera
 * and stays calm while people zoom. Exports leave it out unless they get
 * `backdrop: true`. Works with Canvas and WebGL.
 *
 * @experimental
 */
declare const GraphGrid: Component<GraphGridProps>
export default GraphGrid
