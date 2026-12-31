<script lang="ts">
  import { attachGraphEventTimeline, type GraphEventTimelineHandle } from '@graphspotlight/event-timeline'
  import { forwardMethods } from '@graphspotlight/engine/internal'
  import Control from './Control.svelte'
  import type { GraphEventTimelineExports, GraphEventTimelineProps } from './event-timeline-props.js'

  const props: GraphEventTimelineProps = $props()
  let control = $state<{ current(): GraphEventTimelineHandle | null }>()
  export const { getRange, setRange, showAll } = forwardMethods<GraphEventTimelineExports>({ getRange: () => null, setRange() {}, showAll() {} }, () => control?.current() ?? null)
</script>

<Control bind:this={control} {props} attach={attachGraphEventTimeline} place={{ kind: 'element', style: 'height:100%;' }} />
