<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphFilter,
    type GraphFilterOptions,
    type GraphEngine,
    type GraphFilterHidden,
    type GraphFilterRanges,
    type GraphFilterHandle
  } from '@graphspotlight/engine'
  import { LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphFilterProps } from './props.js'

  const props: GraphFilterProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphFilterHandle | null>(null)

  const options = (source: GraphEngine): GraphFilterOptions => ({
    facets: props.facets,
    defaultHidden: props.defaultHidden,
    defaultRanges: props.defaultRanges,
    others: props.others,
    hideUnconnected: props.hideUnconnected,
    defaultOpen: props.defaultOpen,
    labels: props.labels,
    onHiddenChange: (hidden) => props.onhiddenChange?.(hidden),
    onRangesChange: (ranges) => props.onrangesChange?.(ranges),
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
        const attached = attachGraphFilter(target, source, options(source))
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

  export function getHidden(): GraphFilterHidden {
    return handle?.getHidden() ?? {}
  }
  export function setHidden(hidden: GraphFilterHidden): void {
    handle?.setHidden(hidden)
  }
  export function getRanges(): GraphFilterRanges {
    return handle?.getRanges() ?? {}
  }
  export function setRanges(ranges: GraphFilterRanges): void {
    handle?.setRanges(ranges)
  }
</script>

{#if props.position === 'static' || props.engine !== undefined}
  <div class={props.class} style={props.style}><div bind:this={element}></div></div>
{:else}
  <!-- An open list covers the details. -->
  <GraphPanel position={props.position ?? 'top-right'} class={props.class} style="z-index:{LIST_PANEL_Z_INDEX};{props.style ?? ''}">
    <div bind:this={element}></div>
  </GraphPanel>
{/if}
