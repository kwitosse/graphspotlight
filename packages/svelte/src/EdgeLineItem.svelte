<svelte:options namespace="svg" />

<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import type { GraphEdgeLineItem } from '@graphspotlight/engine'
  import type { EdgeContentHost, EdgeLineEntry } from '@graphspotlight/engine/internal'

  const {
    host,
    entry,
    content
  }: {
    host: EdgeContentHost<unknown, GraphEdgeLineItem>
    entry: EdgeLineEntry
    content: Snippet<[GraphEdgeLineItem]> | undefined
  } = $props()
  let element: SVGGElement

  $effect(() => untrack(() => host.attachItem(entry.key, element)))
</script>

<g bind:this={element}>{@render content?.(entry.edge)}</g>
