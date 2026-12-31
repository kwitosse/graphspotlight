<script lang="ts">
  import { attachGraphStylePicker, type GraphStylePickerHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleStylePicker, PANEL_MAX_HEIGHT } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphStylePickerProps } from './props.js'

  const props: GraphStylePickerProps = $props()
  let control = $state<{ current(): GraphStylePickerHandle | null }>()
  export const { getChoice, setChoice } = forwardMethods(idleStylePicker, () => control?.current() ?? null)
</script>

<!-- A long legend scrolls inside the graph. -->
<Control bind:this={control} {props} attach={attachGraphStylePicker} place={{ kind: 'corner', corner: 'top-right', style: `display:flex;max-height:${PANEL_MAX_HEIGHT};` }} />
