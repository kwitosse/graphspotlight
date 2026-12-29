import type { Component, Snippet } from 'svelte'
import type { GraphEdgeLineItem } from '@graphspotlight/engine'
import type {
  EdgeLineEntry,
  EdgeContentHost
} from '@graphspotlight/engine/internal'

declare const EdgeLineItem: Component<{
  host: EdgeContentHost<unknown, GraphEdgeLineItem>
  entry: EdgeLineEntry
  content: Snippet<[GraphEdgeLineItem]> | undefined
}>
export default EdgeLineItem
