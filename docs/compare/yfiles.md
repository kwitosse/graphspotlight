---
title: GraphSpotlight vs. yFiles for HTML
description: Compare GraphSpotlight and yFiles for HTML for reading connected data, automatic layout, diagram editing, license costs and support.
---

<script setup>
import depotLight from '../../.github/media/depot-light.png'
import depotDark from '../../.github/media/depot-dark.png'
import depotCompactLight from '../../.github/media/depot-compact-light.png'
import depotCompactDark from '../../.github/media/depot-compact-dark.png'
</script>

# GraphSpotlight vs. yFiles for HTML

Both draw connected data so that people can read it. They differ most in layout depth,
editing, license and support.

<div class="comparison-choices">
  <section class="comparison-choice comparison-choice-graphspotlight">
    <h2>GraphSpotlight</h2>
    <p><strong>Show and explore connected data in your app.</strong> Open source, no license key. Alpha, without a support contract.</p>
  </section>
  <section class="comparison-choice">
    <h2>yFiles for HTML</h2>
    <p><strong>Get the widest choice of layouts and help from its engineers.</strong> Mature layout, routing and editing in a commercial SDK.</p>
  </section>
</div>

## Read a large diagram

Many teams choose yFiles to read graphs, not only to edit them. Most of its
[published customer stories](https://www.yworks.com/blog/label/Case-Studies)
are about finding a way through networks, software or organizations.

yFiles is ahead in these points:

- It has more layout styles, routing styles and options to combine them.
- Its layouts and routers have been used in products for many years.
- yWorks engineers answer support questions.

GraphSpotlight arranges a graph by itself, keeps nodes in place when data
arrives, and collapses groups. Its
[hierarchical layout](../guides/layouts.md) measures cards, draws edges with
right angles and leaves room for names. It follows
[rules for layers and order](../guides/layouts.md#rules-for-layers-and-order), and can
[keep the known order](../guides/layouts.md#keep-the-order-when-data-changes) and
[pinned nodes](../guides/layouts.md#pinned-nodes-in-the-hierarchical-layout) when data
changes. There are also layouts for [org charts](../concepts/structural-layouts.md#organization-charts),
[family trees](../concepts/structural-layouts.md#family-trees),
[right angles without a direction](../guides/layouts.md#right-angles-without-a-direction)
and [many well-known diagrams](../concepts/diagram-layouts.md).

## See how a closure changes a route

<figure class="comparison-proof">
  <picture class="comparison-graph-light">
    <source media="(max-width: 600px)" :srcset="depotCompactLight" width="700" height="894" />
    <img :src="depotLight" width="1868" height="606" alt="Depot graph before and after a closure. The route switches from S to A to T, taking 2 minutes, to S to B to T, taking 5 minutes." />
  </picture>
  <picture class="comparison-graph-dark">
    <source media="(max-width: 600px)" :srcset="depotCompactDark" width="700" height="894" />
    <img :src="depotDark" width="1868" height="606" alt="Depot graph before and after a closure. The route switches from S to A to T, taking 2 minutes, to S to B to T, taking 5 minutes." />
  </picture>
  <figcaption>
    <p><strong>All links open</strong><span>S → A → T in 2 minutes</span></p>
    <p><strong>S → A closed</strong><span>S → B → T in 5 minutes</span></p>
  </figcaption>
</figure>

<div class="comparison-actions">

[Open the What-if depot demo](../../vanilla/what-if/index.html)

</div>

Disable S → A, then reset the scenario. The [What-if example](../concepts/graph-investigations.md#what-if-reachability)
calculates a route from app-defined closures and travel times, then highlights
that route on the graph. A routing engine for diagram connectors solves a
different problem: keeping the drawing readable when its geometry changes.

## Edit and reroute a diagram

[yFiles for HTML](https://www.yfiles.com/the-yfiles-sdk/web/yfiles-for-html)
bundles graph editing with a broad automatic layout and routing toolkit. The
[interactive routing demo](https://www.yfiles.com/demos/layout/interactiveedgerouting/)
recalculates affected connector geometry after an edit. The
[BPMN editor](https://www.yfiles.com/demos/showcase/bpmn/) shows a specialist
workflow. For an editor, test port reconnection, obstacle routing, and the
required notation and save/reload cycle with a representative diagram.

GraphSpotlight provides [opt-in editing](../guides/editing.md) with ports, undo,
right-angled edges that people can move, and
[tables with rows and columns](../guides/lane-tables.md). It is experimental. The
application implements domain validation and persistence. Evaluate the required authoring operations individually,
especially for specialist routing or a full BPMN editor.

## Inspect a service call

GraphSpotlight’s [framework-independent engine and React binding](../concepts/sdk-boundaries.md)
can run the same graph and view logic inside a TypeScript or React application.
The application owns the records, view rules and inspector. In the
[React service explorer](../../react/explorer/index.html), trace Orders to
Payments, then inspect the HTTP connection. In
[Waterpipe](../../vanilla/waterpipe/index.html),
[a custom Canvas edge visual](../concepts/custom-canvas-visuals.md#waterpipe-edges)
maps link utilization to width. Set Primary to 20% and Secondary to 85% to see
the same custom visual draw different widths from the two values.

## Check the agreement

**GraphSpotlight SDK.** The [MIT license](../../GRAPHORA-LICENSE.txt) allows
commercial and closed-source use, modification and redistribution. Copies or
substantial portions must carry the copyright and permission notices.
GraphSpotlight itself has zero SDK license fees, requires no license key and
has no mandatory vendor SaaS. Integration, maintenance, infrastructure,
third-party services or add-ons, and any purchased support carry their own costs.
The SDK is in [Alpha](../project-status.md) and has no published support SLA.
GraphSpotlight `0.1.0-alpha.10` is available from npm.
[Install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project).

**yFiles for HTML.** The commercial SDK uses
[development and distribution licenses](https://docs.yworks.com/yfiles-html/dguide/license_registering/).
On December 23, 2026 the [price list](https://www.yfiles.com/pricing) showed yearly
licenses before tax, from €9,200 or $11,000 for one named developer and one domain
up to €55,200 or $66,000 for a site license with four domains. The
[license agreement](https://www.yworks.com/products/yfiles-for-html/sla) also
describes licenses that do not expire. If a yearly license ends without renewal,
an application built with it may stop working. Check the current terms with yWorks.

Specialist editing, routing and access to vendor engineers can reduce the
work of building and maintaining an editor. Compare that effort with the
license and support terms for the proposed application.

Use the same data, interactions and deployment requirements in both evaluations.
The examples demonstrate workflows. This comparison provides no cross-SDK
performance benchmark.

Moving an existing app? The [migration guide](../migrations/yfiles.md) maps the
concepts and says what is missing.

[Compare other graph visualization libraries](./index.md)
