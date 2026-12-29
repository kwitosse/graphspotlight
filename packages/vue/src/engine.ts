import type { GraphEngine as Engine } from '@graphspotlight/engine'

/**
 * The engine behind a mounted graph. Functions such as the `items` of a context
 * menu get it, and you can call its methods from your own buttons.
 *
 * @experimental
 */
export type GraphEngine<NodeData = unknown, EdgeData = unknown> = Engine<
  NodeData,
  EdgeData
>
