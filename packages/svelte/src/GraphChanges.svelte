<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphChanges,
    type GraphEngine,
    type GraphChangesHandle,
    type GraphChangesOptions,
    type GraphChangesVersion
  } from '@graphspotlight/engine'
  import { LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphChangesProps } from './props.js'

  const props: GraphChangesProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphChangesHandle | null>(null)

  const options = (source: GraphEngine): GraphChangesOptions => ({
    before: props.before,
    defaultVersion: props.defaultVersion,
    defaultUnchanged: props.defaultUnchanged,
    openGroups: props.openGroups,
    defaultOpen: props.defaultOpen,
    fields: props.fields,
    formatValue: props.formatValue,
    labels: props.labels,
    onChangesChange: (changes) => props.onchangesChange?.(changes),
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
        const attached = attachGraphChanges(target, source, options(source))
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

  export function next(): void {
    handle?.next()
  }
  export function previous(): void {
    handle?.previous()
  }
  export function setVersion(version: GraphChangesVersion): void {
    handle?.setVersion(version)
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
