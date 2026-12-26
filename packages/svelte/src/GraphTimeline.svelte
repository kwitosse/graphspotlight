<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphTimeline,
    type GraphTime,
    type GraphTimelineHandle,
    type GraphTimelineOptions
  } from '@graphspotlight/engine'
  import { getGraphEngine, graphHosts } from './host.js'
  import type { GraphTimelineProps } from './props.js'

  const props: GraphTimelineProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  const inside = $derived(props.engine === undefined)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphTimelineHandle | null>(null)

  const report = (error: unknown) => {
    if (engine) graphHosts.get(engine)?.onError(error)
  }
  const options = (): GraphTimelineOptions => ({
    nodeTime: props.nodeTime,
    edgeTime: props.edgeTime,
    range: props.range,
    step: props.step,
    defaultTime: props.defaultTime,
    selectSpan: props.selectSpan,
    defaultSpan: props.defaultSpan,
    compareSelection: props.compareSelection,
    autoPlay: props.autoPlay,
    playDurationMs: props.playDurationMs,
    formatTime: props.formatTime,
    labels: props.labels,
    onTimeChange: (time) => props.ontimeChange?.(time),
    onSpanChange: (span) => props.onspanChange?.(span),
    onPlayingChange: (playing) => props.onplayingChange?.(playing),
    onError: report
  })

  // The timeline calls functions of the app. What they read is not a
  // dependency of these effects.
  $effect(() => {
    const target = element
    const source = engine
    if (!target || !source) return
    return untrack(() => {
      try {
        const attached = attachGraphTimeline(target, source, options())
        handle = attached
        return () => {
          handle = null
          attached()
        }
      } catch (error) {
        report(error)
      }
    })
  })

  $effect(() => {
    const next = options()
    const current = handle
    untrack(() => current?.update(next))
  })

  export function play(): void {
    handle?.play()
  }
  export function pause(): void {
    handle?.pause()
  }
  export function isPlaying(): boolean {
    return handle?.isPlaying() ?? false
  }
  export function getTime(): number | null {
    return handle?.getTime() ?? null
  }
  export function setTime(time: GraphTime): void {
    handle?.setTime(time)
  }
  export function getSpan(): readonly [number, number] | null {
    return handle?.getSpan() ?? null
  }
  export function setSpan(span: readonly [GraphTime, GraphTime]): void {
    handle?.setSpan(span)
  }
</script>

<!-- Above the layers of the renderer. -->
<div
  class={props.class}
  style="{inside ? 'position:absolute;right:12px;bottom:12px;left:12px;z-index:100;' : ''}{props.style ?? ''}"
>
  <!-- Hidden until the graph is there. -->
  <div bind:this={element} style="display:none"></div>
</div>
