# @graphspotlight/angular

Experimental Canvas graph component for Angular. The declared peer is
`@angular/core` `^20.3.0`. The packed preview is checked with Angular 20.3.0.

Put one tarball per package from a single GraphSpotlight preview in
`graphspotlight-preview/` next to your Angular app's `package.json`. Keep your
app's Angular packages on matching versions and install the supplied files together.

Run this command from your app root in a POSIX shell. On systems without
shell glob expansion, substitute the six exact filenames. Each pattern starts
the version with a digit so the optional WebGL renderer stays out of the install.

```sh
npm install ./graphspotlight-preview/graphspotlight-angular-[0-9]*.tgz \
  ./graphspotlight-preview/graphspotlight-core-[0-9]*.tgz \
  ./graphspotlight-preview/graphspotlight-engine-[0-9]*.tgz \
  ./graphspotlight-preview/graphspotlight-interactions-[0-9]*.tgz \
  ./graphspotlight-preview/graphspotlight-layouts-[0-9]*.tgz \
  ./graphspotlight-preview/graphspotlight-renderer-[0-9]*.tgz
```

## Render a graph

Add `ServiceGraphComponent` to your Angular app's standalone `imports` and
render `<app-service-graph />`. The parent must have a nonzero width and height.

```ts
import { Component, signal } from '@angular/core'
import { GraphComponent } from '@graphspotlight/angular'
import type { RawGraph } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'

@Component({
  selector: 'app-service-graph',
  standalone: true,
  imports: [GraphComponent],
  template: `
    <div style="width: 100%; max-width: 36rem; height: 20rem;">
      <graphspotlight-graph
        [graph]="graph"
        ariaLabel="Service dependencies"
        (ready)="frameGraph($event)"
        (selectionChange)="selected.set($event.selectedNodeIds.join(', '))"
        (error)="message.set(formatError($event))"
      />
    </div>
    <output aria-label="Selected nodes">{{ selected() || 'None' }}</output>
    @if (message()) {
      <p role="alert">{{ message() }}</p>
    }
  `
})
export class ServiceGraphComponent {
  readonly graph: RawGraph = {
    nodes: [
      { id: 'api', label: 'API', position: { x: 0, y: 0 } },
      { id: 'worker', label: 'Worker', position: { x: 240, y: 0 } }
    ],
    edges: [{ id: 'calls', source: 'api', target: 'worker' }]
  }
  readonly selected = signal('')
  readonly message = signal('')

  frameGraph(engine: GraphEngine) {
    engine.onLifecycle('render:after', ({ reasons }) => {
      if (reasons.includes('mount') || reasons.includes('resize')) {
        engine.fitToView({ extent: 'rendered', padding: 24 })
      }
    })
  }

  formatError(cause: unknown): string {
    return cause instanceof Error ? cause.message : String(cause)
  }
}
```

## Inputs, outputs and lifecycle

`graph` is a required signal input. Pass a new `RawGraph` object for each
replacement. Without a layout, supply node positions and the component fits
the node centers to the view. The example uses the rendered bounds after
mount and resize so the end nodes and labels stay visible. Allow more than
48 px in each dimension for its 24 px padding on both sides. The listener
ignores camera changes, so panning and zooming remain under user control.
`ariaLabel` names the graph region and defaults to
`Graph`. Use `createLayout` to provide a factory that returns a fresh layout,
such as an app-configured Worker layout.

`ready` supplies the mounted engine. `graphEvent` forwards engine events.
`selectionChange` supplies the binding's selection, and `viewportChange`
supplies the camera state on graph input. The app owns source data, detail UI
and any validation messages. Canvas drawing and pointer selection belong to
the binding.

`error` reports graph validation, mount and layout failures handled by the
binding. After an invalid update, the previous graph remains loaded. Pass a
corrected graph object. After an invalid initial graph, remount the component
with valid data. On input replacement the binding cancels its active layout
and disposes the factory result if it has `dispose()`. On unmount it also
detaches input handlers and destroys the engine. Treat the engine from `ready`
as borrowed for that mount.

This experimental binding renders the Canvas in the browser. Plan to provide
your own accessible item list and application controls. For the matching
preview's provenance, see `revision.txt` or `candidate.json` supplied with the
tarballs. The MIT license is included. The matching source checkout contains
`examples/angular/basic/` and `docs/concepts/svelte-angular.md`.
