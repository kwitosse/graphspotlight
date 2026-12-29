<script lang="ts">
  import { untrack } from 'svelte'
  import {
    Graph,
    GraphEdgeContent,
    type GraphEdgeContentItem,
    type GraphEdgeContentProps,
    type GraphProps
  } from '@graphspotlight/svelte'

  interface Inputs extends Partial<GraphProps>, Omit<GraphEdgeContentProps, 'children' | 'engine'> {
    readonly note?: string
  }
  const { initial }: { initial: Inputs & Pick<GraphProps, 'graph'> } = $props()
  let current = $state.raw(untrack(() => initial))
  const { note = '', when, at, fixedSize, keepLabel, ...props } = $derived(current)

  export function update(next: Inputs) {
    current = { ...current, ...next }
  }
</script>

{#snippet content(edge: GraphEdgeContentItem)}
  <button type="button">{edge.label}{note}{edge.selected ? ' *' : ''}</button>
{/snippet}

<Graph {...props}>
  <GraphEdgeContent {when} {at} {fixedSize} {keepLabel} children={content} />
</Graph>
