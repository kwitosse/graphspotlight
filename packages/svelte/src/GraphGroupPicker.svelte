<script lang="ts">
  import { attachGraphGroupPicker, type GraphGroupPickerHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleGroupPicker, LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphGroupPickerProps } from './props.js'

  const props: GraphGroupPickerProps = $props()
  let control = $state<{ current(): GraphGroupPickerHandle | null }>()
  export const { getGrouping, setGrouping } = forwardMethods(idleGroupPicker, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphGroupPicker} place={{ kind: 'corner', corner: 'top-left', style: `z-index:${LIST_PANEL_Z_INDEX};` }} />
