<script lang="ts">
  import { attachGraphAnalysis, type GraphAnalysisHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleAnalysis } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphAnalysisProps } from './props.js'

  const props: GraphAnalysisProps = $props()
  let control = $state<{ current(): GraphAnalysisHandle | null }>()
  export const { ask, getQuestion } = forwardMethods(idleAnalysis, () => control?.current() ?? null)
</script>

<!-- A long answer scrolls. The buttons in the other corners stay free. -->
<Control bind:this={control} {props} attach={attachGraphAnalysis} place={{ kind: 'corner', corner: 'top-left', style: 'display:flex;max-height:max(50%, 100% - 160px);max-width:calc(100% - 108px);' }} />
