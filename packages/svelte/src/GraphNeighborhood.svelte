<script lang="ts">
  import { attachGraphNeighborhood } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphEngine, GraphNeighborhoodOptions } from '@graphspotlight/engine'
  import type { GraphNeighborhoodProps } from './props.js'

  const props: GraphNeighborhoodProps = $props()
  const attach = (_element: HTMLElement, engine: GraphEngine, options: GraphNeighborhoodOptions) =>
    attachGraphNeighborhood(engine, options)
</script>

<Control {props} {attach} place={{ kind: 'none' }} />
