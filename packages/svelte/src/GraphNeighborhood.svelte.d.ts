import type { Component } from 'svelte'
import type { GraphNeighborhoodProps } from './props.js'

/**
 * Shows only what is within a number of steps of a node, and hides or fades the
 * rest. Nodes keep their places, and the camera returns when it ends.
 *
 * @experimental
 */
declare const GraphNeighborhood: Component<GraphNeighborhoodProps>
export default GraphNeighborhood
