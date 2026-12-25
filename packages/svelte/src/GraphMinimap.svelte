<script lang="ts">
  import { untrack } from 'svelte'
  import {
    installGraphExtension
  } from '@graphspotlight/engine'
  import {
    missingLayersError
  } from '@graphspotlight/engine/internal'
  import {
    createMinimapPlugin,
    type MinimapAppearance,
    type MinimapPlugin
  } from '@graphspotlight/layer-minimap'
  import GraphPanel from './GraphPanel.svelte'
  import { getGraphEngine, graphHosts } from './host.js'
  import type { GraphMinimapProps } from './props.js'

  const DEFAULT_APPEARANCE: MinimapAppearance = { nodeMode: 'graph' }

  const props: GraphMinimapProps = $props()
  const surrounding = getGraphEngine()
  const engine = $derived(props.engine ?? surrounding.current)
  // Unchanged values must not install the minimap again.
  const width = $derived(props.width ?? 180)
  const height = $derived(props.height ?? 120)
  const label = $derived(props.label)
  const appearance = $derived(props.appearance ?? DEFAULT_APPEARANCE)
  let container = $state<HTMLElement>()
  let plugin = $state.raw<MinimapPlugin | null>(null)

  $effect(() => {
    const host = engine && graphHosts.get(engine)
    if (!container || !engine || !host) return
    if (host.layers === null) {
      host.onError(missingLayersError('GraphMinimap'))
      return
    }
    const installed = createMinimapPlugin({
      renderer: host.layers,
      container,
      width,
      height,
      label,
      compact: true,
      appearance: untrack(() => appearance),
      onViewportChange: (viewport) => host.onViewportChange(viewport)
    })
    const source = engine
    const handle = untrack(() => installGraphExtension(source, installed))
    plugin = installed
    return () => {
      plugin = null
      handle.dispose()
    }
  })

  $effect(() => {
    plugin?.setAppearance(appearance)
  })
</script>

<GraphPanel position={props.position ?? 'bottom-right'} class={props.class} style={props.style}>
  <div bind:this={container}></div>
</GraphPanel>
