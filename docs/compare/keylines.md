---
title: GraphSpotlight vs. KeyLines and ReGraph
description: KeyLines and ReGraph are commercial SDKs for investigations. Compare layouts, combos, time bar, maps, license and support with GraphSpotlight.
---

# GraphSpotlight or KeyLines and ReGraph

KeyLines (JavaScript) and ReGraph (React) are commercial SDKs from Cambridge
Intelligence, often used for fraud, security and other investigations.
GraphSpotlight covers many of the same tasks as open source, but is much younger.

## At a glance

|                         | GraphSpotlight                                                                                     | KeyLines and ReGraph                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Status                  | Public alpha                                                                                       | Mature products                                                 |
| Drawing                 | Canvas, [WebGL experimental](../guides/gpu.md)                                                     | WebGL, with Canvas as fallback                                  |
| Layouts                 | [Included](../guides/layouts.md)                                                                   | Organic, sequential, radial, structural, lens                   |
| Groups                  | [Nested groups that open and close](../concepts/nested-groups.md)                                  | Combos that open and close                                      |
| Time                    | [Timeline](../guides/timeline.md)                                                                  | Time bar. KronoGraph, a separate product, draws whole timelines |
| Maps                    | [MapLibre](../guides/maplibre-overlay.md)                                                          | Leaflet. MapWeave is a separate product                         |
| Analysis                | [Paths, communities, centrality](../guides/analytics.md)                                           | Paths, clusters, centrality                                     |
| Notes on the graph      | [Annotations](../concepts/annotations.md)                                                          | Annotations                                                     |
| Search, filter, details | [Ready-made](../guides/explore.md)                                                                 | Functions to filter. You build the controls                     |
| Export                  | PNG, JPEG, SVG, [PDF](../concepts/pdf-export.md), [on a server](../guides/server-images.md)        | PNG, JPEG, SVG, PDF                                             |
| Frameworks              | React. [Vue](../concepts/vue.md), [Svelte and Angular](../concepts/svelte-angular.md) experimental | ReGraph for React, KeyLines for everything else                 |
| Support                 | No contract                                                                                        | Email support during UK working hours                           |
| License                 | MIT, no key                                                                                        | Subscription                                                    |

## Choose KeyLines or ReGraph when

- You need a mature product now, with a vendor who answers and helps you plan.
- Your graphs are large and dense, and WebGL has to be the default.
- You combine the graph with a detailed timeline or a rich map, and want both
  from the same vendor.

[KeyLines](https://cambridge-intelligence.com/keylines/) ·
[ReGraph features](https://cambridge-intelligence.com/regraph/features/) ·
[KeyLines chart API](https://developers.cambridge-intelligence.com/api/keylines/chart) ·
[Leaflet maps](https://developers.cambridge-intelligence.com/docs/keylines/leaflet-integration) ·
[Graph analysis](https://developers.cambridge-intelligence.com/docs/regraph/graph-analysis) ·
[Time bar](https://developers.cambridge-intelligence.com/docs/regraph/timebar)

## Choose GraphSpotlight when

- You want to start today without a trial, a quote or a license key.
- You want to read, change and ship the source code.
- Search, filters, details and path finding should be there from the start.
- Your app must keep running whether or not you renew a contract.

GraphSpotlight is an alpha, so its API can still change.
[Install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project)
and pin the version. The [fraud investigation example](../guides/fraud-investigation.md)
shows an investigation with it.

## Check the agreement

Cambridge Intelligence publishes [plans](https://cambridge-intelligence.com/pricing/)
but no amounts. On December 28, 2026 they were a free trial of usually 21 days, a
paid proof of concept of about three months, and a subscription of one to three
years. The price depends on how many people use your app. According to the
[procurement page](https://cambridge-intelligence.com/pricing/procurement/), the
right to distribute ends with the subscription, and the component then stops
working. Ask the vendor for the current terms.

GraphSpotlight has no license fee. It also has no support contract, so your team
carries the work that a vendor would otherwise do.

## Checked versions

Checked on **December 28, 2026** against the public documentation of KeyLines
**8.15** and ReGraph **5.13**. Both need a license, so we did not install or measure
them. We found nothing about keyboard or screen reader access in the pages linked
here, so ask the vendor if you need it.

[Compare other graph visualization libraries](./index.md)
