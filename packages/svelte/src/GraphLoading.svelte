<script lang="ts">
  import { attachGraphLoading } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphLoadingProps } from './props.js'

  const props: GraphLoadingProps = $props()
</script>

<Control
  {props}
  attach={attachGraphLoading}
  place={{ kind: 'element' }}
  hidden="visibility:hidden"
  content={props.children}
/>
