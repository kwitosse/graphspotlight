<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/brand/lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/public/brand/lockup-light.svg" />
    <img src=".github/media/lockup-fallback.png" width="316" alt="GraphSpotlight" />
  </picture>
</h1>

<p align="center">
  <strong>Open-source graph visualization SDK for TypeScript and React</strong><br />
  For service maps, dependencies and other networks that people read and explore.
</p>

<p align="center">
  <a href="https://graphspotlight.dev/react/npm-explorer/"><strong>Try the npm explorer</strong></a> ·
  <a href="https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/react">Edit a starter online</a> ·
  <a href="https://graphspotlight.dev/docs/">Docs</a> ·
  <a href="https://graphspotlight.dev/gallery/">All demos</a>
</p>

<p align="center">
  <a href="https://graphspotlight.dev/blog/adding-nodes-without-moving-the-graph/">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset=".github/media/stable-update.png" />
      <img src=".github/media/stable-update.gif" width="960" alt="The same service map twice while Fraud and Ledger are added. On the left a full layout moves all 12 services. On the right only the two new services are placed and the other 12 stay where they were." />
    </picture>
  </a>
</p>

Add nodes, and the map people know stays where it is. GraphSpotlight has its own
graph engine and renderer, with layouts and ready-made controls included. It is free
under the MIT License, an open alternative to commercial graph SDKs. See
[how it compares](docs/compare/index.md).

## Get started

```sh
npm install @graphspotlight/react
```

```tsx
import { Graph } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'web', label: 'Web' },
    { id: 'api', label: 'API' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [
    { id: 'web-api', source: 'web', target: 'api' },
    { id: 'api-orders', source: 'api', target: 'orders' },
    { id: 'api-payments', source: 'api', target: 'payments' },
    { id: 'orders-payments', source: 'orders', target: 'payments' }
  ]
}

export function ServiceMap() {
  return (
    <Graph
      graph={graph}
      graphUpdatePolicy="preserve"
      ariaLabel="Service dependencies"
      onSelectionChange={({ selectedNodeIds }) => console.log(selectedNodeIds)}
      style={{ height: 400 }}
    />
  )
}
```

You don't need to supply positions. With `graphUpdatePolicy="preserve"`, new nodes
appear next to their neighbors, and the nodes, selection and camera that are already
there stay in place.

Starting from nothing? This makes a small app with a working graph, also for Vue,
Svelte, Angular and plain TypeScript:

```sh
npm create graphspotlight@latest
```

Continue with the [React guide](docs/getting-started/react.md) or the
[TypeScript guide](docs/getting-started/vanilla.md). You can also
[edit the TypeScript starter online](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/vanilla).

## What you get

