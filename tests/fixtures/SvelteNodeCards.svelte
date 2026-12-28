<script lang="ts">
  import { untrack } from 'svelte'
  import { Graph, GraphRow, type GraphHandle, type GraphProps } from '@graphspotlight/svelte'

  interface Inputs extends Partial<GraphProps> {
    readonly hasCards?: boolean
    readonly note?: string
  }
  const { initial }: { initial: Inputs & Pick<GraphProps, 'graph'> } = $props()
  let current = $state.raw(untrack(() => initial))
  const { hasCards = true, note = '', ...props } = $derived(current)

  let view = $state<GraphHandle>()
  export const handle = () => view

  export function update(next: Inputs) {
    current = { ...current, ...next }
  }
</script>

{#snippet card(item: { label: string | null; selected: boolean; pinned: boolean; data?: { rows?: string[] } })}
  <b>{item.label}{note}{item.selected ? ' *' : ''}{item.pinned ? ' (pinned)' : ''}</b>
  {#each item.data?.rows ?? [] as id (id)}
    <GraphRow {id}>{id}</GraphRow>
  {/each}
{/snippet}

<Graph bind:this={view} {...props} node={hasCards ? card : undefined} />
