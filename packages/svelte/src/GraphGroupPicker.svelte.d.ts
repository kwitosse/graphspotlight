import type { Component } from 'svelte'
import type { GraphGroupPickerExports, GraphGroupPickerProps } from './props.js'

/**
 * A menu with which people group the nodes by a field of your data, and by a
 * second one inside of the first. `None` brings the graph back as it was. Add
 * `getGroupMenuItems` to a `GraphContextMenu` for groups from a selection. Needs
 * the Canvas renderer.
 *
 * @experimental
 */
declare const GraphGroupPicker: Component<
  GraphGroupPickerProps,
  GraphGroupPickerExports
>
export default GraphGroupPicker
