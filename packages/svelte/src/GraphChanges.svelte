<script lang="ts">
  import { attachGraphChanges, type GraphChangesHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleChanges, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphChangesProps } from './props.js'

  const props: GraphChangesProps = $props()
  let control = $state<{ current(): GraphChangesHandle | null }>()
  export const { next, previous, setVersion } = forwardMethods(idleChanges, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphChanges} place={{ kind: 'corner', corner: 'top-left', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
