<script lang="ts">
  import type { GraphId } from '@graphspotlight/core'
  import type { GraphEngine } from '@graphspotlight/engine'
  import CenterButton from './CenterButton.svelte'
  import { caption, fixedChart, orgChart, outsideControls, outsideOverview, overview, panel, parts, serviceMap } from './graphs'

  const { Graph, GraphControls, GraphMinimap, GraphPanel } = parts
  let closedGroups = $state.raw<readonly string[]>(['data'])
  let closedTeams = $state.raw<readonly GraphId[]>(['Emil'])
  let engine = $state.raw<GraphEngine | null>(null)
  let fixed = $state.raw<GraphEngine | null>(null)
</script>

<h1>Groups, controls and trees in Svelte</h1>

<h2>Groups, zoom buttons and a minimap</h2>
<div class="graph">
  <Graph {...serviceMap(closedGroups, (ids) => (closedGroups = ids))}>
    <GraphPanel {...panel}><CenterButton /></GraphPanel>
    <GraphControls />
    <GraphMinimap {...overview} />
  </Graph>
</div>
<button type="button" onclick={() => (closedGroups = [])}>Open all groups</button>
<output aria-label="Closed groups">{closedGroups.join(', ') || 'None'}</output>

<h2>Open and close a tree</h2>
<div class="graph">
  <Graph
    {...orgChart(
      closedTeams,
      (ids) => (closedTeams = ids),
      (ready) => (engine = ready)
    )}
  />
</div>
<!-- Outside the graph, the controls need its engine. -->
<div class="outside"><GraphControls {...outsideControls(engine)} /></div>
<output aria-label="Closed teams">{closedTeams.join(', ')}</output>

<h2>Start closed, without buttons</h2>
{#snippet captionText()}As of today{/snippet}
{#snippet captionPanel()}<GraphPanel {...caption(captionText)} />{/snippet}
<div class="graph"><Graph {...fixedChart(captionPanel, (ready) => (fixed = ready))} /></div>
<div class="outside overview"><GraphMinimap {...outsideOverview(fixed)} /></div>

<style>
  .graph { height: 26rem; border: 1px solid; }
  .outside { position: relative; height: 3.5rem; }
  .overview { height: 8rem; }
</style>
