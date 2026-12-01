<script lang="ts">
  import { Graph } from '@graphspotlight/svelte'
  import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
  import type { GraphEngine } from '@graphspotlight/engine'
  import type { RawGraph } from '@graphspotlight/core'

  const initial: RawGraph = {
    nodes: [{ id: 'api', label: 'API' }, { id: 'worker', label: 'Worker' }],
    edges: [{ id: 'calls', source: 'api', target: 'worker' }]
  }
  const expanded: RawGraph = {
    ...initial,
    nodes: [...initial.nodes, { id: 'queue', label: 'Queue' }],
    edges: [...(initial.edges ?? []), { id: 'dispatch', source: 'worker', target: 'queue' }]
  }
  const createLayout = () => createBrowserWorkerForceLayout({ iterations: 12 })
  let graph = $state.raw(initial)
  let mounted = $state(true)
  let selected = $state('None')
  let error = $state('')
  let graphEvent = $state('None')
  let viewportZoom = $state('No wheel input')
  function toggle() {
    if (mounted) delete window.graphspotlightExample
    mounted = !mounted
  }
  function ready(engine: GraphEngine) {
    window.graphspotlightExample = engine
  }
</script>

<h1>Svelte graph</h1>
<button onclick={toggle}>{mounted ? 'Unmount graph' : 'Mount graph'}</button>
<button onclick={() => (graph = expanded)}>Add queue</button>
<output aria-label="Selection">{selected}</output>
<output aria-label="Graph event">{graphEvent}</output>
<output aria-label="Viewport zoom">{viewportZoom}</output>
{#if error}<p role="alert">{error}</p>{/if}
<div class="graph">
  {#if mounted}
    <Graph
      {graph}
      {createLayout}
      ariaLabel="Service dependency graph"
      ongraphEvent={(event) => (graphEvent = event.type)}
      onviewportChange={(viewport) => (viewportZoom = viewport.zoom.toFixed(3))}
      onready={ready}
      onselectionChange={(state) => (selected = state.selectedNodeIds.join(', ') || 'None')}
      onerror={(cause) => (error = String(cause))}
    />
  {/if}
</div>

<style>
  .graph { width: min(100%, 48rem); height: 22rem; border: 1px solid; }
</style>
