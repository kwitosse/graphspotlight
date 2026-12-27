<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphHiddenNote,
    type GraphHiddenNoteOptions,
    type GraphEngine,
    type GraphHiddenNoteHandle
  } from '@graphspotlight/engine'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphHiddenNoteProps } from './props.js'

  const props: GraphHiddenNoteProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphHiddenNoteHandle | null>(null)

  const options = (source: GraphEngine): GraphHiddenNoteOptions => ({
    filtered: props.filtered,
    labels: props.labels,
    onHiddenItemsChange: (items) => props.onhiddenItemsChange?.(items),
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
        const attached = attachGraphHiddenNote(target, source, options(source))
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
</script>

{#if props.position === 'static' || props.engine !== undefined}
  <div class={props.class} style={props.style}><div bind:this={element}></div></div>
{:else if props.position === undefined || props.position === 'bottom'}
  <GraphPanel
    position="bottom-left"
    class={props.class}
    style="right:12px;width:fit-content;margin:0 auto;{props.style ?? ''}"
  >
    <div bind:this={element}></div>
  </GraphPanel>
{:else}
  <GraphPanel position={props.position} class={props.class} style={props.style}>
    <div bind:this={element}></div>
  </GraphPanel>
{/if}
