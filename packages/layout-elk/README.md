# @graphspotlight/layout-elk

Optional [ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html)
adapter for measured directed graphs. It implements the public `GraphLayout`
contract from `@graphspotlight/layouts`, so the engine owns run identity, provenance
checks, cancellation and commit. Core, Engine, Layouts and React gain no ELK
dependency.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

The SDK adapter takes elkjs as an optional peer. The Vanilla ELK
example and Storybook arrangement recipe bundle it in their browser workers
and link to the source and notices. To use the adapter, install elkjs yourself
(`elkjs` is dual licensed EPL-2.0 OR GPL-3.0-or-later) and pass an instance:

```ts
// elk.worker.ts
import ELK from 'elkjs/lib/elk.bundled.js'
import { serveElkLayoutRequests } from '@graphspotlight/layout-elk'

serveElkLayoutRequests(self, new ELK())
```

```ts
// main.ts
import {
  createElkLayout,
  createElkWorkerEngine
} from '@graphspotlight/layout-elk'

const worker = new Worker(new URL('./elk.worker.ts', import.meta.url), {
  type: 'module'
})
const elk = createElkWorkerEngine(worker)
const layout = createElkLayout({ elk, direction: 'LR' })

await engine.startLayout(layout, {
  measureNodes: { padding: 10 },
  fitToView: true
}).finished

// On teardown, stop listening and terminate the application-owned worker.
elk.dispose()
worker.terminate()
```

`new ELK()` on the main thread also works for small graphs and tests.

## Declared subset

Supported:

- directed or undirected graphs, including self-loops and parallel edges
- measured node sizes and padding from the engine's layout geometry; without
  geometry every node counts as a circle of the default size (32×32)
- `direction`: `TB`, `BT`, `LR`, `RL`; `rankSpacing`, `nodeSpacing`,
  `edgeSpacing`; `center`
- `edgeRouting`: `orthogonal` (default) or `polyline`, returned as GraphSpotlight
  polyline routes. A run with `output: { edgeRoutes: 'ignore' }` draws straight
  lines instead
- `modelOrder: 'nodes-and-edges'`, which asks ELK to prefer snapshot order and
  reduces reordering after inserts; it is not an exact XY guarantee
- open groups of the engine, also inside each other; each box holds only its own
  nodes
- fixed edge ends and other ELK options, see below
- engine abort signal: superseded runs reject with `AbortError`

Unsupported and explained by `preflightElkLayout()` before any ELK call:

- exact pins or fixed nodes (`fixedNodeKeys`); use `IncrementalLayout`
- `ports: true`, which asks for ports without naming them
- spline routes and ELK label placement

## Other ELK options

`layoutOptions` takes any option of ELK Layered by its id. This one breaks a long
chain into rows:

```ts
const layout = createElkLayout({
  elk,
  direction: 'LR',
  layoutOptions: {
    'elk.layered.wrapping.strategy': 'MULTI_EDGE',
    'elk.aspectRatio': 1.6
  }
})
```

`nodeLayoutOptions` and `edgeLayoutOptions` get an id and return the options of
that node or edge, for example `{ 'elk.layered.layering.layerConstraint': 'LAST' }`
to put a node into the last rank. Ids start with `elk.`. ELK itself ignores ids
and values that it does not know. The adapter rejects the few options that it
sets itself, such as `elk.direction`. A spacing in `layoutOptions` replaces the
one of the adapter, and node padding is not added to it.

## Fixed edge ends

`ports` returns the side of the node for the ends of an edge. Add an `offset`
from 0 to 1 for another place than the middle. ELK orders the nodes and routes
the edges with these places in mind.

```ts
const layout = createElkLayout({
  elk,
  direction: 'LR',
  ports: (edgeId) =>
    edgeId === 'errors'
      ? { source: 'bottom', target: { side: 'left', offset: 0.25 } }
      : undefined
})
```

An end that you leave out stays free. On a node that also has fixed ends, it uses
the middle of the side where edges enter or leave in the layout direction. The
places count from the box of the node. A circle touches its box only in the
middle of a side. When the graph also uses `edgeAnchors`, return the same places
there.

## Coordinate mapping

ELK boxes are top-left based; GraphSpotlight positions are node centers. The adapter
sends the node size as the ELK box and adds the largest padding to the ELK
spacings, so edges end at the node and not along its border. It reads
`x + width / 2` back and recenters the measured bounds on `center`. ELK edge
sections start and end on node borders; GraphSpotlight routes start and end at
node centers, so the adapter connects both with axis-aligned legs in orthogonal
mode. The renderer clips the crossing segment to the visible
body. An explicit semantic anchor has its own renderer path and takes precedence. ELK ids are generated (`n0…`, `e0…`) from snapshot
order, so any GraphSpotlight id round-trips unchanged.

See the [layout guide](../../docs/guides/layouts.md#use-the-optional-elk-layered-adapter) for Worker setup.
