<script lang="ts">
  import { attachGraphExpand, type GraphExpandHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleExpand } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphEngine, GraphExpandOptions } from '@graphspotlight/engine'
  import type { GraphExpandProps } from './props.js'

  const props: GraphExpandProps = $props()
  let control = $state<{ current(): GraphExpandHandle | null }>()
  export const { open, close, getOpened } = forwardMethods(idleExpand, () => control?.current() ?? null)
  const attach = (_element: HTMLElement, engine: GraphEngine, options: GraphExpandOptions) =>
    attachGraphExpand(engine, options)
</script>

<Control bind:this={control} {props} {attach} place={{ kind: 'none' }} />
