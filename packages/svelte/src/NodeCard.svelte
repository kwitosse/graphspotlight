<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import type { GraphNodeContent } from '@graphspotlight/engine'
  import type { NodeCard, NodeCardHost } from '@graphspotlight/engine/internal'

  const {
    host,
    card,
    content
  }: {
    host: NodeCardHost
    card: NodeCard
    content: Snippet<[GraphNodeContent]>
  } = $props()
  let element: HTMLElement

  $effect(() => untrack(() => host.attachCard(card.key, element)))
</script>

<div bind:this={element}>{@render content(card.node)}</div>
