---
title: 'Getting Started: Draw Your First Graph'
description: Install the npm alpha, draw a small service map with React, Vue, Svelte, Angular or plain TypeScript and replace the sample with your own data.
---

# Getting started

Install a package, draw a small service map and replace the data with your own.
The quickstarts use the same data and take you to the same result.

## Choose a quickstart

<div class="start-paths">
  <a href="./vanilla.html"><strong>TypeScript</strong><span>Create an engine and mount it on a Canvas. No framework needed.</span></a>
  <a href="./react.html"><strong>React</strong><span>Render the graph with a component that cleans up after itself.</span></a>
  <a href="./vue.html"><strong>Vue</strong><span>Use the component in a Vue 3 app, with or without Nuxt.</span></a>
  <a href="./svelte.html"><strong>Svelte</strong><span>Use the component in a Svelte 5 app, with or without SvelteKit.</span></a>
  <a href="./angular.html"><strong>Angular</strong><span>Use the standalone component in Angular 20.3 or newer.</span></a>
</div>

To try it without installing anything, edit a starter in your browser with
StackBlitz: [TypeScript](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/vanilla),
[React](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/react),
[Vue](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/vue),
[Svelte](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/svelte)
or [Angular](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/angular).

For an app with server rendering, start with the guide for [Next.js](./nextjs.md),
[Nuxt](./nuxt.md), [SvelteKit](./sveltekit.md) or [Astro](./astro.md).

For one HTML file, CodePen or a page from Django or Rails, use the graph
[without a build step](./without-build.md).

For a notebook, install the [Python package](./python.md) with `pip`.

## Install the packages

Most apps need two packages, the component for their framework and the layouts:

```sh
npm install @graphspotlight/react @graphspotlight/layouts
```

Use `@graphspotlight/vue`, `svelte` or `angular` in place of `react`.

The TypeScript quickstart lists its own command. The
[installation guide](./isolated-consumers.md) also covers Next.js, workers and a
content security policy. All 27 SDK packages are available on npm as `0.1.0-alpha.10`.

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
