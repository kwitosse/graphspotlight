import type { Component } from 'svelte'
import type {
  GraphLayoutPickerExports,
  GraphLayoutPickerProps
} from './props.js'

/**
 * A list of layouts from which people choose how the graph is arranged.
 *
 * @experimental
 */
declare const GraphLayoutPicker: Component<
  GraphLayoutPickerProps,
  GraphLayoutPickerExports
>
export default GraphLayoutPicker
