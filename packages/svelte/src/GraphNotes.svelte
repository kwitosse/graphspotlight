<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphNotes,
    type GraphEngine,
    type GraphNotesHandle,
    type GraphNotesOptions
  } from '@graphspotlight/engine'
  import type { GraphAnnotationAnchor } from '@graphspotlight/renderer'
  import { LIST_PANEL_Z_INDEX } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphNotesProps } from './props.js'

  const props: GraphNotesProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphNotesHandle | null>(null)

  const options = (source: GraphEngine): GraphNotesOptions => ({
    notes: props.notes,
    types: props.types,
    author: props.author,
    readOnly: props.readOnly,
    defaultOpen: props.defaultOpen,
    defaultState: props.defaultState,
    defaultSort: props.defaultSort,
    openGroups: props.openGroups,
    formatTime: props.formatTime,
    layer: props.layer,
    labels: props.labels,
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
        const attached = attachGraphNotes(target, source, options(source))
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

  export function goTo(id: string): void {
    handle?.goTo(id)
  }
  export function add(anchor?: GraphAnnotationAnchor): void {
    handle?.add(anchor)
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
