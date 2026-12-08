---
sidebar: false
title: GraphSpotlight vs yFiles for HTML
description: Compare GraphSpotlight and commercial yFiles for HTML for dependency exploration, automatic layout, diagram editing and vendor support.
---

# GraphSpotlight vs yFiles for HTML

GraphSpotlight fits an embedded dependency explorer that reads your
application's data. yFiles for HTML is a commercial SDK to evaluate when users
author diagrams and the layout and routing are central to the editor.

## When yFiles fits

Consider a network diagram editor where users create and reconnect edges, then
reroute them around devices while preserving node positions. yFiles offers
interactive editing, several automatic layout families, and dedicated routing
and label-placement algorithms. Its first-party demos include interactive edge
routing and a business process diagram editor. [Automatic graph layout](https://docs.yworks.com/yfiles-html/dguide/getting_started-application/) · [Interactive edge routing](https://www.yfiles.com/demos/layout/interactiveedgerouting/) · [Business process editor](https://www.yfiles.com/demos/showcase/bpmn/)

For an exploration view, yFiles also provides shortest-path and reachability
algorithms and a filtered graph wrapper. [Graph analysis](https://docs.yworks.com/yfiles-html/dguide/analysis/) · [FilteredGraphWrapper](https://docs.yworks.com/yfiles-html/api/FilteredGraphWrapper/)

The commercial terms and quoted cost depend on the license configuration. The
HTML pricing page describes developer seats, covered domains, product updates and
engineering support. Include the domains and team size you actually need when
evaluating the trial and license. [yWorks pricing and support](https://www.yfiles.com/pricing) · [Software license agreement](https://www.yworks.com/products/yfiles-for-html/sla)

## When GraphSpotlight fits

Consider a service topology panel where a user must search for a service, trace
a directed call and inspect the link in the host app. GraphSpotlight coordinates
layout, Canvas drawing, picking and selection. Search, the inspector and
domain rules live in the application. Its optional editing capabilities are
experimental, and its GraphML adapter supports a bounded flat subset with
explicit IDs and typed scalar attributes. [Dependency Explorer guide](../guides/dependency-explorer.md) · [GraphML exchange](../guides/graphml-exchange.md)

GraphSpotlight's library code is MIT-licensed. It is a development preview, and
the adopting team owns its integration and upgrade checks. [Project status](../project-status.md)

## Try a dependency investigation

1. In the [Dependency Explorer](../../react/explorer/index.html), search for
   **Orders**, choose **Trace Orders → Payments**, then inspect the connection
   to see what the edge represents.
2. In [What-if Reachability](../../vanilla/what-if/index.html), start a scenario,
   remove **Load balancer A**, then **Load balancer B**. Compare the rerouted
   paths with the services that become unreachable. Discard the scenario to
   restore the original view.
3. For an authoring requirement, try the vendor's editing and routing demos
   using the same actions and layout constraints your users need.

Vendor documentation checked **December 8, 2026** against the yFiles for HTML
3.1 series. [yFiles release notes](https://www.yfiles.com/the-yfiles-sdk/web/yfiles-for-html/release-notes)

Written by the GraphSpotlight project. [All comparisons](./)
