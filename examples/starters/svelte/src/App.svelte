<script lang="ts">
  import { Graph } from '@graphspotlight/svelte'
  import { createHierarchicalLayout } from '@graphspotlight/layouts'
  import { describe, graph } from './graph'

  // The layout runs again only when its options change.
  const layout = createHierarchicalLayout({ nodeSpacing: 100 })
  let details = $state(describe([]))
</script>

<!-- The graph fills its parent. Without a height it stays blank. -->
<div style="height: 70vh">
  <Graph
    {graph}
    {layout}
    fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
    ariaLabel="Service map"
    onselectionChange={({ selectedNodeIds }) =>
      (details = describe(selectedNodeIds))}
  />
</div>
<p aria-live="polite">{details}</p>
