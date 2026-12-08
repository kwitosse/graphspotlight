---
sidebar: false
title: GraphSpotlight vs Ogma.js
description: Compare GraphSpotlight and Linkurious Ogma.js for dependency exploration, WebGL rendering, graph transformations and commercial support.
---

# GraphSpotlight vs Ogma.js

GraphSpotlight fits a dependency tool where people inspect individual
relationships and test hypothetical changes against a source graph. Linkurious
Ogma is a commercial JavaScript SDK for interactive graph applications that
need built-in grouping, transformations and layouts.

## When Ogma fits

Consider a supply-chain investigator who groups suppliers by country, expands a
group on demand and switches between an overview and a detailed network. Ogma's
transformation API can filter the graph and aggregate nodes or edges. Ogma also provides a shortest-path
algorithm. It offers
automatic layouts and WebGL-first rendering. Linkurious documents a Canvas
fallback when WebGL support is limited, so check the renderer and interactions
on the devices you support. [Transformations](https://doc.linkurious.com/ogma/latest/tutorials/transformations/) · [Grouping](https://doc.linkurious.com/ogma/latest/tutorials/grouping/) · [Shortest-path example](https://doc.linkurious.com/ogma/latest/examples/shortest-path.html) · [Compatibility](https://doc.linkurious.com/ogma/latest/tutorials/getting-started/compatibility.html)

Linkurious offers a watermarked trial and a licensed build available through
its authenticated distribution. It also advertises professional services.
Check what your commercial agreement includes and which versions are supported.
[Trial and licensed builds](https://doc.linkurious.com/ogma/latest/tutorials/getting-started/install.html#trial-and-licensed-builds) · [Professional services](https://linkurious.com/ogma/) · [Version support policy](https://doc.linkurious.com/ogma/latest/versions/)

## When GraphSpotlight fits

Consider a service owner investigating the effect of taking both load balancers
offline. GraphSpotlight's example compares directed reachability against a
baseline, shows rerouted paths and lost services, and lets the user discard the
scenario. The application owns the source data, analysis workflow and inspector
UI. Its Canvas renderer and TypeScript engine can also drive a React view with
a synchronized list and app-owned filters. [Graph investigations](../concepts/graph-investigations.md) · [Dependency Explorer guide](../guides/dependency-explorer.md)

GraphSpotlight's library code is MIT-licensed and available as a development
preview. The adopting team owns integration and upgrade testing. Canvas is the
default renderer, and the WebGL2 backend is an experimental opt-in.
[Project status](../project-status.md)

## Try an investigation workflow

1. In the [Dependency Explorer](../../react/explorer/index.html), select
   **Orders**, trace its link to **Payments**, and inspect what the connection
   represents. Toggle a component type to see how the filter changes the view.
2. In [What-if Reachability](../../vanilla/what-if/index.html), remove
   **Load balancer A**, inspect the remaining path through **Load balancer B**,
   then remove B and compare the lost services. Discard the scenario to
   restore the original view.
3. For a grouping requirement, try [the Linkurious parts-origin example](https://doc.linkurious.com/ogma/latest/examples/iphone-parts.html).
   Use the same group, expand and filter actions when evaluating your own data.

Linkurious documentation checked **December 8, 2026** against Ogma **6.1.2**.
[Ogma changelog](https://doc.linkurious.com/ogma/latest/changelog.html)

Written by the GraphSpotlight project. [All comparisons](./)
