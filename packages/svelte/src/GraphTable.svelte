<script lang="ts">
  import { attachGraphTable } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphTableProps } from './props.js'

  const props: GraphTableProps = $props()
</script>

<Control {props} attach={attachGraphTable} place={{ kind: 'element', style: 'height:100%;' }} />
