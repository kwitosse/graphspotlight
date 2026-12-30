---
title: GraphSpotlight vs. Linkurious Ogma
description: Compare GraphSpotlight and Linkurious Ogma for embedded graph exploration, grouping, WebGL, SDK licensing and integration effort.
---

<script setup>
import explorerPreview from '../../examples/gallery/previews/react-explorer.webp'
</script>

# GraphSpotlight vs. Ogma.js

Both let people explore connected data in your app. They differ most in maturity,
built-in tools and license.

<div class="comparison-choices">
  <section class="comparison-choice comparison-choice-graphspotlight">
    <h2>GraphSpotlight</h2>
    <p><strong>Show and explore connected data in your app.</strong> Open source, no license key. Alpha, without a support contract.</p>
  </section>
  <section class="comparison-choice">
    <h2>Ogma.js</h2>
    <p><strong>Use integrated exploration tools.</strong> Mature WebGL, grouping and transformations in a commercial SDK.</p>
  </section>
</div>

## Follow one call through a service map

<figure class="comparison-proof comparison-proof-explorer">
  <img :src="explorerPreview" width="640" height="360" alt="The service graph highlights a path from Storefront through API Gateway and Orders to Payments. Other connections are muted." />
  <figcaption>
    <p><strong>Traced service call</strong><span>Storefront → API Gateway → Orders → Payments</span></p>
  </figcaption>
</figure>

<div class="comparison-actions">

[Open the React service explorer](../../react/explorer/index.html)

</div>

Set Storefront as the path source and Payments as the target, then inspect
Orders → Payments. On edge selection, the React explorer resolves the edge
ID against the app’s data and shows the call’s direction, description and
HTTP protocol in the app’s details panel. The
[service explorer guide](../guides/dependency-explorer.md) explains the integration.

## Group and inspect records

[Ogma](https://doc.linkurious.com/ogma/latest/) is the JavaScript SDK from
Linkurious. Its [WebGL renderer](https://doc.linkurious.com/ogma/latest/tutorials/renderer-state/)
is the default. [Transformations](https://doc.linkurious.com/ogma/latest/tutorials/transformations/)
can filter nodes, group elements and combine edges.
[Visual grouping](https://doc.linkurious.com/ogma/latest/tutorials/grouping/)
provides a way to draw related elements together, and groups can be nested.
Version 6.1 added a [geo module](https://doc.linkurious.com/ogma/latest/changelog.html)
for MapLibre, Mapbox, Google Maps and deck.gl. GraphSpotlight draws on
[MapLibre](../guides/maplibre-overlay.md) and
[Leaflet](../guides/other-maps.md), and has examples for Mapbox and deck.gl. This comparison covers the
embedded SDK. Linkurious Enterprise is a separate product.

GraphSpotlight’s [composable views](../concepts/composable-views.md) can apply
ordered source filters before a [nested grouping view](../concepts/nested-groups.md).
Visible items retain references to their source records. The application defines
grouping rules and can use the ready-made [search, filter, details panel and path
finder](../guides/explore.md), with the same
[framework-independent engine and React binding](../concepts/sdk-boundaries.md).
The SDK’s current view contract supports one nested group forest after source
filters. Filters that run after grouping and asynchronous transformations are
outside that contract.

## Check the integration

Group suppliers by country, expand one group, and open a shipment by its source
ID. Repeat after a record update. Compare the work needed to implement grouping,
retain source identity and restore selection. Test representative graph size and
target devices for each renderer. The service explorer demonstrates the
inspection step. The [nested groups guide](../concepts/nested-groups.md) covers
the separate grouping primitives.

For a graph whose edges carry domain meaning, the
[Waterpipe demo](../../vanilla/waterpipe/index.html) uses
[a custom Canvas edge visual](../concepts/custom-canvas-visuals.md#waterpipe-edges)
to vary line width with utilization. The [What-if depot demo](../../vanilla/what-if/index.html)
shows app-defined rules driving a new highlighted route after a link closes.

## Compare license and operating costs

**GraphSpotlight SDK.** The [MIT license](../../GRAPHORA-LICENSE.txt) allows
commercial and closed-source use, modification and redistribution. Copies or
substantial portions must carry the copyright and permission notices.
GraphSpotlight itself has zero SDK license fees, requires no license key and
has no mandatory vendor SaaS. Integration, maintenance, infrastructure,
third-party services or add-ons, and any purchased support carry their own costs.
The SDK is in [Alpha](../project-status.md) and has no published support SLA.
GraphSpotlight `0.1.0-alpha.10` is available from npm.
[Install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project).

**Ogma.js.** Linkurious documents separate
[trial and licensed builds](https://doc.linkurious.com/ogma/latest/tutorials/getting-started/install.html#trial-and-licensed-builds).
On December 23, 2026 we found no public price for Ogma, so ask Linkurious for a
quote. The newest version was 6.1.3.
Integrated grouping and transformations can reduce the code a team builds
and maintains. Compare that effort with the distribution, update and support
terms for the intended deployment.

This comparison provides no cross-SDK performance benchmark.

[Compare other graph visualization libraries](./index.md)
