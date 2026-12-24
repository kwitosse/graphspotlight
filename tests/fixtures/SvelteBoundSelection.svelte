<script lang="ts">
  import { Graph, type GraphProps } from '@graphspotlight/svelte'

  const {
    initial,
    accepts = () => true
  }: { initial: GraphProps; accepts?: () => boolean } = $props()
  let selection = $state<GraphProps['selection']>()

  export function current() {
    return selection
  }
</script>

<Graph
  {...initial}
  bind:selection={
    () => selection,
    (next) => {
      if (accepts()) selection = next
    }
  }
/>
