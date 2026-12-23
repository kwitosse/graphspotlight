<script lang="ts">
  import { DemoGraph, demoBindings } from './demo-bindings'
  import type { GraphEngine, GraphViewFilter } from '@graphspotlight/engine'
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
  const invalid: RawGraph = { nodes: [{ id: 'api' }, { id: 'api' }] }
  let graph = $state.raw(initial)
  let mounted = $state(true)
  let selected = $state('None')
  let opened = $state('None')
  let error = $state('')
  let graphEvent = $state('None')
  let viewportZoom = $state('No wheel input')
  let hideQueue = $state(false)
  const viewFilters = $derived<GraphViewFilter[]>(
    hideQueue
      ? [{ id: 'queue', kind: 'node-filter', predicate: ({ id }) => id !== 'queue' }]
      : []
  )
  function toggle() {
    if (mounted) delete window.graphspotlightExample
    mounted = !mounted
  }
  function update(next: RawGraph) {
    error = ''
    graph = next
  }
  function ready(engine: GraphEngine) {
    // Frame the node bodies and their labels, including after a phone rotates.
    const fit = () => engine.fitToView({ padding: 36, extent: 'rendered' })
    engine.onLifecycle('layout:completed', fit)
    engine.onLifecycle('render:after', ({ reasons }) => {
      if (reasons.includes('resize')) fit()
    })
    window.graphspotlightExample = engine
  }
</script>

<h1>Svelte graph</h1>
<button onclick={toggle}>{mounted ? 'Unmount graph' : 'Mount graph'}</button>
<button onclick={() => update(expanded)}>Add queue</button>
<button onclick={() => update(invalid)}>Submit duplicate node</button>
<button onclick={() => update(initial)}>Restore graph</button>
<label><input type="checkbox" bind:checked={hideQueue} /> Hide queue</label>
<output aria-label="Selection">{selected}</output>
<output aria-label="Opened node">{opened}</output>
<output aria-label="Graph event">{graphEvent}</output>
<output aria-label="Viewport zoom">{viewportZoom}</output>
{#if error}<p role="alert">{error}</p>{/if}
<div class="graph">
  {#if mounted}
    <DemoGraph
      {viewFilters}
      {...demoBindings(graph, {
        ongraphEvent: (event) => (graphEvent = event.type),
        onviewportChange: (viewport) => (viewportZoom = viewport.zoom.toFixed(3)),
        onready: ready,
        onselectionChange: (state) => (selected = state.selectedNodeIds.join(', ') || 'None'),
        onerror: (cause) => (error = String(cause)),
        onnodeDoubleClick: ({ nodeId }) => (opened = String(nodeId))
      })}
    />
  {/if}
</div>

<style>
  .graph { width: min(100%, 48rem); height: 22rem; border: 1px solid; }
</style>
