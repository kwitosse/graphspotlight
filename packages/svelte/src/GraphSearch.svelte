<script lang="ts">
  import { attachGraphSearch, type GraphSearchHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleSearch, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphSearchProps } from './props.js'

  const props: GraphSearchProps = $props()
  let control = $state<{ current(): GraphSearchHandle | null }>()
  export const { focus } = forwardMethods(idleSearch, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphSearch} place={{ kind: 'corner', corner: 'top-left', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
