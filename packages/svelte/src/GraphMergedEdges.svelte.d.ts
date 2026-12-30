import type { Component } from 'svelte'
import type { GraphMergedEdgesExports, GraphMergedEdgesProps } from './props.js'

/**
 * Draws all edges in one direction between the same two nodes as one line that
 * gets wider with their number. A double click shows each of them. Your graph
 * stays as it is. Put it inside `Graph`. Works with every renderer.
 *
 * @experimental
 */
declare const GraphMergedEdges: Component<
  GraphMergedEdgesProps,
  GraphMergedEdgesExports
>
export default GraphMergedEdges
