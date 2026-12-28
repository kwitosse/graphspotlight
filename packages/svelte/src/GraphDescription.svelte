<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphDescription,
    type GraphDescriptionHandle,
    type GraphDescriptionOptions,
    type GraphEngine
  } from '@graphspotlight/engine'
  import GraphPanel from './GraphPanel.svelte'
  import { reportsOf } from './explore.js'
  import { getGraphEngine } from './host.js'
  import type { GraphDescriptionProps } from './props.js'

  const props: GraphDescriptionProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphDescriptionHandle | null>(null)

  const options = (source: GraphEngine): GraphDescriptionOptions => ({
    text: props.text,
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
        const attached = attachGraphDescription(target, source, options(source))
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
{:else}
  <GraphPanel position={props.position ?? 'bottom-left'} class={props.class} style={props.style}>
    <div bind:this={element}></div>
  </GraphPanel>
{/if}
