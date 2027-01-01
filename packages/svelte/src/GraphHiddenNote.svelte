<script lang="ts">
  import { attachGraphHiddenNote } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphHiddenNoteProps } from './props.js'

  const props: GraphHiddenNoteProps = $props()
</script>

<Control {props} attach={attachGraphHiddenNote} place={{ kind: 'corner', corner: 'bottom' }} />
