<script lang="ts">
  import { attachGraphHistory, type GraphHistoryHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleHistory, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphHistoryProps } from './props.js'

  const props: GraphHistoryProps = $props()
  let control = $state<{ current(): GraphHistoryHandle | null }>()
  export const { back, forward, goTo, getState, setState, clear } = forwardMethods(idleHistory, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphHistory} place={{ kind: 'corner', corner: 'top', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
