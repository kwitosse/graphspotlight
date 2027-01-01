import type { Component, Snippet } from 'svelte'
import type { GraphNodeContent } from '@graphspotlight/engine'
import type {
  NodeCardGroup,
  NodeCardHost
} from '@graphspotlight/engine/internal'

/** The cards of the `node` snippet, placed over the Canvas. */
declare const NodeCards: Component<{
  host: NodeCardHost
  groups: readonly NodeCardGroup[]
  content: Snippet<[GraphNodeContent]>
}>
export default NodeCards
