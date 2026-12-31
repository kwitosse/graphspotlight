<script lang="ts">
  import { attachGraphMergedEdges, type GraphMergedEdgesHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleMergedEdges } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphEngine, GraphMergedEdgesOptions } from '@graphspotlight/engine'
  import type { GraphMergedEdgesProps } from './props.js'

  const props: GraphMergedEdgesProps = $props()
  let control = $state<{ current(): GraphMergedEdgesHandle | null }>()
  export const { open, close, getOpened } = forwardMethods(idleMergedEdges, () => control?.current() ?? null)
  const attach = (_element: HTMLElement, engine: GraphEngine, options: GraphMergedEdgesOptions) =>
    attachGraphMergedEdges(engine, options)
</script>

<Control bind:this={control} {props} {attach} place={{ kind: 'none' }} />
