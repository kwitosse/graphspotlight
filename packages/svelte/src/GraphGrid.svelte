<script lang="ts">
  import { attachGraphGrid } from '@graphspotlight/engine'
  import Control from './Control.svelte'
  import type { GraphEngine, GraphGridOptions } from '@graphspotlight/engine'
  import type { GraphGridProps } from './props.js'

  const props: GraphGridProps = $props()
  const attach = (_element: HTMLElement, engine: GraphEngine, options: GraphGridOptions) =>
    attachGraphGrid(engine, options)
</script>

<Control {props} {attach} place={{ kind: 'none' }} />
