<script lang="ts">
  import { attachGraphPathFinder, type GraphPathFinderHandle } from '@graphspotlight/engine'
  import { forwardMethods, idlePathFinder, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphPathFinderProps } from './props.js'

  const props: GraphPathFinderProps = $props()
  let control = $state<{ current(): GraphPathFinderHandle | null }>()
  export const { open, close } = forwardMethods(idlePathFinder, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphPathFinder} place={{ kind: 'corner', corner: 'top-left', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
