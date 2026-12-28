---
title: GraphSpotlight vs. GoJS
description: GoJS is a commercial library for diagram editors. GraphSpotlight is open source and made for reading graphs that come from data. Prices and limits.
---

# GraphSpotlight or GoJS

GoJS is a commercial library for diagrams that people draw and edit.
GraphSpotlight is open source and made for graphs that come from data and that
people read.

## At a glance

|                             | GraphSpotlight                                                                                     | GoJS 4                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Made for                    | Exploring connected data                                                                           | Flowcharts, org charts and other diagram editors           |
| Drawing                     | Canvas, [WebGL experimental](../guides/gpu.md)                                                     | Canvas by default, SVG as an option                        |
| Editing                     | [Experimental](../guides/editing.md)                                                               | Drag from a palette, copy, link, resize, undo              |
| Layouts                     | [Included](../guides/layouts.md)                                                                   | Five in the core, ten more as extension code               |
| Lines around nodes          | [Obstacle routing](../concepts/obstacle-routing.md)                                                | `AvoidsNodes` routing, with hops or gaps where lines cross |
| Search, filter, details     | [Ready-made](../guides/explore.md)                                                                 | You build them                                             |
| Keyboard and screen readers | [A list of all nodes and edges](../concepts/accessibility-and-input.md#built-in-item-list)         | Focus navigation, with announcements you should adapt      |
| Frameworks                  | React. [Vue](../concepts/vue.md), [Svelte and Angular](../concepts/svelte-angular.md) experimental | React package, guides for Angular and Svelte               |
| Support                     | No contract                                                                                        | Email and forum, one year included                         |
| License                     | MIT, no key                                                                                        | Commercial, per developer                                  |

## Choose GoJS when

- Your users draw. A palette, linking, snapping and undo are ready and mature.
- You need special diagrams such as swimlanes or sequence diagrams.
  Its [samples](https://gojs.net/latest/samples) cover many of them.
- You want a vendor who answers your questions under a contract.

[Layouts](https://gojs.net/latest/intro/layouts.html) ·
[Link routing](https://gojs.net/latest/intro/links.html) ·
[Accessibility](https://gojs.net/latest/intro/accessibility.html) ·
[GoJS with React](https://gojs.net/latest/intro/react.html) ·
[SVG renderer](https://gojs.net/latest/intro/SVGContext.html)

## Choose GraphSpotlight when

- The graph comes from your data, and nobody draws it by hand.
- People search it, filter it, follow a path and open details.
- You want to ship without a license key, also in an open source project.

GraphSpotlight is an alpha, so its API can still change.
[Install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project)
and pin the version.

## What it costs

On December 28, 2026 the [GoJS price list](https://gojs.net/latest/pricing) showed
$3,995 for one independent consultant, $6,990 for up to three developers and
$11,950 for up to twenty. Each license includes the right to distribute your app
without an end date and one year of support and updates. Personal,
non-commercial use is free, and academic terms are on request.

GraphSpotlight costs nothing. You still pay for the time to build and maintain
your app, and there is no support contract to buy. For an editor, the hours that
GoJS saves can be worth more than its price.

## Move an existing diagram

The [migration guide](../migrations/gojs.md) maps models, templates and layouts and
converts your node and link arrays. It also says when to stay.

## Checked versions

Checked on **December 28, 2026** against the GoJS **4.0** documentation. The newest
version on npm was 4.0.7. GoJS needs a license, so we did not install or measure it.

[Compare other graph visualization libraries](./index.md)
