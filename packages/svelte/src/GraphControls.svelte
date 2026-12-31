<script lang="ts">
  import { attachGraphControls } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphControlsProps } from './props.js'

  const props: GraphControlsProps = $props()
</script>

<Control
  {props}
  attach={attachGraphControls}
  place={{ kind: 'corner', corner: 'bottom-left', always: true }}
  hidden="display:none"
  content={props.children}
/>
