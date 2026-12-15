---
description: Compare GraphSpotlight and Linkurious Ogma for grouping records and investigating individual connections in an application.
---

# GraphSpotlight or Ogma

A supply chain team wants to group suppliers by country, open one group and inspect a single shipment. Which parts can the SDK handle, and which decisions belong to the application?

## Group and inspect records

[Ogma](https://doc.linkurious.com/ogma/latest/) is the commercial JavaScript SDK from Linkurious. This comparison covers the SDK only. Its [transformations](https://doc.linkurious.com/ogma/latest/tutorials/transformations/) can filter nodes, group them and combine edges. [Visual grouping](https://doc.linkurious.com/ogma/latest/tutorials/grouping/) lets users see group members together. Try grouping by country and checking which individual shipments remain accessible.

GraphSpotlight separates [views](../concepts/composable-views.md) from the source records. The app chooses grouping rules and what to show in the inspector. Try the [dependency explorer](../../react/explorer/index.html), trace Orders to Payments, then hide and show a service type. Check how your app should handle a selection that becomes hidden.

## Check the integration

Run the same group, expand and inspect sequence on your own data in both tools. Check whether a user can get from an aggregate back to the exact source record after an update.

Linkurious distinguishes [trial and licensed builds](https://doc.linkurious.com/ogma/latest/tutorials/getting-started/install.html#trial-and-licensed-builds). Confirm distribution and support terms for your deployment. GraphSpotlight’s library code is public under the MIT license. The SDK packages are not yet on npm. Your team maintains the integration and tests upgrades.

The Ogma capabilities here come from Linkurious documentation. This comparison includes no performance measurements.

[Compare other libraries](./index.md) · [How GraphSpotlight works](../concepts/how-it-works.md)
