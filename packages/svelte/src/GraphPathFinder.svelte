<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphPathFinder,
    type GraphEngine,
    type GraphPathFinderHandle,
    type GraphPathFinderOptions
  } from '@graphspotlight/engine'
  import type { GraphId } from '@graphspotlight/core'
  import { LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphPathFinderProps } from './props.js'

  const props: GraphPathFinderProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphPathFinderHandle | null>(null)

  const options = (source: GraphEngine): GraphPathFinderOptions => ({
    sourceId: props.sourceId,
    targetId: props.targetId,
    moreIds: props.moreIds,
    connect: props.connect,
    direction: props.direction,
    weight: props.weight,
    formatWeight: props.formatWeight,
    maxSteps: props.maxSteps,
    maxPaths: props.maxPaths,
    fitToView: props.fitToView,
    openGroups: props.openGroups,
    defaultOpen: props.defaultOpen,
    labels: props.labels,
    onPathChange: (change) => props.onpathChange?.(change),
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
        const attached = attachGraphPathFinder(target, source, options(source))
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

  export function open(ends?: {
    readonly sourceId?: GraphId | null
    readonly targetId?: GraphId | null
    readonly moreIds?: readonly GraphId[]
  }): void {
    handle?.open(ends)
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
