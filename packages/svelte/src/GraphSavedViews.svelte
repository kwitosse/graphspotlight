<script lang="ts">
  import { attachGraphSavedViews, type GraphSavedViewsHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleSavedViews, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphSavedViewsProps } from './props.js'

  const props: GraphSavedViewsProps = $props()
  let control = $state<{ current(): GraphSavedViewsHandle | null }>()
  export const { save, open, getViews, setViews } = forwardMethods(idleSavedViews, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphSavedViews} place={{ kind: 'corner', corner: 'top-left', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
