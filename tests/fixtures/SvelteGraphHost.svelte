<script lang="ts">
  import { untrack } from 'svelte'
  import { Graph, type GraphProps } from '@graphspotlight/svelte'

  const { initial }: { initial: GraphProps } = $props()
  let current = $state.raw(untrack(() => initial))

  export function update(next: Partial<GraphProps>) {
    current = { ...current, ...next }
  }
</script>

<Graph {...current} />
