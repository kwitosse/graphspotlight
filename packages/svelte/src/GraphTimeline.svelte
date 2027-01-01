<script lang="ts">
  import { attachGraphTimeline, type GraphTimelineHandle } from '@graphspotlight/engine'
  import { forwardMethods, idleTimeline } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphTimelineProps } from './props.js'

  const props: GraphTimelineProps = $props()
  let control = $state<{ current(): GraphTimelineHandle | null }>()
  export const { play, pause, isPlaying, getTime, setTime, getSpan, setSpan } = forwardMethods(idleTimeline, () => control?.current() ?? null)

  // Above the layers of the renderer.
  const style = $derived(props.engine === undefined ? 'position:absolute;right:12px;bottom:12px;left:12px;z-index:100;' : '')
</script>

<Control bind:this={control} {props} attach={attachGraphTimeline} place={{ kind: 'element', style }} hidden="display:none" />
