---
description: Evaluate GraphSpotlight and yFiles for HTML with a service investigation and a diagram editing task.
---

# GraphSpotlight or yFiles for HTML

Do people mostly inspect connections, or do they also draw and maintain diagrams? Try both tasks on a small network from your application.

## Edit and reroute a diagram

Move a device, reconnect one of its links and check which other routes change.
[yFiles for HTML](https://www.yfiles.com/the-yfiles-sdk/web/yfiles-for-html) is a commercial graph visualization SDK. Its [interactive routing demo](https://www.yfiles.com/demos/layout/interactiveedgerouting/) shows how to recalculate affected routes after an edit. The [BPMN editor](https://www.yfiles.com/demos/showcase/bpmn/) shows a more specialized authoring workflow.

GraphSpotlight offers [opt-in editing](../guides/editing.md). Check the operations your users need, including how your app validates and saves changes. An interactive viewer alone does not establish that the whole editor workflow is covered.

## Inspect a service call

In the [GraphSpotlight explorer](../../react/explorer/index.html), select Orders, trace the call to Payments and inspect its details. Try the same task in yFiles. Include the work to connect your own data, search controls and inspector.

## Check the agreement

Ask yWorks which developer seats, deployment domains, updates and support your project needs. [yWorks licensing and pricing](https://www.yfiles.com/pricing)

GraphSpotlight’s library code is public under the MIT license. The SDK packages are not yet on npm. Your team maintains the integration and tests upgrades. This comparison uses yWorks documentation and demo descriptions. It includes no performance measurements.

[Compare other libraries](./index.md) · [How GraphSpotlight works](../concepts/how-it-works.md)
