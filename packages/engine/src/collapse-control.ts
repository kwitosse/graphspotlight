import type { GraphId } from '@graphspotlight/core'

export interface CollapseControl<Id> {
  readonly id: Id
  readonly key: string
  readonly name: string
  readonly collapsed: boolean
  readonly text: string
  /** More about it, for example why something failed. */
  readonly title?: string
  /** Screen position of the left edge or the center. */
  readonly x: number
  readonly y: number
  readonly align: 'start' | 'center'
  /**
   * Of a button at a node. With `x`, the center of the node, the button can go
   * to its other side and gives way to names. Without it, the button stays.
   */
  readonly node?: { readonly id: GraphId; readonly x?: number }
  /** What the button shows. In a crowd, there is only room for the sign. */
  readonly shown?: string
}

// Keeps the click target large enough for touch around a small sign.
export const TARGET_PIXELS = 24
