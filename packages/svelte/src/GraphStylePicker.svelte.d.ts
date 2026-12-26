import type { Component } from 'svelte'
import type { GraphStylePickerExports, GraphStylePickerProps } from './props.js'

/**
 * Two menus with which people choose what the colors and sizes in the graph
 * show, each with its legend.
 *
 * @experimental
 */
declare const GraphStylePicker: Component<
  GraphStylePickerProps,
  GraphStylePickerExports
>
export default GraphStylePicker
