<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/media/graphspotlight-mark-dark.png" />
    <img src=".github/media/graphspotlight-mark.png" width="32" height="32" alt="" />
  </picture>
  GraphSpotlight
</h1>

<p align="center">
  <strong>Build graphs people can explore.</strong><br />
  A TypeScript library for interactive Canvas graphs, with built-in layouts and a React binding.
</p>

<p align="center">
  <a href="#run-the-map"><strong>Run the map</strong></a> ·
  <a href="docs/getting-started/react.md">React</a> ·
  <a href="docs/getting-started/vanilla.md">Vanilla</a> ·
  <a href="#what-you-can-build">Examples</a> ·
  <a href="docs/api/README.md">API</a>
</p>

<div align="center">

![Checkout and its direct connections in a sample service map. API calls Checkout, which calls Orders, Inventory and Payments.](.github/media/commerce-map.png)

[Graph data](examples/gallery/src/commerce-map.ts) · [Interaction code](examples/gallery/src/hero.ts) · [Watch the demo](.github/media/commerce-map.webm)

</div>

**What depends on Checkout?** Select a service to highlight who calls it
and what it calls next. GraphSpotlight draws the network and tracks selection.
Your app uses that same selection to populate a detail panel, filter a table or
open a trace.

## Run the map

> **Private development preview** · The `@graphspotlight/*` packages are unpublished on npm.
> Use an authorized checkout or [install preview tarballs](docs/getting-started/isolated-consumers.md#install-a-supplied-preview-in-your-app)
> supplied by a maintainer.

Use Node.js 22.13+ and pnpm 11.7.0. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm exec vite examples/gallery \
  --config examples/gallery/vite.config.ts
```

Open the URL Vite prints. Select **Orders** on the map or in the service picker.
You’ll see two callers, **Checkout** and **Inventory**, and one outgoing call to
**Notify**. Vite serves only the gallery here. [Build the full site](#develop-locally)
to follow links to other demos and guides.

## Build your first graph

After the build, run either starter from the repository root.

**[React](examples/react/quick-start)** · [Follow the React guide](docs/getting-started/react.md)

```sh
pnpm exec vite examples/react/quick-start \
  --config examples/react/vite.config.ts
```

**[Vanilla TypeScript](examples/vanilla/quick-start)** · [Follow the Vanilla guide](docs/getting-started/vanilla.md)

```sh
pnpm exec vite examples/vanilla/quick-start \
  --config examples/vanilla/vite.config.ts
```

Select **Gateway → Orders**, then choose **Add Payments**. A new dependency
appears while the original selection stays in place. To try your own data,
edit the [records shared by both starters](examples/shared/quick-start.ts).

## What you can build

After you [build the full site](#develop-locally), open
`/gallery/#examples` and select **Start the six-step tour**.
Each stop opens a working example with its source and a task to try.

| Step                                              | Try it                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| 1 · [Connect](examples/vanilla/quick-start)       | Select the call from Gateway to Orders, then add Payments.              |
| 2 · [Map data](examples/vanilla/first-graph)      | Rename a service in JSON without changing its connections.              |
| 3 · [Arrange](examples/vanilla/layout-lab)        | Load neighbors and compare how different layouts make room.             |
| 4 · [Filter](examples/vanilla/composable-filters) | Isolate the frontend, then bring back the rest of the network.          |
| 5 · [Trace](examples/react/explorer)              | Follow the path from Storefront to Payments in the Dependency Explorer. |
| 6 · [Export](examples/vanilla/image-export)       | Compare a PNG of the viewport with an export of the whole graph.        |

For a specific project, [investigate an outage across teams](examples/vanilla/team-lanes),
[map service locations](examples/geo-maplibre) or [import your own CSV](examples/vanilla/csv-import).

[Vanilla examples](examples/vanilla) · [React examples](examples/react) · [Developer guides](docs/guides)

### Show utilization on a network map

In the Waterpipe demo, the band inside each link widens as traffic increases.
The office link uses 20% of its capacity and the lab link uses 85%.

<div align="center">

![The selected WAN → Core pipe shows 55% utilization between the WAN and Core nodes.](docs/assets/readme-waterpipe.png)

</div>

Change **Utilization** to update the selected pipe. Pan or zoom to inspect it
in context.

```sh
pnpm exec vite examples/vanilla/waterpipe \
  --config examples/vanilla/vite.config.ts
```

[Waterpipe source](examples/vanilla/waterpipe) ·
[Custom Canvas visuals](docs/concepts/custom-canvas-visuals.md#waterpipe-edges)

## API and bindings

The graph engine, Canvas renderer, layouts and interactions work independently
of React. The [API index](docs/api/README.md) covers the core packages, React,
optional adapters and experimental Vue, Svelte and Angular bindings.

## Develop locally

After the initial install and build, run the contributor checks and install
the geographic example’s separate dependencies to build the full site.

```sh
pnpm typecheck
pnpm test
pnpm lint
pnpm format
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm site:build
pnpm exec vite preview --outDir dist/site --port 4173 --strictPort
```

<details>
<summary>Recreate the README media</summary>

With the local preview running on port 4173, run
`node scripts/capture-readme-graphs.mjs` to capture both graphs at 2× pixel
density. Use `--commerce` to refresh just the service map and the social card.
Use `--waterpipe` to render only the [sample network](scripts/readme-waterpipe.ts)
without the site preview. Run `node scripts/capture-commerce-map.mjs` to record
the separate clip.

</details>

[Contributing](docs/contributing.md) · [Agent guide](AGENTS.md) ·
[Release checklist](docs/launch-checklist.md) · [MIT License](LICENSE)

Third-party notices apply to the corresponding code and assets.
