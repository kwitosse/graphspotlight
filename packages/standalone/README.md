# @graphspotlight/standalone

GraphSpotlight in one file, for a page without a build step: CodePen, a single HTML
file, or a page that a server renders.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

```html
<div id="graph" style="height: 400px"></div>
<script type="module">
  import {
    CanvasGraphRenderer,
    createGraphEngine,
    createHierarchicalLayout
  } from 'https://cdn.jsdelivr.net/npm/@graphspotlight/standalone/dist/graphspotlight.js'

  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'Orders' },
        { id: 'b', label: 'Database' }
      ],
      edges: [{ id: 1, source: 'a', target: 'b' }]
    },
    renderer: new CanvasGraphRenderer(),
    layout: createHierarchicalLayout()
  })
  engine.mount(document.querySelector('#graph'))
  await engine.runLayout({ fitToView: true })
</script>
```

The file has all exports of `core`, `engine`, `renderer`, `layouts`, `interactions`
and `analytics`, about 0.7 MB when compressed. In an app with a build step, install
those packages instead: it then loads only what it uses.

See [the guide](../../docs/getting-started/without-build.md) for a complete page,
fixed versions, hosting the file yourself and layouts in a worker.
