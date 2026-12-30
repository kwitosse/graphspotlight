<script lang="ts">
  import { untrack } from 'svelte'
  import { GraphResultList, type GraphResultListProps } from '@graphspotlight/svelte'

  const { initial }: { initial: GraphResultListProps } = $props()
  let current = $state.raw(untrack(() => initial))

  export function update(next: Partial<GraphResultListProps>) {
    current = { ...current, ...next }
  }
</script>

<GraphResultList {...current} />
