import type { Component } from 'svelte'
import type { GraphResultListProps } from './props.js'

/**
 * A list of results, such as search hits or a path, with a button for each and
 * messages for screen readers. It shows what you pass and never selects
 * anything itself. It also works outside `Graph`.
 *
 * @experimental
 */
declare const GraphResultList: Component<GraphResultListProps>
export default GraphResultList
