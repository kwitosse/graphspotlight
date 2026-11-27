---
sidebar: false
---

# Graphora or Sigma.js

**Evaluate Sigma.js** when your application already uses Graphology or when you
want a WebGL renderer and can supply positions and manage view updates in your
app. Sigma consumes a Graphology graph. Choose an arrow edge program and opt in
to edge events if the inspector needs clicks on directed links.
[Sigma rendering](https://www.sigmajs.org/concepts/rendering/) ·
[Sigma interaction events](https://www.sigmajs.org/how-to/interactivity/interactions-events/) ·
[Graphology mutation API](https://graphology.github.io/mutation.html)

**Evaluate Graphora** when you want layout, rendering, picking, selection and
controlled updates coordinated by the same engine. Run the
[Vanilla or React starter](../getting-started/) from revision-matched preview
tarballs. Click **Gateway → Orders**, then add Payments and check the
selection. Graphora's MIT license covers its own library code. With either
tool, budget for fetching data, rendering the inspector, business rules and
maintaining the integration.

## Hand the same graph to Sigma

Use `examples/shared/quick-start.ts` from the
[Vanilla starter archive](../../vanilla/quick-start/source.tar). The first
three nodes are Gateway, Orders and Database. Explicit edge keys distinguish
dependencies even when endpoints repeat. The adapter exports string keys, keeps source and target
order, and sets Graphology's `undirected` flag from the source edge direction.
Meaningful domain data is copied into Graphology attributes by the mappers.

In a Vite TypeScript app, install `sigma@3.0.2`, `graphology@0.26.0`, and the
matching local `@graphora/core`, `@graphora/renderer` and
`@graphora/adapter-graphology` tarballs. Install `@types/events@3.0.3` as a
development dependency for Sigma's TypeScript declarations. Keep the starter's
shared module next to this entry. Add a `#graph` element with at least 360 pixels of height and a
`#details` output with `aria-live="polite"`. The example supplies positions and displays the clicked
dependency in the HTML output. When loading Payments in a Sigma app, place the
new node, add the next directed edge and keep the selected edge key in app state. Call `renderer.kill()` when the host view is disposed.

<<< ../recipes/sigma-dependencies.ts

The Graphora starter was compiled and exercised in Chromium from installed
preview packages. The Sigma handoff was compiled and clicked in Chromium with
Sigma 3.0.2 and Graphology 0.26.0.
For a representative workload, run both with your graph's shape and target
devices.

To move the other way, from Graphology into Graphora, follow the
[Graphology migration guide](../migrations/graphology.md).

## Checked versions

Checked on **November 27, 2026**. npm lists Sigma **4.0.6** as `latest`
(4.0.0 was released on October 8, 2026) and Graphology **0.26.0**. The handoff
above was last run with Sigma 3.0.2; it has not been re-run on Sigma 4, so check
the [Sigma changelog](https://github.com/jacomyal/sigma.js/blob/main/CHANGELOG.md)
before copying it into a Sigma 4 app.
