import type { Component } from 'svelte'
import type { GraphContextMenuExports, GraphContextMenuProps } from './props.js'

/**
 * A menu for a right click, a long press or the menu key. Entries can have an
 * icon, a shortcut, a check mark and a submenu.
 *
 * @experimental
 */
declare const GraphContextMenu: Component<
  GraphContextMenuProps,
  GraphContextMenuExports
>
export default GraphContextMenu
