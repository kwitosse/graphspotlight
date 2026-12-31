---
title: Show Hop Distance in Rings
description: Arrange nodes in rings around a start node by the number of hops, to see what is near, far or unreachable.
---

# Explore hop distances

Show how many hops separate services, arranged in rings around a start node.
Use this to see what is near, far or unreachable.

[Open the live example](../../vanilla/hop-rings/index.html) ·
[Copy the TypeScript recipe](../../source/examples/vanilla/hop-rings/src/recipe.ts.html)

Choose a start and destination in a fictional service network. Every outgoing
link takes one hop. Node positions come from the public radial layout. The
background layer draws the selected start’s rings from the layout diagnostics,
and the HTML legend lists their members. The dashed outer ring marks services in
the same weakly connected component that the start cannot reach.

With Gateway as the start, Catalog and Payments are one hop away. Dispatch and
Ledger are two hops away. Warehouse takes three hops via Catalog and Dispatch.
Audit has a link to Warehouse that points toward Warehouse, so Audit is
unreachable from Gateway. Try choosing Audit as the start to reach Warehouse in
one hop. Choosing the same service in both controls gives a zero-hop route.

## Use the recipe in your graph

Copy `recipe.ts` into a consumer that already uses `@graphspotlight/core`,
`@graphspotlight/analytics`, `@graphspotlight/layouts` and
`@graphspotlight/renderer`. Pass the same snapshot and existing start ID to
`createHopView` whenever the start changes. Apply its `layout` to the engine and
register both layers returned by `createHopRingLayers` on your canvas renderer.
Give the factory callbacks for the active `component` and surface colors, and
set `theme.label.visible` to `false` when creating the engine so the overlay
owns labels.
The overlay tests a fixed set of positions for each label. Ring labels stay on
their rings, and each text box clears the visible node symbols and earlier
labels. For denser data, the HTML legend still lists services and hop distances
when a label has no clear position on the canvas.

Use `view.pathTo(destinationId)` to read the ordered node and edge IDs. Give
the original edges in `edgeIds` a heavier stroke. The traversal picks the first
discovered parallel edge in snapshot order. For the Gateway–Catalog pair that
edge is `catalog-primary`, and `catalog-retry` retains the regular stroke.
When `pathTo` returns `null`, clear the highlight and report that the destination
is unreachable. For a disconnected graph, the layer displays the rings of the
start’s component and `pathTo` also returns `null` for destinations outside it.

Native selects and the legend disclosure support keyboard navigation. Reset
restores Gateway and Warehouse. Start changes update the layout immediately,
so the demo uses the same motion-free behavior with reduced motion enabled.
