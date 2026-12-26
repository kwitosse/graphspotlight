---
title: 'Getting Started: Draw Your First Graph'
description: Install the npm alpha, draw a small service map in TypeScript or React and replace the sample with your own data.
---

# Getting started

Install a package, draw a small service map and replace the data with your own.
The quickstarts use the same data and take you to the same result.

## Choose a quickstart

<div class="start-paths">
  <a href="./vanilla.html"><strong>TypeScript</strong><span>Create an engine and mount it on a Canvas. No framework needed.</span></a>
  <a href="./react.html"><strong>React</strong><span>Render the graph with a component that cleans up after itself.</span></a>
</div>

To try it without installing anything, edit the
[TypeScript starter](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/vanilla)
or the [React starter](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/react)
in your browser with StackBlitz.

Vue, Svelte and Angular have their own components. See the
[Vue guide](../concepts/vue.md) and the
[Svelte and Angular guide](../concepts/svelte-angular.md).

For an app with server rendering, start with the guide for [Next.js](./nextjs.md),
[Nuxt](./nuxt.md), [SvelteKit](./sveltekit.md) or [Astro](./astro.md).

## Install the packages

Most React apps need two packages:

```sh
npm install @graphspotlight/react @graphspotlight/layouts
```

The TypeScript quickstart lists its own command. The
[installation guide](./isolated-consumers.md) also covers Next.js, workers and a
content security policy. All 24 SDK packages are available on npm as `0.1.0-alpha.6`.

## What GraphSpotlight does for you

GraphSpotlight handles drawing, layout, hit testing, selection and the camera.
Your app loads the data, maps records to stable node and edge IDs and shows its
own detail panels. [How it works](../concepts/how-it-works.md) explains the
parts, and [project status](../project-status.md) lists the current limits.

## Next steps

1. [Map your own records](./vanilla-payments.md) to nodes and edges, or follow
   the [React version](./react-payments.md).
2. [Choose a layout](../guides/layouts.md) that fits the structure of your data.
   For thousands of nodes, read [large graphs](../guides/large-graphs.md).
3. [Style nodes and edges](../guides/styling.md) from fields in your records.
4. [Look up a common task](../guides/common-tasks.md), such as highlighting
   neighbors or downloading a PNG.
5. [Handle clicks, selection and dragging](../guides/interactions.md).
6. [Browse the examples](../examples/) or
   [open the dependency explorer](../../react/explorer/index.html).

Coming from React Flow, Cytoscape.js, vis-network, yFiles or GoJS? [Move your graph](../migrations/).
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
