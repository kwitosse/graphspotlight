<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import type { GraphEdgeContentItem } from '@graphspotlight/engine'
  import type { EdgeContentEntry, EdgeContentHost } from '@graphspotlight/engine/internal'

  const {
    host,
    entry,
    content
  }: {
    host: EdgeContentHost
    entry: EdgeContentEntry
    content: Snippet<[GraphEdgeContentItem]> | undefined
  } = $props()
  let element: HTMLElement

  $effect(() => untrack(() => host.attachItem(entry.key, element)))
</script>

<div bind:this={element}>{@render content?.(entry.edge)}</div>
