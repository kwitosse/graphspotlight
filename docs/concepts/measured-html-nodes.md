---
title: HTML Nodes on a Canvas Graph
description: Show HTML cards as graph nodes when a node needs rich content, measure their size for the layout and know what exports leave out.
---

# HTML node cards

The components do all of this for you: [`renderNode`](react.md#draw-nodes-with-your-own-components)
in React, the [`node` slot](vue.md#draw-nodes-with-your-own-components) in Vue, and the
[`node` snippet or `graphspotlightNode`](svelte-angular.md#draw-nodes-with-your-own-components)
in Svelte and Angular. Use the parts on this page without a framework, or when you need
control over the layer.

Show HTML cards on top of Canvas nodes when a node needs rich content. The cards
are an optional layer and are not included in bitmap exports.

The [measured HTML cards example](/react/html-nodes/) uses the same layout,
geometry and input ownership for vanilla and React cards. Cards are HTML layers
above the Canvas node bodies; they are not a second graph engine.

## One body geometry

`engine.updateNodeMeasurements([{ id, width, height }])` patches positive finite
world-local body dimensions atomically. It selects an explicit rectangular body,
even when width/height equal the old circle diameter. `getNodeMeasurements()`
returns immutable values; `clearNodeMeasurements(ids?)` restores base geometry.
Measurements never write source data, style attributes, positions or versions.

The same rectangle drives Canvas drawing, precise containment, edge boundary
attachments, spatial indexing/culling, label offsets, group backgrounds and
size-aware layout obstacles. `RenderNode.size` contains its exact dimensions;
`radius` is only a conservative extent on measured rectangles. By default a
custom Canvas visual decorates the rectangle and keeps its base fill and point
picking. Use [`measuredBody: 'replace'`](custom-canvas-visuals.md) to let the
visual paint the body and define point picking. The rectangle still supplies
the measured size and edge attachment geometry.

Changing dimensions invalidates render/layout geometry and routed artifacts,
increments the metrics revision and stales in-flight jobs. Capable layouts receive
generated measured geometry if no caller-owned geometry is installed. Layouts
that explicitly ignore geometry retain that limitation. Manually installed
geometry must preserve active measured body dimensions. Explicit caller metric
revisions compose with the engine revision, so reusing a font revision does not
hide a later card resize.

## Vanilla cards

```ts
import { createHtmlNodeLayer } from '@graphspotlight/renderer'

const cards = renderer.addLayer(
  createHtmlNodeLayer({
    measurements: engine,
    maxMounted: 100,
    mountCard(content, context) {
      const title = document.createElement('strong')
      title.textContent = context.node.label ?? String(context.node.id)
      content.append(title)
      return {
        update(next) {
          title.textContent = next.node.label ?? String(next.node.id)
        }
      }
    }
  })
)
// Before removing the graph/component:
cards.dispose()
```

The helper owns a rectangular clipped shell. Mount application content inside
it, without changing the outer boundary. ResizeObserver measures unscaled
`offsetWidth/offsetHeight` including the shell border. Camera transforms and DPR
do not alter local measurements. Initially empty React/content roots are not
published as tiny replacement bodies; cards start hidden until their accepted
dimensions match a rendered snapshot. Subsequent content changes reconcile on
the next render while preserving input focus. Repeated equal-size reports cause
no geometry revision or render loop.

Only eligible visible nodes near the viewport mount DOM, with overscan,
conservative estimated unmeasured size, a configurable `maxCardSize` and
`maxMounted` cap. Selected/focused/hovered nodes have priority; reduced detail
uses the Canvas fallback for other cards. Offscreen/filter removal tears down
DOM while retaining valid source measurements for later layouts/remounts.
Full graph loads reset measurements and removed IDs are pruned.

Native inputs own their events through the existing exclusive HTML layer, so
typing, wheel and pointer gestures do not trigger graph navigation. Within an
active layer, removing the currently focused card focuses the named layer group. Applications remain
responsible for their surrounding semantic navigation and screen-reader tests.

## Ownership and asynchronous work

The layer establishes an owner token with its first measurement. Teardown clears
only dimensions still owned by that session. A newer application update or a
successor layer can replace ownership even at identical sizes; old reports and
cleanup cannot overwrite or erase it. Direct integrations can use `owner`,
initial `claim: true`, `expectedSourceVersion` and `expectedView` guards. A null
expected view explicitly guards the original untransformed view.

Card contexts expose a content-epoch `signal`, `isCurrent()` and lifetime
`onCleanup`. Cancel old data/asset work on the signal, and check `isCurrent()`
before writing asynchronously. Register listeners/resource/React-root cleanup
with `onCleanup`; it runs on card removal, not merely content changes. The
internal observer has separate source/view epochs, so queued deliveries from
filtered/deleted/reused IDs cannot publish new measurements.

## React binding

```tsx
import { createRoot } from 'react-dom/client'
import { createReactHtmlNodeLayer } from '@graphspotlight/react'

const cards = renderer.addLayer(
  createReactHtmlNodeLayer({
    measurements: engine,
    createRoot,
    renderCard: (context) => <ServiceCard node={context.node} />
  })
)
```

The injected root must supply `render` and `unmount`. No react-dom dependency is
added to the shared renderer/engine packages. Root identity is retained across
camera/resize updates; visibility removal disposes it. These independent roots
do not automatically inherit a parent tree's React context, so wrap any required
providers in `renderCard`. If disposing during another React commit, inject an
unmount wrapper that queues `root.unmount()` in a microtask.

## Image export

The cards of `renderNode` in React, and of the same feature in Vue, Svelte and
Angular, are elements of the page. An exported PNG, SVG or PDF shows a box of the
same size in their place, in the color of the node and with its `label`, or its
`id` without one. A recorded video leaves them out.

The rest of this section is about an HTML layer that you add yourself.

Bitmap export includes the Canvas rectangle fallback and reports the active HTML
layer ID in `omittedLayerIds`. HTML content is never silently rasterized, so a
DOM card's text/form/image is not claimed to appear in the exported bitmap.
This is the supported expanded rectangle basis; arbitrary custom outer-path
clipping and attachment parity remain separate work.

In the [measured cards example](../../react/html-nodes/index.html), choose
**Export PNG with cards** to download a PNG or vector SVG of the API and Worker
cards. Both use the same application-owned 128 × 32 status badge and title.
The example supplies one reusable Canvas visual with a matching SVG rectangle
and text. Its inputs accept a bounded plain title and a fixed status palette.
Neither exporter reads the DOM or loads a resource. Inputs outside that subset
keep the normal Canvas body. The downloads report the active HTML layer as
omitted. Form drafts and DOM controls stay in the browser.
