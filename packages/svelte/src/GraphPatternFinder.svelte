<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphPatternFinder,
    type GraphEngine,
    type GraphPatternFinderHandle,
    type GraphPatternFinderOptions,
    type GraphPatternFinderTarget
  } from '@graphspotlight/engine'
  import { LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphPatternFinderProps } from './props.js'

  const props: GraphPatternFinderProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphPatternFinderHandle | null>(null)

  const options = (source: GraphEngine): GraphPatternFinderOptions => ({
    find: props.find,
    shapes: props.shapes,
    fields: props.fields,
    defaultFields: props.defaultFields,
    maxMatches: props.maxMatches,
    fitToView: props.fitToView,
    openGroups: props.openGroups,
    defaultOpen: props.defaultOpen,
    labels: props.labels,
    onMatchChange: (change) => props.onmatchChange?.(change),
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
        const attached = attachGraphPatternFinder(target, source, options(source))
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

  export function open(target?: GraphPatternFinderTarget): void {
    handle?.open(target)
  }
  export function close(): void {
    handle?.close()
  }
</script>

{#if props.position === 'static' || props.engine !== undefined}
  <div class={props.class} style={props.style}><div bind:this={element}></div></div>
{:else}
  <!-- An open list covers the details. -->
  <GraphPanel position={props.position ?? 'top-left'} class={props.class} style="z-index:{LIST_PANEL_Z_INDEX};{props.style ?? ''}">
    <div bind:this={element}></div>
  </GraphPanel>
{/if}
