<script lang="ts">
  import { DemoGraph, demoActions, demoBindings } from './demo-bindings'
  import type { GraphEngine } from '@graphspotlight/engine'
  import type { RawGraph } from '@graphspotlight/core'

  const initial: RawGraph = {
    nodes: [
      { id: 'api', label: 'API' },
      { id: 'web', label: 'Web shop' },
      { id: 'worker', label: 'Worker' },
      { id: 'orders', label: 'Orders' },
      { id: 'mail', label: 'Mail' }
    ],
    edges: [
      { id: 'visits', source: 'web', target: 'api' },
      { id: 'calls', source: 'api', target: 'worker' },
      { id: 'reads', source: 'api', target: 'orders' },
      { id: 'sends', source: 'worker', target: 'mail' }
    ]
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
  let imageSize = $state('None')
  let handle = $state<ReturnType<typeof DemoGraph>>()
  const actions = demoActions(() => handle)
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
<button data-embed-hide onclick={toggle}>{mounted ? 'Unmount graph' : 'Mount graph'}</button>
<button onclick={() => update(expanded)}>Add queue</button>
<span class="selection">Selected: {selected}</span>
<button data-embed-hide onclick={() => update(invalid)}>Submit duplicate node</button>
<button data-embed-hide onclick={() => update(initial)}>Restore graph</button>
<label data-embed-hide><input type="checkbox" bind:checked={hideQueue} /> Hide queue</label>
<button data-embed-hide onclick={actions.showApi}>Go to API</button>
<button data-embed-hide onclick={actions.showAll}>Show all</button>
<button data-embed-hide onclick={() => (imageSize = actions.imageSize())}>Measure image</button>
{#if error}<p role="alert">{error}</p>{/if}
<div class="graph">
  {#if mounted}
    <DemoGraph
      bind:this={handle}
      {...demoBindings(graph, hideQueue, {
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
<!-- These texts change in use. Above the graph they would move it. -->
<output data-embed-hide aria-label="Image size">{imageSize}</output>
<output data-embed-hide aria-label="Selection">{selected}</output>
<output data-embed-hide aria-label="Opened node">{opened}</output>
<output data-embed-hide aria-label="Graph event">{graphEvent}</output>
<output data-embed-hide aria-label="Viewport zoom">{viewportZoom}</output>
