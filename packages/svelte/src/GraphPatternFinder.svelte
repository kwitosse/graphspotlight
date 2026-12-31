<script lang="ts">
  import { attachGraphPatternFinder, type GraphPatternFinderHandle } from '@graphspotlight/engine'
  import { forwardMethods, idlePatternFinder, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphPatternFinderProps } from './props.js'

  const props: GraphPatternFinderProps = $props()
  let control = $state<{ current(): GraphPatternFinderHandle | null }>()
  export const { open, close } = forwardMethods(idlePatternFinder, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphPatternFinder} place={{ kind: 'corner', corner: 'top-left', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
