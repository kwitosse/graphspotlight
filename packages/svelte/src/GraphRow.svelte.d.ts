import type { Component } from 'svelte'
import type { GraphRowProps } from './props.js'

/**
 * A row of a card in the `node` snippet that edges can connect to. An edge names
 * it in its attributes `sourceRow` and `targetRow`. The line ends beside the row
 * and follows when the card changes.
 *
 * A click on a row highlights everything that leads to it and everything that
 * it leads to. Style the rows with `[data-selected]` and `[data-on-path]`. In a
 * selected node, the Tab key reaches the rows, and Enter selects one.
 *
 * @experimental
 */
declare const GraphRow: Component<GraphRowProps>
export default GraphRow
