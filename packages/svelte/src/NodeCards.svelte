<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import type { GraphNodeContent } from '@graphspotlight/engine'
  import { CARD_AREA_STYLE, CARD_GROUP, CARD_LAYER_STYLE, type NodeCardGroup, type NodeCardHost } from '@graphspotlight/engine/internal'
  import Card from './NodeCard.svelte'

  const {
    host,
    groups,
    content
  }: {
    host: NodeCardHost
    groups: readonly NodeCardGroup[]
    content: Snippet<[GraphNodeContent]>
  } = $props()
  let layer: HTMLElement

  $effect(() => untrack(() => host.attachLayer(layer)))
</script>

<div style={CARD_AREA_STYLE}>
  <div bind:this={layer} style={CARD_LAYER_STYLE}>
    {#each groups as group (group.key)}
      <div style={CARD_GROUP}>
        {#each group.cards as card (card.key)}
          <Card {host} {card} {content} />
        {/each}
      </div>
    {/each}
  </div>
</div>
