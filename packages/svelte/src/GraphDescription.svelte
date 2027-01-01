<script lang="ts">
  import { attachGraphDescription } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphDescriptionProps } from './props.js'

  const props: GraphDescriptionProps = $props()
</script>

<Control {props} attach={attachGraphDescription} place={{ kind: 'corner', corner: 'bottom-left' }} />