- **Updates that keep your place.** Merge new data by ID and place only what is new.
  [How it works, with a demo](https://graphspotlight.dev/blog/adding-nodes-without-moving-the-graph/)
- **Layouts included.** Force, hierarchical, tree, radial, timeline, swimlanes, mind
  map, treemap and more, or [write your own](docs/guides/custom-layouts.md).
- **Keyboard access from the start.** The React, Vue, Svelte and Angular components
  include a list of all nodes and edges that works with the keyboard. It has not
  been tested with real screen readers yet.
  [Accessibility and input](docs/concepts/accessibility-and-input.md)
- **Ready-made controls.** Search, filter, details, context menu, minimap, legend and
  timeline, plus groups people can close, and export as PNG, SVG and PDF.
- **Not tied to React.** The engine, Canvas renderer and layouts work without a
  framework. Bindings for Vue, Svelte and Angular are experimental.
- **Also in Jupyter.** `pip install graphspotlight` draws NetworkX, igraph, pandas and
  Polars data in a notebook. It is an early alpha.
  [Python guide](docs/getting-started/python.md)

New in `0.1.0-alpha.9`:

- **Diagrams:** Sankey and chord diagrams, org charts and family trees.
- **Controls:** [open neighbors, group by a field, write notes, find patterns, compare
  two versions](docs/guides/explore.md) and show a table or an
  [event timeline](docs/guides/timeline.md#see-every-event-next-to-the-graph) next to
  the graph.
- **Edges:** [your own components](docs/concepts/custom-canvas-visuals.md#your-own-edges)
  and more arrowheads.
- **Export:** video, and [pictures on a server](docs/guides/server-images.md) without a
  browser.

## When to use something else

| You want to                                 | Look at      |
| ------------------------------------------- | ------------ |
| Let people build workflows                  | React Flow   |
| Run many graph algorithms, also on a server | Cytoscape.js |
| Draw very large networks with WebGL         | Sigma.js     |

The [comparison pages](docs/compare/index.md) go into detail. Download size, speed and
keyboard support are measured in a [benchmark you can run yourself](benchmarks/library-comparison).
Coming from another library? See the [migration guides](docs/migrations/index.md).

## More demos

<p align="center">
  <a href="https://graphspotlight.dev/react/npm-explorer/">
    <picture>
      <source media="(min-width: 641px) and (prefers-color-scheme: dark)" srcset=".github/media/npm-explorer-dark.png" />
      <source media="(min-width: 641px)" srcset=".github/media/npm-explorer-light.png" />
      <source media="(prefers-color-scheme: dark)" srcset=".github/media/npm-explorer-compact-dark.png" />
      <img src=".github/media/npm-explorer-compact-light.png" alt="The npm explorer with the 64 packages that create-react-app installs. Seven deprecated packages are red. Packages with several versions are orange." />
    </picture>
  </a>
</p>

The [npm explorer](https://graphspotlight.dev/react/npm-explorer/) shows everything a
package installs, why each package is there and which ones are deprecated.
[View its source](examples/react/npm-explorer).

- [Repository map](https://graphspotlight.dev/react/repo-map/): files, imports and import cycles of a public GitHub repository
- [Service map](https://graphspotlight.dev/react/service-map/) from OpenTelemetry traces
- [Knowledge graph](https://graphspotlight.dev/react/knowledge-graph/) that grows as you explore it
- [npm time machine](https://graphspotlight.dev/react/npm-time-machine/): what `npm install webpack` brought in, month by month
- [Playground](https://graphspotlight.dev/playground/) for your own CSV or JSON
- [Templates](https://graphspotlight.dev/templates/): six React views to copy, such as an org chart and a database schema

<details>
<summary>Compare link utilization</summary>

[Open Waterpipe](https://graphspotlight.dev/vanilla/waterpipe/) and select each
**Link** in turn. Set **Utilization** to 20% for Primary and 85% for Secondary.
The wider band shows which link uses more of its capacity.

<p align="center">
  <a href="https://graphspotlight.dev/vanilla/waterpipe/">
    <picture>
      <source media="(min-width: 641px) and (prefers-color-scheme: dark)" srcset=".github/media/waterpipe-dark.png" />
      <source media="(min-width: 641px)" srcset=".github/media/waterpipe-light.png" />
      <source media="(prefers-color-scheme: dark)" srcset=".github/media/waterpipe-compact-dark.png" />
      <img src=".github/media/waterpipe-compact-light.png" alt="Two links from Core to Access. Primary uses 20% of its capacity. Secondary uses 85%, shown by a wider band." />
    </picture>
  </a>
</p>

[Example source](examples/vanilla/waterpipe) · [Custom Canvas visuals](docs/concepts/custom-canvas-visuals.md#waterpipe-edges)

</details>

<details>
<summary>Reroute a delivery</summary>

[Open the depot demo](https://graphspotlight.dev/vanilla/what-if/) and choose
**Disable S → A**. The fastest trip to T now takes five minutes instead of two.
Choose **Reset scenario** to restore the original route.

<p align="center">
  <a href="https://graphspotlight.dev/vanilla/what-if/">
    <picture>
      <source media="(min-width: 641px) and (prefers-color-scheme: dark)" srcset=".github/media/depot-dark.png" />
      <source media="(min-width: 641px)" srcset=".github/media/depot-light.png" />
      <source media="(prefers-color-scheme: dark)" srcset=".github/media/depot-compact-dark.png" />
      <img src=".github/media/depot-compact-light.png" alt="The fastest route from S to T changes from S → A → T (2 minutes) to S → B → T (5 minutes) when S → A closes." />
    </picture>
  </a>
</p>

[Example source](examples/vanilla/what-if) · [How the route is calculated](apps/storybook/src/recipes/network-outage-model.ts)

</details>

See [all demos](https://graphspotlight.dev/gallery/), the
[React examples](examples/react) and the [TypeScript examples](examples/vanilla).

## Project status

GraphSpotlight is in public alpha. All 26 packages are on npm as `0.1.0-alpha.9`. The
API can still change, so pin an exact version. [Project status](docs/project-status.md)
lists what is experimental and which browsers are tested.

[Questions companies ask](docs/guides/company-questions.md) · [Roadmap](docs/roadmap.md) · [Release notes](RELEASE_NOTES.md) · [API reference](docs/api/README.md)

## Contribute

[Suggest a feature or upvote an idea](https://github.com/kwitosse/graphspotlight/discussions/categories/ideas),
or pick a [good first issue](https://github.com/kwitosse/graphspotlight/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).
[CONTRIBUTING.md](CONTRIBUTING.md) explains the setup.

### Develop locally

You need Node.js 22.13+ and pnpm 11.7.0. This builds the packages and serves the
complete site with all demos, docs and Storybook:

```sh
git clone https://github.com/kwitosse/graphspotlight.git
cd graphspotlight
pnpm install --frozen-lockfile
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm build
pnpm site:build
pnpm exec vite preview --outDir dist/site --port 4173 --strictPort
```

[Agent guide](AGENTS.md) · [Development changelog](CHANGELOG.md) · [MIT License](LICENSE)

Third-party notices apply to the corresponding code and assets.
