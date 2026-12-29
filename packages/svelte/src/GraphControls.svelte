<script lang="ts">
  import { untrack } from 'svelte'
  import {
    attachGraphControls,
    type GraphControlsHandle,
    type GraphControlsOptions
  } from '@graphspotlight/engine'
  import GraphPanel from './GraphPanel.svelte'
  import { getGraphEngine, graphHosts } from './host.js'
  import type { GraphControlsProps } from './props.js'

  const props: GraphControlsProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  let element = $state<HTMLElement>()
  let handle = $state.raw<GraphControlsHandle | null>(null)

  const options = (): GraphControlsOptions => ({
    orientation: props.orientation,
    showZoom: props.showZoom,
    showFitToView: props.showFitToView,
    showMove: props.showMove,
    showFullScreen: props.showFullScreen,
    fitOptions: props.fitOptions,
    labels: props.labels,
    onViewportChange: (viewport) => {
      if (engine) graphHosts.get(engine)?.onViewportChange(viewport)
    }
  })

  $effect(() => {
    if (!element || !engine) return
    const attached = attachGraphControls(element, engine, untrack(options))
    handle = attached
    return () => {
      handle = null
      attached()
    }
  })

  $effect(() => {
    handle?.update(options())
  })
</script>

<GraphPanel position={props.position ?? 'bottom-left'} class={props.class} style={props.style}>
  <!-- Hidden until the graph is there. -->
  <div bind:this={element} style="display:none">{@render props.children?.()}</div>
</GraphPanel>
