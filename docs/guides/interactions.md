---
title: Handle Clicks, Hover and Drag on a Graph
description: Respond to clicks, hover, node dragging, panning and wheel zoom in a network graph and connect them to your own panels and menus.
---

# Add pointer interactions

Respond to clicks, hover, node dragging, panning and wheel zoom, and connect
them to your own UI. The pointer binding covers single selection; see
[interactions](../concepts/interactions.md) for the full reference.

## Respond to a node click

Start with the live [Vanilla starter](../getting-started/vanilla.md#a-larger-example)
or [React starter](../getting-started/react.md#a-larger-example). Each
shows the picked node ID in an output next to the graph.

The vanilla `attachGraphInput()` binding adds primary-pointer hover, node and
edge single selection, node drag, background pan, and wheel zoom. It uses the
same container, engine, and renderer as the graph view.

[Open the live interaction example](../../vanilla/interaction/index.html) or
[view its deployed source](../../source/examples/vanilla/interaction/src/main.ts.html).

## Attach and dispose the binding

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph,
  renderer,
  layout,
  viewport,
  interactionStyles: {
    hover: { node: { stroke: '#0284c7', strokeWidth: 3 } },
    selection: { node: { stroke: '#7c3aed', strokeWidth: 4 } },
    drag: { node: { opacity: 0.75 } }
  }
})

engine.mount(container)
await engine.runLayout({ fitToView: { padding: 48 } })

const disposeInput = attachGraphInput(container, engine, renderer, {
  onClick(pick) {
    if (pick?.type === 'node') {
      console.log('selected node', pick.nodeId)
    } else if (pick?.type === 'edge') {
      console.log('selected edge', pick.edgeId)
    } else {
      console.log('selection cleared')
    }
  },
  onDragEnd() {
    console.log('node position updated')
  }
})

window.addEventListener(
  'pagehide',
  () => {
    disposeInput()
    engine.destroy()
  },
  { once: true }
)
```

Call the disposer before destroying the engine or removing the surface. The
binding removes its listeners and restores the container's previous
`touch-action` style.

## Add app-owned UI

GraphSpotlight exposes picking and pure payload helpers for UI that belongs in the
application. For example, a context-menu listener can call
`renderer.pick(screenPoint)`, then pass the result and current viewport to
`contextMenuEventFromPick()`. `tooltipEventFromPick()` follows the same pattern.
Your application owns the menu: its DOM, content, dismissal, focus and async
loading. The same applies to a tooltip you build yourself.

The React `Graph` component already integrates hover, click, selection, drag,
pan, and zoom. Use callbacks such as `onNodeClick`, `onEdgeClick`,
`onCanvasClick`, `onSelectionChange`, and `onNodeDragEnd`. Set the `tooltip` prop
to [show the label of the hovered item](./common-tasks.md#highlight-the-neighbors-of-a-node).
Context menus and richer tooltips stay in your app.

## Switch between a select tool and a hand tool

`createGraphInputModes` keeps a set of policies and the one in use:

```ts
import {
  attachGraphInput,
  createGraphInputModes
} from '@graphspotlight/interactions'

const modes = createGraphInputModes()
attachGraphInput(surface, engine, renderer, { policy: modes.policy })
modes.bindKeys(surface, {
  press: { v: 'select', h: 'hand' },
  hold: { Space: 'hand' }
})
```

With `select`, a drag on the background selects with a rectangle, and the middle
mouse button or two fingers move the graph. With `hand`, every press moves the
graph and nothing gets selected. Holding the space bar uses the hand until it is
let go. A key that arrives during a drag waits for its end.

Pass your own tools as `modes`. Each is an input policy, and `base` holds what
all of them share. `modes.setMode` is for your buttons, and `modes.onChange`
tells them which tool is in use. In React, pass `modes.policy()` as `interactive`
and set state in `onChange`.

## Select nodes that lie on top of each other

Set `selectBehind: true` in the policy. Alt or Option and a click then selects
what lies beneath the selected item, and after the last one the topmost again.
Some Linux desktops use Alt and a drag to move windows.

For touch, show a list: `engine.pickAll(point)` returns every node and edge at a
point, the topmost first.

## Select the neighbors of a selection

`expandSelection` adds the neighbors of the selected nodes and the edges to them.
Each call goes one step further:

```ts
import {
  createSelectionState,
  expandSelection,
  selectionToInteractionRenderState
} from '@graphspotlight/interactions'

