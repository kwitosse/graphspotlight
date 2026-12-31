<script lang="ts">
  import { attachGraphFilter, type GraphFilterHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleFilter, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphFilterProps } from './props.js'

  const props: GraphFilterProps = $props()
  let control = $state<{ current(): GraphFilterHandle | null }>()
  export const { getHidden, setHidden, getRanges, setRanges } = forwardMethods(idleFilter, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphFilter} place={{ kind: 'corner', corner: 'top-right', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
