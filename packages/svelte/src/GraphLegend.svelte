<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphLegend,
    type GraphLegendHandle,
    type GraphLegendOptions
  } from '@graphspotlight/engine'
  import { PANEL_MAX_HEIGHT } from '@graphspotlight/engine/internal'
  import GraphPanel from './GraphPanel.svelte'
  import { getGraphEngine, graphHosts } from './host.js'
  import type { GraphLegendProps } from './props.js'

  const props: GraphLegendProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  const inside = $derived(props.engine === undefined)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphLegendHandle | null>(null)

  const options = (): GraphLegendOptions => ({
    sections: props.sections,
    label: props.label,
    labels: props.labels,
    onError: (error) => {
      if (engine) graphHosts.get(engine)?.onError(error)
    }
  })

  // The legend calls functions of the app. What they read is not a dependency
  // of these effects.
  $effect(() => {
    const target = element
    const source = engine
    if (!target || !source) return
    return untrack(() => {
      const attached = attachGraphLegend(target, source, options())
      handle = attached
      return () => {
        handle = null
        attached()
      }
    })
  })

  $effect(() => {
    const next = options()
    const current = handle
    untrack(() => current?.update(next))
  })
</script>

{#snippet legend()}
  <!-- Hidden until the graph is there. -->
  <div bind:this={element} style="display:none"></div>
{/snippet}

{#if inside}
  <!-- A long legend scrolls inside the graph. -->
  <GraphPanel
    position={props.position ?? 'top-right'}
    class={props.class}
    style="display:flex;max-height:{PANEL_MAX_HEIGHT};{props.style ?? ''}"
  >
    {@render legend()}
  </GraphPanel>
{:else}
  <div class={props.class} style={props.style}>{@render legend()}</div>
{/if}
