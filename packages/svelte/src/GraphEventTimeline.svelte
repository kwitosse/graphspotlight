<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphEventTimeline,
    type GraphEventTimelineHandle,
    type GraphEventTimelineOptions
  } from '@graphspotlight/event-timeline'
  import type { GraphEngine, GraphTime } from '@graphspotlight/engine'
  import type { GraphEventTimelineProps } from './event-timeline-props.js'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'

  const props: GraphEventTimelineProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphEventTimelineHandle | null>(null)

  const options = (source: GraphEngine): GraphEventTimelineOptions => ({
    edgeTime: props.edgeTime,
    groupBy: props.groupBy,
    defaultSort: props.defaultSort,
    defaultPinned: props.defaultPinned,
    defaultRange: props.defaultRange,
    fadeOutside: props.fadeOutside,
    formatTime: props.formatTime,
    labels: props.labels,
    onRangeChange: (range) => props.onrangeChange?.(range),
    onPinnedChange: (nodeIds) => props.onpinnedChange?.(nodeIds),
    ...reportsOf(source)
  })

  // The control calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const target = element
    const source = engine
    if (!target || !source) return
    return untrack(() => {
      try {
        const attached = attachGraphEventTimeline(target, source, options(source))
        handle = attached
        return () => {
          handle = null
          attached()
        }
      } catch (error) {
        reportsOf(source).onError(error)
      }
    })
  })

  $effect(() => {
    if (!engine) return
    const next = options(engine)
    const current = handle
    untrack(() => current?.update(next))
  })

  export function getRange(): readonly [number, number] | null {
    return handle?.getRange() ?? null
  }
  export function setRange(range: readonly [GraphTime, GraphTime]): void {
    handle?.setRange(range)
  }
  export function showAll(): void {
    handle?.showAll()
  }
</script>

<div class={props.class} style="height:100%;{props.style ?? ''}"><div bind:this={element}></div></div>
