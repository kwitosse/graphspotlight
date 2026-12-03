# ![](.github/media/graphspotlight-mark.png) GraphSpotlight

TypeScript toolkit for drawing and interacting with graphs. Render node-link
diagrams on Canvas, arrange nodes with built-in layouts, and connect selection
and navigation to your own UI. Use it directly from TypeScript or through React.

[Docs](docs/index.md) · [Run the Waterpipe demo locally](#run-the-demo) ·
[React quickstart](docs/getting-started/react.md) ·
[Vanilla quickstart](docs/getting-started/vanilla.md)

![Waterpipe network demo with WAN, Core and Access nodes, the WAN-to-Core link selected and its utilization set to 55%.](docs/assets/readme-waterpipe.png)

## Start with your first graph

GraphSpotlight is a **private development preview**. The `@graphspotlight/*`
packages are unpublished on npm. Use an authorized checkout or
[install matching preview tarballs](docs/getting-started/isolated-consumers.md#install-a-supplied-preview-in-your-app)
supplied by a maintainer.

From an authorized checkout, use Node.js 22.13+ and pnpm 11.7.0:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm exec vite examples/react/quick-start \
  --config examples/react/vite.config.ts
```

Open the URL Vite prints. Select **Gateway → Orders**, then choose **Add
Payments** to update the graph while keeping the selection. The
[Vanilla starter](examples/vanilla/quick-start) shows the same flow without React:

```sh
pnpm exec vite examples/vanilla/quick-start \
  --config examples/vanilla/vite.config.ts
```

## Run the demo

```sh
pnpm exec vite examples/vanilla/waterpipe \
  --config examples/vanilla/vite.config.ts
```

Select a pipe on the graph to inspect the link, then change **Utilization** to
see its fill update. Try zooming or panning while the link stays selected.
[Waterpipe source](examples/vanilla/waterpipe) ·
[Custom Canvas visuals guide](docs/concepts/custom-canvas-visuals.md#waterpipe-edges)

## What you can build

- Inspect styled SVG devices and their labels in [Network topology](examples/vanilla/network-topology).
- Compare layouts and measured node sizes in [Structural layouts](examples/vanilla/structural-layouts).
- Trace paths and filter a service graph in the [Dependency Explorer](examples/react/explorer).
- Save a graph as PNG or standalone SVG in [Image export](examples/vanilla/image-export).

GraphSpotlight owns graph rendering, layout and interaction state. Your
application owns data fetching, business rules and the surrounding UI.
Explore more in the [example catalog source](examples/README.md).

### Inspect a service map

Select **Checkout** to see its caller and downstream services. The graph remains
in context while the detail panel explains the selected node.

![Checkout selected in the fictional commerce map, with its caller and three downstream services highlighted.](.github/media/commerce-map.png)

[Watch the commerce map demo](.github/media/commerce-map.webm)

## API and bindings

The framework-independent core, engine, renderer, layouts and interactions
packages underpin the React binding. See the [package and entry point
index](docs/api/README.md) for optional adapters, experimental Vue, Svelte and
Angular bindings, and the generated reference.

## Develop locally

To reproduce the commerce map image and clip, run `node scripts/capture-commerce-map.mjs` against the local site preview on port 4173.

After installing and building from the repository root, run the contributor
checks. The full local site also needs the separate geographic example
dependencies.

```sh
pnpm typecheck
pnpm test
pnpm lint
pnpm format
pnpm --dir examples/geo-maplibre install \
  --frozen-lockfile
pnpm site:build
```

See [contributing](docs/contributing.md), [AGENTS.md](AGENTS.md) and the
[release checklist](docs/launch-checklist.md). The SDK is under the
[MIT License](LICENSE). Third-party notices apply to the corresponding
code and assets.
