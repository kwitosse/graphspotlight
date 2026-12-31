<script lang="ts">
  import { attachGraphLayoutPicker, type GraphLayoutPickerHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleLayoutPicker, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphLayoutPickerProps } from './props.js'

  const props: GraphLayoutPickerProps = $props()
  let control = $state<{ current(): GraphLayoutPickerHandle | null }>()
  export const { getChoice, setChoice } = forwardMethods(idleLayoutPicker, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphLayoutPicker} place={{ kind: 'corner', corner: 'top-left', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