const selection = expandSelection(
  engine.viewSnapshot(),
  createSelectionState(engine.getInteractionState()),
  { direction: 'out' }
)
engine.setInteractionState(
  selectionToInteractionRenderState(
    selection.state,
    engine.getInteractionState()
  )
)
```

`viewSnapshot()` follows only what filters and groups show. `snapshot()` follows
the whole graph.

<a href="../../storybook/?path=/story/selection-tools--selection-tools" target="_self">Try the tools in Storybook</a>.

## Refine selection with a bounded region

Opt into the shared controller with `regionSelection`; the default remains off.
Both the native adapter and React `interactive` accept the same policy:

```ts
const policy = {
  regionSelection: {
    shape: 'rectangle',
    activation: 'shift',
    operation: 'subtract',
    nodes: true,
    edges: 'both-endpoints',
    limits: { maxNodes: 10000, maxEdges: 50000, maxPoints: 256 }
  }
} as const
```

Shift-drag graph background for a rectangle; `shape:'polygon'` follows the pointer.
Use explicit `operation:'replace'|'add'|'subtract'|'toggle'` controls. Nodes match
their visible centers. Edges match only when **both eligible endpoint centers**
are inside, including each parallel edge and loop. Intersecting a curved edge
alone does not select it. Collapsed groups and aggregate edges are separate
visible owner IDs; additive/subtractive operations preserve unhit hidden source
selection. The operation changes selection once on release and leaves source
data, layout, and position versions unchanged. Budgets reject the whole proposal.
Escape, pointer cancellation, a second touch, or changed source/view/camera/
accepted selection ends the gesture without reverting independent changes.

Wire `createGraphRegionOverlay(surface).update` to `onRegionChange` for optional
pointer-transparent feedback; the surface must already be positioned. Dispose
the overlay with the input binding. Events have controller-local `regionId` and
`phase` fields so older reentrant terminal events cannot erase a newer preview.
Provide readable selection results and explicit controls alongside the Canvas.
The [native interaction](../../vanilla/interaction/index.html) and
[React callbacks](../../react/callbacks/index.html) examples demonstrate this.

Native `onSelectionChange` defaults to a controlled proposal. Set
`selectionControlled:false` to notify then let the host publish automatically.
React derives controlled behavior from its `selection` prop. A deferred app
callback must check the optional second argument's `proposal.isCurrent()`
immediately before accepting; after a new selection, source/view/camera change,
Escape, or dispose it returns false. The guard retains one small live validity
scope until termination, releases all captured geometry on proposal, and loses
host references after termination. App-owned policy functions are checked on
input and guard calls; they cannot notify an idle controller by themselves.

## Provide a non-Canvas path

The React `Graph` surface has one accessible image role and label. The Canvas
renderer itself does not expose each node and edge as semantic DOM. If users
need to search, inspect, or operate on graph items without a pointer, add
companion DOM such as a result list, details panel, status region, and explicit
fit or selection buttons. The dependency explorer demonstrates this pattern.

Shared keyboard helpers are available, but applications own DOM listeners,
focus order, editable-field protection, and announcements. Current automated
evidence covers Chromium keyboard workflows. It does not certify screen-reader
behavior, physical touch devices, every browser, or an accessible semantic
node/edge tree.

See [accessibility and input](../concepts/accessibility-and-input.html) and the
[interactions API](../api/reference/modules/_graphspotlight_interactions.html).

## Focused diagram navigation recipe

The <a href="../../storybook/?path=/story/focused-diagram-navigation--navigate-diagram" target="_self">focused diagram navigation story</a>
binds an opt-in diagram mode with the public input controller. It accepts the
Space key only on its focused Canvas host. A mouse press started in that mode
owns pan until release or cancellation, even if Space is released first.
The same controller handles normal node drag and Shift region selection.

In diagram mode, plain wheel deltas pan a focused surface in both axes.
Ctrl+wheel goes through the existing pinch/zoom path, while Meta+wheel uses
ordinary anchored zoom. Editable fields, nested scrollers, composition,
touch scrolling and wheel input on an unfocused surface retain their native
handling. The recipe resets its Space state on focus loss and supports Escape,
pointer cancellation and lost capture.

## Rectangle focus and camera bounds

`engine.zoomToRectangle({minX, minY, maxX, maxY}, {padding})` focuses an explicit
world region with asymmetric screen padding and existing zoom limits. It uses
the shared camera and leaves source positions/selection unchanged. It adds no
competing lasso/rectangle-drag gesture.

Use `viewportConstraints: {panExtent: {minX, minY, maxX, maxY}}` at construction
or `setViewportConstraints(config)` later. Pan, wheel/pinch, keyboard, minimap,
resize, layout fit and animated camera samples obey this application policy
through existing engine calls. An axis whose visible world span exceeds the
extent is centered; zoom limits remain authoritative. Remove policy with
`setViewportConstraints(undefined)` to retain the camera and resume free
navigation. Invalid policy does not cancel animation or publish.

Saved Views preserve camera while application bounds remain external. Restore
returns its effective camera and reports `centerClamped`/`zoomClamped` when policy
prevents exact restoration. Direct renderer consumers can use `fitWorldRectangle`
and `constrainViewportToBounds` explicitly. The
[interaction example](../../vanilla/interaction/index.html)
provides region focus and camera limits with ordinary input controls.
