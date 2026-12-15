<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/brand/lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/public/brand/lockup-light.svg" />
    <img src=".github/media/lockup-fallback.png" width="316" alt="GraphSpotlight" />
  </picture>
</h1>

<p align="center">
  <strong>Interactive graphs for TypeScript</strong><br />
  Select a service in the demo to trace incoming and outgoing calls.
</p>

<p align="center">
  <a href="#run-the-map"><strong>Run the map</strong></a> ·
  <a href=".github/media/commerce-map.webm">Demo clip (7s WebM)</a>
</p>

<p align="center">
  <picture>
    <source media="(min-width: 641px) and (prefers-color-scheme: dark)" srcset=".github/media/checkout-dark.png" />
    <source media="(min-width: 641px)" srcset=".github/media/checkout-light.png" />
    <source media="(prefers-color-scheme: dark)" srcset=".github/media/checkout-compact-dark.png" />
    <img src=".github/media/checkout-compact-light.png" alt="Sample service map with Checkout selected. API calls Checkout, which calls Orders, Inventory and Payments." />
  </picture>
</p>

<p align="center">
  <a href="#build-your-first-graph">Docs</a> ·
  <a href="#what-you-can-build">Examples</a> ·
  <a href="#storybook">Storybook</a> ·
  <a href="docs/api/README.md">API</a>
</p>

GraphSpotlight is a Canvas graph library with built-in layouts and a React
binding. Use a node selection to filter a table, open a trace or update a detail panel.
See the [sample data](examples/gallery/src/commerce-map.ts) and
[interaction code](examples/gallery/src/hero.ts).

## Run the map

**Build from source.** The repository is public. The `@graphspotlight/*`
packages are not yet published on npm.

Use Node.js 22.13+ and pnpm 11.7.0. If you already have a checkout, start
with the install command at the repository root.

```sh
git clone https://github.com/kwitosse/graphspotlight.git
cd graphspotlight
pnpm install --frozen-lockfile
pnpm build
pnpm exec vite examples/gallery
```

Open the URL Vite prints and select **Orders** on the map or in the service
picker. The two callers are **Checkout** and **Inventory**. The only outgoing
call goes to **Notify**.

Vite serves the gallery alone. [Build the full site](#develop-locally)
to open the linked demos, guides and Storybook.

## Build your first graph

Start with the [React guide](docs/getting-started/react.md) or the
[TypeScript guide](docs/getting-started/vanilla.md). Both use the same
[three service records](examples/shared/quick-start.ts).

<details>
<summary>Can I use the preview in my own app?</summary>

Yes. [Install matching preview tarballs](docs/getting-started/isolated-consumers.md#install-a-supplied-preview-in-your-app)
from a single revision. The alpha version in the guide illustrates local archive
names. No npm release is required.

</details>

<details>
<summary>Run a starter from this checkout</summary>

After the initial build, run one starter from the repository root.

**[React](examples/react/quick-start)**

```sh
pnpm exec vite examples/react/quick-start \
  --config examples/react/vite.config.ts
```

**[Vanilla TypeScript](examples/vanilla/quick-start)**

```sh
pnpm exec vite examples/vanilla/quick-start \
  --config examples/vanilla/vite.config.ts
```

Select **Gateway → Orders**, then choose **Add Payments**. The new dependency
appears while the original selection stays in place.

</details>

## What you can build

Choose **Start the six-step tour** at `/gallery/#examples` in the full site,
or jump straight to the source.

1. [Connect services](examples/vanilla/quick-start) and add a dependency.
2. [Map JSON records](examples/vanilla/first-graph) without tying labels to IDs.
3. [Compare layouts](examples/vanilla/layout-lab) as new neighbors appear.
4. [Filter a network](examples/vanilla/composable-filters) down to the frontend.
5. [Trace a request](examples/react/explorer) from Storefront to Payments.
6. [Export a PNG](examples/vanilla/image-export) of the viewport or the entire graph.

You can also [investigate an outage](examples/vanilla/team-lanes),
[map service locations](examples/geo-maplibre) or
[import your own CSV](examples/vanilla/csv-import).

[Vanilla examples](examples/vanilla) · [React examples](examples/react) · [Developer guides](docs/guides)

### Show utilization on a network map

In the [Waterpipe demo](examples/vanilla/waterpipe), the band inside each
link widens as traffic increases. Compare the office link at 20% with the lab
link at 85%, then change **Utilization** on the selected pipe.

<div align="center">

![The selected WAN → Core pipe shows 55% utilization between the WAN and Core nodes.](docs/assets/readme-waterpipe.png)

</div>

<details>
<summary>Run Waterpipe and inspect the Canvas drawing code</summary>

```sh
pnpm exec vite examples/vanilla/waterpipe \
  --config examples/vanilla/vite.config.ts
```

[Custom Canvas visuals](docs/concepts/custom-canvas-visuals.md#waterpipe-edges)

</details>

## API and bindings

The graph engine, Canvas renderer, layouts and interactions work independently
of React. The [API index](docs/api/README.md) covers the core packages, React,
optional adapters and experimental Vue, Svelte and Angular bindings.

## Develop locally

After the initial install, add the geographic example's dependencies and build
the complete site.

```sh
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm site:build
pnpm exec vite preview --outDir dist/site --port 4173 --strictPort
```

### Storybook

Open `/storybook/` on the preview server and search for a task or an API
symbol. Follow a story to its example, source and docs. See the
[catalog guide](docs/contributing.md#maintain-the-storybook-catalog)
for authoring and local checks.

### Contributing and CI

Start with a small reproduction or a guide you found unclear. In your pull
request, describe what changed, how to try it and which checks you ran.
The [contribution guide](docs/contributing.md) covers the full release checks.

```sh
pnpm typecheck
pnpm test
pnpm lint
pnpm format
```

- **On pull requests**, Storybook builds the site, runs browser and packed
  consumer tests, and checks that public APIs and examples have working stories.
- **On manual runs**, SDK verification also checks generated API docs and
  a first graph in a separate app. The showcase workflow smoke-tests a build
  from `main`.

<details>
<summary>Inspect the original Canvas and reproduce the README media</summary>

![Checkout and its direct connections in the sample. API calls Checkout, which calls Orders, Inventory and Payments.](.github/media/commerce-map.png)

With the full site running on port 4173, run the following from another terminal
with Playwright Chromium installed.

```sh
node scripts/capture-readme-hero.mjs http://127.0.0.1:4173/gallery/
node scripts/capture-readme-graphs.mjs
node scripts/capture-commerce-map.mjs
```

The first command captures the map in both themes and sizes, plus a logo
fallback for readers without `<picture>` support. The second
refreshes both original graphs and the social card. Use `--commerce` for the
service map and social card alone, or `--waterpipe` to render just the
[sample network](scripts/readme-waterpipe.ts) without a preview server.
The last command records the separate clip.

</details>

[Contributing](docs/contributing.md) · [Agent guide](AGENTS.md) ·
[Release checklist](docs/launch-checklist.md) · [MIT License](LICENSE)

Third-party notices apply to the corresponding code and assets.
