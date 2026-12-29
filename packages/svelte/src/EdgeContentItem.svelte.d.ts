import type { Component, Snippet } from 'svelte'
import type { GraphEdgeContentItem } from '@graphspotlight/engine'
import type {
  EdgeContentEntry,
  EdgeContentHost
} from '@graphspotlight/engine/internal'

declare const EdgeContentItem: Component<{
  host: EdgeContentHost
  entry: EdgeContentEntry
  content: Snippet<[GraphEdgeContentItem]> | undefined
}>
export default EdgeContentItem
