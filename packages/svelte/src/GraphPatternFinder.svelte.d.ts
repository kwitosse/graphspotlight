import type { Component } from 'svelte'
import type {
  GraphPatternFinderExports,
  GraphPatternFinderProps
} from './props.js'

/**
 * A button that finds all places with the same structure, like some nodes or a shape.
 *
 * @experimental
 */
declare const GraphPatternFinder: Component<
  GraphPatternFinderProps,
  GraphPatternFinderExports
>
export default GraphPatternFinder
