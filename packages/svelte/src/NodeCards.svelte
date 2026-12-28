<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import type { GraphNodeContent } from '@graphspotlight/engine'
  import { CARD_AREA_STYLE, CARD_LAYER_STYLE, type NodeCard, type NodeCardHost } from '@graphspotlight/engine/internal'
  import Card from './NodeCard.svelte'

  const {
    host,
    cards,
    content
  }: {
    host: NodeCardHost
    cards: readonly NodeCard[]
    content: Snippet<[GraphNodeContent]>
  } = $props()
  let layer: HTMLElement

  $effect(() => untrack(() => host.attachLayer(layer)))
</script>

<div style={CARD_AREA_STYLE}>
  <div bind:this={layer} style={CARD_LAYER_STYLE}>
    {#each cards as card (card.key)}
      <Card {host} {card} {content} />
    {/each}
  </div>
</div>
