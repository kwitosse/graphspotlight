import type { Component } from 'svelte'
import type { GraphAnalysisExports, GraphAnalysisProps } from './props.js'

/**
 * A menu of questions about the graph, such as which nodes connect the others.
 * The answer colors or sizes the graph, with a legend, one sentence that explains
 * it, and a list that leads to the first ten. It counts only what filters leave
 * visible.
 *
 * @experimental
 */
declare const GraphAnalysis: Component<GraphAnalysisProps, GraphAnalysisExports>
export default GraphAnalysis
