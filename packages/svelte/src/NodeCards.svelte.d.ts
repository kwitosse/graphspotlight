import type { Component, Snippet } from 'svelte'
import type { GraphNodeContent } from '@graphspotlight/engine'
import type { NodeCard, NodeCardHost } from '@graphspotlight/engine/internal'

/** The cards of the `node` snippet, placed over the Canvas. */
declare const NodeCards: Component<{
  host: NodeCardHost
  cards: readonly NodeCard[]
  content: Snippet<[GraphNodeContent]>
}>
export default NodeCards
