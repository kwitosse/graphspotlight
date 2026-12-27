---
title: GraphSpotlight vs. Sigma.js
description: Compare a Canvas SDK with built-in layouts to a WebGL renderer built on Graphology, and hand the same graph to both.
---

# GraphSpotlight or Sigma.js

Sigma.js is a WebGL renderer for Graphology graphs. GraphSpotlight combines a
Canvas renderer with layouts, selection and data updates.

## What Sigma.js offers

Sigma.js fits when your application already uses Graphology, or when you want a
WebGL renderer and can supply positions and manage view updates in your app.
Sigma consumes a Graphology graph. Declare an arrow extremity, map it in
the edge styles and opt in to edge events if the inspector needs clicks on
directed links.
[Sigma rendering](https://www.sigmajs.org/concepts/rendering/) ·
[Sigma interaction events](https://www.sigmajs.org/how-to/interactivity/interactions-events/) ·
[Sigma edge extremities](https://www.sigmajs.org/how-to/edges/extremities/) ·
[Graphology mutation API](https://graphology.github.io/mutation.html)

## What GraphSpotlight offers

GraphSpotlight fits when you want layout, rendering, picking, selection and
controlled updates coordinated by the same engine. Run the
[Vanilla or React starter](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project)
with the published npm alpha. Click **Gateway → Orders**, then add Payments
and check the selection. GraphSpotlight's MIT license covers its own library code. With either
tool, budget for fetching data, rendering the inspector, business rules and
maintaining the integration.

## Hand the same graph to Sigma

Use `examples/shared/quick-start.ts` from the
[Vanilla starter source checkout](../getting-started/#build-from-a-source-checkout). The first
three nodes are Gateway, Orders and Database. Explicit edge keys distinguish
dependencies even when endpoints repeat. The adapter exports string keys, keeps source and target
order, and sets Graphology's `undirected` flag from the source edge direction.
Meaningful domain data is copied into Graphology attributes by the mappers.

In a Vite TypeScript app, install `sigma@4.0.6`, `graphology@0.26.0`, and the
matching local `@graphspotlight/core`, `@graphspotlight/renderer` and
`@graphspotlight/adapter-graphology` tarballs. Install `@types/events@3.0.3` as a
development dependency for Sigma's TypeScript declarations. Keep the starter's
shared module next to this entry. Add a `#graph` element with at least 360 pixels of height and a
`#details` output with `aria-live="polite"`. The example supplies positions and displays the clicked
dependency in the HTML output. When loading Payments in a Sigma app, place the
new node, add the next directed edge and keep the selected edge key in app state. Call `renderer.kill()` when the host view is disposed.

<<< ../recipes/sigma-dependencies.ts

The GraphSpotlight starter was compiled and exercised in Chromium from installed
preview packages. The Sigma handoff was compiled with strict TypeScript and clicked in Chromium
with Sigma 4.0.6 and Graphology 0.26.0: the Gateway → Orders edge shows its
arrow and a click writes it into `#details`. Sigma 4 replaced the v3 program
classes with primitives and styles, so the earlier v3 version of this recipe
(`EdgeArrowProgram`, top-level `enableEdgeEvents`) no longer compiles. The
recipe keeps v3's pixel sizes with `itemSizesReference: 'screen'`; see the
[v3 to v4 migration guide](https://www.sigmajs.org/how-to/technical/migration-v3-v4/).
For a representative workload, run both with your graph's shape and target
devices.

To move an existing view to GraphSpotlight, follow
[Move from Sigma.js](../migrations/sigma.md). It uses Sigma 4.1.4. To hand over
only the data, use the [Graphology guide](../migrations/graphology.md).

## Checked versions

Checked on **November 27, 2026** with Sigma **4.0.6** (npm `latest`; 4.0.0 was
released on October 8, 2026) and Graphology **0.26.0**. The handoff above was
compiled and clicked on that version. Changes after it are listed in the
[Sigma changelog](https://github.com/jacomyal/sigma.js/blob/main/CHANGELOG.md).
