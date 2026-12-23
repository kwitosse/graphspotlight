# Getting started

Draw three connected services, select a dependency and add a fourth service
without losing the selection. Both quickstarts use the same data and take you
to the same result.

## Choose a quickstart

<div class="start-paths">
  <a href="./vanilla.html"><strong>TypeScript →</strong><span>Create an engine and mount it on a Canvas. No framework needed.</span></a>
  <a href="./react.html"><strong>React →</strong><span>Render the graph with a component that cleans up after itself.</span></a>
</div>

Vue, Svelte and Angular have their own components. See the
[Vue guide](../concepts/vue.md) and the
[Svelte and Angular guide](../concepts/svelte-angular.md).

## Install the packages

[Install the npm alpha and run a starter](./isolated-consumers.md#run-the-starter-in-a-new-project).
All 23 SDK packages are available as `0.1.0-alpha.0` under `@alpha`. The
installation guide also covers npm and pnpm, TypeScript settings, server
rendering and workers. If you received a private preview, use the
[matching tarball instructions](./isolated-consumers.md#install-a-supplied-preview-in-your-app).

## What GraphSpotlight does for you

GraphSpotlight handles drawing, layout, hit testing, selection and the camera.
Your app loads the data, maps records to stable node and edge IDs and shows its
own detail panels. [How it works](../concepts/how-it-works.md) explains the
parts, and [project status](../project-status.md) lists the current limits.

## Next steps

1. [Map your own records](./vanilla-payments.md) to nodes and edges, or follow
   the [React version](./react-payments.md).
2. [Choose a layout](../guides/layouts.md) that fits the structure of your data.
3. [Style nodes and edges](../guides/styling.md) from fields in your records.
4. [Handle clicks, selection and dragging](../guides/interactions.md).
5. [Browse the examples](../examples/) or
   [open the dependency explorer](../../react/explorer/index.html).

Still choosing a library? [Compare graph libraries](../compare/). Working with a
coding agent? [Point it at the installed packages](./agent-start.md).

## Build from a source checkout

You only need this to change GraphSpotlight or run its examples locally. Run the
commands at the repository root with Node.js 22.13 or newer and pnpm 11.7.0.

```bash
pnpm install --frozen-lockfile
pnpm build
```

Then start an example. Vite prints the local URL.

```bash
pnpm exec vite examples/vanilla/quick-start \
  --config examples/vanilla/vite.config.ts
```

For the React version, use:

```bash
pnpm exec vite examples/react/quick-start \
  --config examples/react/vite.config.ts
```

To build the full site with all previews and downloadable source archives, run:

```bash
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm site:build
```

Serve `dist/site` from a local web server. The VitePress dev server only serves
the docs. The embedded examples come from the assembled site.
