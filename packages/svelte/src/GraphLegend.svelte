<script lang="ts">
  import { attachGraphLegend } from '@graphspotlight/engine'
  import { PANEL_MAX_HEIGHT } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphLegendProps } from './props.js'

  const props: GraphLegendProps = $props()
</script>

<!-- A long legend scrolls inside the graph. -->
<Control {props} attach={attachGraphLegend} place={{ kind: 'corner', corner: 'top-right', style: `display:flex;max-height:${PANEL_MAX_HEIGHT};` }} hidden="display:none" />
