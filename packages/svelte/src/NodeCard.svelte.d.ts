import type { Component, Snippet } from 'svelte'
import type { GraphNodeContent } from '@graphspotlight/engine'
import type {
  NodeCard as Card,
  NodeCardHost
} from '@graphspotlight/engine/internal'

declare const NodeCard: Component<{
  host: NodeCardHost
  card: Card
  content: Snippet<[GraphNodeContent]>
}>
export default NodeCard
