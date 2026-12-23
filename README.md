<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/brand/lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/public/brand/lockup-light.svg" />
    <img src=".github/media/lockup-fallback.png" width="316" alt="GraphSpotlight" />
  </picture>
</h1>

<p align="center">
  <strong>Interactive graphs for TypeScript and React</strong><br />
  Select a service to trace incoming and outgoing calls.
</p>

<p align="center">
  <a href="https://graphspotlight.dev/">graphspotlight.dev</a> ·
  <a href="https://graphspotlight.dev/gallery/#hero-graph"><strong>Try demo</strong></a>
</p>

<p align="center">
  <a href="https://graphspotlight.dev/gallery/#hero-graph">
    <picture>
      <source media="(min-width: 641px) and (prefers-color-scheme: dark)" srcset=".github/media/checkout-dark.png" />
      <source media="(min-width: 641px)" srcset=".github/media/checkout-light.png" />
      <source media="(prefers-color-scheme: dark)" srcset=".github/media/checkout-compact-dark.png" />
      <img src=".github/media/checkout-compact-light.png" alt="Sample service map with Checkout selected. API calls Checkout, which calls Orders, Inventory and Payments." />
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/concepts/how-it-works.md"><strong>How it works</strong></a> ·
  <a href="#build-your-first-graph">Install</a> ·
  <a href="#what-you-can-build">Demos</a>
</p>

GraphSpotlight draws your data on Canvas. Supply node positions or use a built-in
layout, then use selections to filter a table, open a trace or update a detail panel.

[Map data](examples/gallery/src/commerce-map.ts) · [Code](examples/gallery/src/hero.ts) · [7s clip](.github/media/commerce-map.webm) ·
[Watch the feature preview (16s, silent)](.github/media/launch-preview.mp4)

## Run the map

**Build from source** with Node.js 22.13+ and pnpm 11.7.0. This uses the local
workspace packages. See [project status](docs/project-status.md) for release information.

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
to open the linked demos, guides and [Storybook](#storybook).

## Build your first graph

Start with the [React guide](docs/getting-started/react.md) or the
[TypeScript guide](docs/getting-started/vanilla.md). Both use the same
[three service records](examples/shared/quick-start.ts).

**Try it without installing anything:** edit the [React starter](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/react)
or the [TypeScript starter](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/vanilla)
in StackBlitz. Change `src/graph.ts` to show your own nodes and edges.

All 23 SDK packages are on npm as `0.1.0-alpha.2`.
[Install the alpha and run a starter](docs/getting-started/isolated-consumers.md#run-the-starter-in-a-new-project).
If you received a private preview, use the
[matching tarball instructions](docs/getting-started/isolated-consumers.md#install-a-supplied-preview-in-your-app).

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

### Compare link utilization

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

<details>
<summary>Run Waterpipe locally</summary>

```sh
pnpm exec vite examples/vanilla/waterpipe \
  --config examples/vanilla/vite.config.ts
```

[Example source](examples/vanilla/waterpipe) · [Custom Canvas visuals](docs/concepts/custom-canvas-visuals.md#waterpipe-edges)

</details>

### Reroute a delivery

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

### Explore more examples

[Start the six-step tour](https://graphspotlight.dev/vanilla/quick-start/?tour=1) or jump straight to the source.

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

Missing a feature? [Suggest it or upvote an existing idea](https://github.com/kwitosse/graphspotlight/discussions/categories/ideas).
To send a change, start with [CONTRIBUTING.md](CONTRIBUTING.md). Run these
checks before you open a pull request:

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
fallback for readers without `<picture>` support. The second refreshes the graph captures
and social card. Use `--commerce` for the original map and social card, or
`--waterpipe` and `--depot` separately for the [two links](scripts/readme-waterpipe.ts)
and [route comparison](scripts/readme-depot.ts). These two SDK renders use
README-specific layouts and colors and need no preview server. The last
command records the clip.

</details>

[Contributing](CONTRIBUTING.md) · [Agent guide](AGENTS.md) ·
[Development changelog](CHANGELOG.md) · [Release checklist](docs/launch-checklist.md) · [MIT License](LICENSE)

Third-party notices apply to the corresponding code and assets.
