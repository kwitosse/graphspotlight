# @graphspotlight/svelte

Experimental Canvas graph component for Svelte 5. The declared peer is
`svelte` `^5.0.0`. The packed preview is checked with Svelte 5.59.2.

Put one tarball per package from a single GraphSpotlight preview in
`graphspotlight-preview/` next to your Svelte app's `package.json`. Install the
supplied files together. Your app's Svelte compiler processes the packaged
`.svelte` component.

```sh
npm install ./graphspotlight-preview/graphspotlight-svelte-*.tgz \
  ./graphspotlight-preview/graphspotlight-core-*.tgz \
  ./graphspotlight-preview/graphspotlight-engine-*.tgz \
  ./graphspotlight-preview/graphspotlight-interactions-*.tgz \
  ./graphspotlight-preview/graphspotlight-layouts-*.tgz \
  ./graphspotlight-preview/graphspotlight-renderer-*.tgz
```

## Render a graph

Use this as `App.svelte` in a Svelte 5 application. The parent must have a
nonzero width and height.

```svelte
<script lang="ts">
  import { Graph } from '@graphspotlight/svelte'
  import type { RawGraph } from '@graphspotlight/core'

  const graph: RawGraph = {
    nodes: [
      { id: 'api', label: 'API', position: { x: 0, y: 0 } },
      { id: 'worker', label: 'Worker', position: { x: 160, y: 0 } }
    ],
    edges: [{ id: 'calls', source: 'api', target: 'worker' }]
  }
  let selected = $state('')
  let message = $state('')

  function report(cause: unknown) {
    message = cause instanceof Error ? cause.message : String(cause)
  }
</script>

<div style="width: 100%; height: 20rem;">
  <Graph
    {graph}
    ariaLabel="Service dependencies"
    onselectionChange={(state) => (selected = state.selectedNodeIds.join(', '))}
    onerror={report}
  />
</div>
<output aria-label="Selected nodes">{selected || 'None'}</output>
{#if message}
  <p role="alert">{message}</p>
{/if}
```

## Props, callbacks and lifecycle

`graph` is a required `RawGraph` prop. Pass a new graph object for each
replacement. Without a layout, supply node positions and the component fits
the graph to the view. `ariaLabel` names the graph region and defaults to
`Graph`. Use `createLayout` to provide a factory that returns a fresh layout,
such as an app-configured Worker layout.

`onready` supplies the mounted engine. `ongraphEvent` forwards engine events.
`onselectionChange` supplies the binding's selection, and `onviewportChange`
supplies the camera state on graph input. The app owns source data, detail UI
and any validation messages. Canvas drawing and pointer selection belong to
the binding.

`onerror` reports graph validation, mount and layout failures handled by the
binding. After an invalid update, the previous graph remains loaded. Pass a
corrected graph object. After an invalid initial graph, remount the component
with valid data. On input replacement the binding cancels its active layout
and disposes the factory result if it has `dispose()`. On unmount it also
detaches input handlers and destroys the engine. Treat the engine from
`onready` as borrowed for that mount.

The experimental binding can render a named container on the server. Canvas
drawing starts when the component mounts in the browser. Plan to provide your
own accessible item list and application controls. For the matching preview's
provenance, see `revision.txt` or `candidate.json` supplied with the tarballs.
The MIT license is included. The matching source checkout contains
`examples/svelte/basic/` and `docs/concepts/svelte-angular.md`.
