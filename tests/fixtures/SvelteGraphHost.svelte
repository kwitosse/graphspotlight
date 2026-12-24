<script lang="ts">
  import { untrack } from 'svelte'
  import { Graph, type GraphHandle, type GraphProps } from '@graphspotlight/svelte'

  const { initial }: { initial: GraphProps } = $props()
  let current = $state.raw(untrack(() => initial))

  let graph = $state<GraphHandle>()
  export const handle = () => graph

  export function update(next: Partial<GraphProps>) {
    current = { ...current, ...next }
  }
</script>

<Graph bind:this={graph} {...current} />
