---
title: Selection, Lasso and Context Menus
description: Reference for selection, group dragging, lasso, context menus, tooltips and touch behavior in a network graph.
---

# Selection, dragging and menus

This reference covers selection, dragging, lasso, context menus, tooltips and touch behavior. Use it when you connect pointer and keyboard input to your own UI.

Vanilla `attachGraphInput` and the React wrapper share a pointer controller. Graph-owned touch supports one-finger drag/pan, anchored two-finger pinch,
safe pointer-count transitions and optional long press. Page-owned touch leaves
scroll/browser pinch to the page. Nested forms and HTML-layer UI retain pointer
and wheel ownership. Physical-device touch validation remains a separate gate.

In vanilla, use `syncTouchAction()` with a live policy when a control changes
touch ownership between gestures. The controller reads the policy on input and
the browser needs the matching CSS before the next touch begins.

```ts
import { attachGraphInput } from '@graphspotlight/interactions'

const input = attachGraphInput(surface, engine, renderer, {
  policy: () => ({
    touchOwnership: scrollPage.checked ? 'page' : 'graph'
  })
})
scrollPage.addEventListener('change', input.syncTouchAction)

// On unmount:
scrollPage.removeEventListener('change', input.syncTouchAction)
input()
```

Try **Scroll the page with touch** in the [Vanilla interaction example](../../vanilla/interaction/index.html).

## Moving a selected group

```ts
import { attachGraphInput } from '@graphspotlight/interactions'

attachGraphInput(surface, engine, renderer, {
  policy: { dragSelectedNodes: true },
  onDragEnd(event) {
    console.log(event.group?.members, event.group?.reason)
  },
  onDragGroupReject(reason) {
    console.log(reason)
  }
})
// React uses the same controller:
// <Graph interactive={{ dragSelectedNodes: true }} ... />
```

This option defaults off. Grabbing a selected source node moves the accepted
visible source selection together; grabbing an unselected node preserves the
existing single-node gesture. Selection, edge selection, focus and highlights
stay independent. Existing lasso/selection helpers can construct membership.
Hidden, filtered, synthetic and fixed/controlled simulation nodes are excluded;
the terminal group report explains exclusions. Nodes outside the viewport can
still belong to the visible view. Core numeric/string ID aliases share one owner.

To drag a [view group](nested-groups.md#drag-a-group-by-its-box) by its box, use
`dragGroups`. It needs no selection.

All members use one cumulative world delta from the initial pointer grab and
the current camera, preserving relative positions during pan/zoom. Each changed
movement publishes one atomic position batch, including a final distinct pointer
up location. The active simulation instead uses one group preview and pins all
members together; its established final commit policy remains unchanged.
Nonpreview simulations reject group capture explicitly.

Defaults/hard ceilings are `maxDragNodes` 256/2048,
`maxDragSelectionIds` 4096/16384 and `maxDragViewNodes` 20000/100000. Oversized
captures reject entirely, without a partial moving selection or silent fallback.
An opt-in custom input host needs the structural `startNodeDragGroup` capability;
the engine supplies it. A session exposes immutable state, `move`, `end` and a
terminal subscription (32 listeners maximum), with explicit publication status.
Existing engine snapshot preparation/painting can still scale with graph size.

Escape, cancellation, pinch, unmount or external selection/source/view/style
changes retire membership and release capture. Accepted positions remain; this
is not undo. Escape only consumes an active graph gesture and leaves editable
descendants alone. React controlled selection remains parent-owned; proposed
selection is never used before acceptance. Parent graph replacement ends drag.
Observer failures can happen after an atomic batch commits; session reports
distinguish rejection from published-then-retired/errors and never promise
rollback. Late cleanup cannot retire a newer session.

Try the explicit group-selection buttons in the
[Vanilla interaction example](../../vanilla/interaction/index.html)
and [React callbacks example](../../react/callbacks/index.html).

The interactions package provides pure helpers for interpreting renderer pick
results, viewport math, and app-owned pointer workflows. The optional
`attachGraphInput` binding wires DOM input for vanilla applications. Neither
the helpers nor the binding require React or render UI overlays.

## State helpers

Current helpers include:

- hover state from renderer pick results
- node and edge selection state
- node drag sessions
- pan sessions
- wheel zoom helpers
- click payload helpers
- focus viewport helpers
- lasso state and node hit testing
- context-menu intent payload helpers
- tooltip intent payload helpers

These helpers return immutable state or payload objects. Most update helpers
return `{ state, previousState, changed }`, allowing integrations to skip redraw
work when nothing changed.

## Vanilla DOM binding

```ts
import { attachGraphInput } from '@graphspotlight/interactions'

const disposeInput = attachGraphInput(container, engine, renderer)
// Before removing the graph:
disposeInput()
engine.destroy()
```

The binding owns primary-pointer hover, single selection, node dragging,
background panning, and wheel zoom. Nodes and edges can be selected. Cancellation
releases the gesture without a click; disposal removes listeners and restores
`touch-action`. Mount the renderer on the same container. Add menus, tooltips,
and keyboard controls in the application. The React wrapper provides equivalent
pointer behavior through its own callback integration.

For a deployment that deliberately treats DOM line-mode wheel events as
steps, pass `policy: { wheelLineStepFactor: 1.2 }` to `attachGraphInput`.
Each nonzero vertical line-mode event applies one factor in its direction,
anchored at the pointer. Browser line counts can combine hardware detents,
and some devices emit pixel deltas. Use this option only where one line-mode
event is the intended step. Pixel-mode and page-mode wheel events and
browser-reported Ctrl+wheel pinch continue to use continuous input. Custom
listeners should read `deltaMode` before `deltaY` for Firefox's wheel units.

Edge auto-pan is opt-in for node dragging and region selection. Its speed ramps
up within the edge zone. To cap it at 120 CSS pixels per second, configure:

```ts
const detach = attachGraphInput(container, engine, renderer, {
  policy: { edgeAutoPan: { edgeZonePx: 24, speedPxPerSecond: 120 } }
})
```

When enabled without a speed override, its maximum is 720 CSS pixels per second.

See the dependency explorer for searchable DOM alternatives to canvas selection,
neighbor details, filters, layout switching, and keyboard viewport controls.

## Wire your own listeners {#app-owned-listener-flow}

Vanilla integrations usually follow this pattern:

1. Convert a DOM event into a screen point relative to the graph container.
2. Ask the renderer for `pick(point)`.
3. Pass the pick result into an interaction helper.
4. Update app state or engine interaction render state.
5. Let the engine schedule renderer redraws.

The vanilla interaction example covers hover, click selection, dragging,
context menus, tooltips, and app-owned status/menu UI.

## Selection and drag

Selection state stores selected node IDs and selected edge IDs separately.
Node dragging tracks one active node, pointer ID, start/current screen points,
current node position, and zoom-aware world delta. Applying a drag uses
`GraphStore.updateNodePosition`.

## Lasso selection

Lasso state tracks rectangle or polygon geometry in screen and world space.
`nodeIdsInLasso` identifies nodes in the lasso and `applyLassoSelection`
composes the result with selection state. These helpers select nodes. To include
edges, use the pointer controller's region selection with
`edges: 'both-endpoints'`.

## Context menus

`contextMenuEventFromPick` creates node, edge, or canvas menu intent payloads
with screen point, world point, viewport, and trigger source. Apps own the menu
DOM, commands, focus management, and whether to call `preventDefault()` on the
browser event.

Keyboard-triggered menus should provide the screen point where the menu should
open, such as the focused item center or viewport center, and pass
`{ trigger: 'keyboard' }`.

On a focusable Vanilla surface, opt into menu requests with `onContextMenu`.
Pointer and label hits follow the viewer pick policy. Menu and Shift+F10
prefer visible focus, then the last selected click target that is still
selected. When selection comes entirely from the application, the adapter
uses the last selected node, or the last selected edge if there is no node
selection. Otherwise it requests a canvas menu. A graph-owned touch long
press uses the existing `policy.longPressMs` timer and can also call
`onLongPress`. Overlays and page-owned touches keep their own input.

```ts
const detach = attachGraphInput(surface, engine, renderer, {
  contextMenuTiming: 'native',
  includeItemAnchor: true,
  contextMenuBlocked: () => appGestureActive,
  onContextMenu(event) {
    if (!canOpenMenu(event)) return false
    openMenu(event)
    return true
  }
})
```

Return `true` synchronously or call `event.nativeEvent.preventDefault()` when
the host opens a menu. With `contextMenuTiming: 'native'`, an observer callback
or a handler that returns `false` leaves the browser default available. For
long press, return `true` after opening the menu. Each keyboard request or
long press is reported once. Active graph drags, regions and edge editing
connections suspend host menu requests. Use `contextMenuBlocked` for
application-owned gestures.

`rightButtonPan` defaults to false. When enabled it respects `policy.pan`
and `policy.dragThresholdPx` and defaults to
`contextMenuTiming: 'after-secondary-press'`. This mode reserves early browser
menus so a press can become a pan, and only short presses request a host menu.
Some browsers send `contextmenu` before the mouse moves. Choose `'native'`
to decide immediately in the native event. If the host opens that menu,
the same press is consumed and cannot start a pan. If a pan is already active,
the host does not receive a menu request.

Set `cursorFeedback: true` on `attachGraphInput` to show `pointer` over
graph items and `grabbing` during a pan. The adapter restores the prior
inline cursor when it releases ownership. Use `onPanLifecycle` for one
`started` event when the camera moves and one `completed` or `cancelled`
event. Cancellation carries a reason. The option covers ordinary pointer,
single-touch and enabled secondary panning, and retains the existing
`onPanCancel` contract.

The React, Vue, Svelte and Angular components show these cursors by default. Set
`cursorFeedback` to `false` to turn them off.

## Mouse wheel and trackpad

`wheelAction` sets what a mouse wheel or a two-finger scroll does. Pass it in
`policy` for `attachGraphInput`, or in the `interactive` prop of a component.

| Value    | Mouse wheel or two-finger scroll | Use it for                      |
| -------- | -------------------------------- | ------------------------------- |
| `'zoom'` | zooms at the pointer (default)   | full-screen graphs              |
| `'pan'`  | moves the graph                  | diagram editors, trackpad users |
| `'page'` | scrolls the page                 | a graph inside a longer page    |
| `'auto'` | trackpad moves, mouse zooms      | people with either device       |

Pinching and Ctrl or Command with the wheel zoom in every mode. The graph follows
the fingers: a pinch to twice the size zooms to about twice. `pinchZoomSensitivity`
makes that faster or slower than the default of 0.01.

`'auto'` guesses the device from the size and direction of the steps, because
browsers do not name it. Some mice report small, smooth steps and then move the
graph. Offer your users a setting if that matters.

While a person holds a node or the background, the wheel does nothing, and the
page does not scroll away under the pointer.

### Lists inside cards

An element inside an HTML card that can scroll, for example with `overflow: auto`,
gets the wheel while it can move further in that direction. One movement of the wheel
stays where it began. So a list that reaches its end does not suddenly zoom the graph,
and zooming goes on when the pointer gets over a card. Ctrl or Command with the wheel
and pinching always zoom the graph.

## When the graph moves under the pointer

A layout, live data or a camera move can put another node under a mouse that rests.
When the movement ends, the graph decides again what is hovered, so highlight and
tooltip belong to what is under the mouse. During a movement that does not end, it
does so once a second. A custom host of `createGraphInputController` needs
`onAnyLifecycle` for this, which the engine has.

## Let the graph glide on

Set `panInertia: true` and the graph keeps moving for a moment when a person lets
go of it in motion. The next press, wheel or camera change stops it. A press that
stops the graph selects nothing. People who ask their system for less motion do
not get this movement.

```tsx
<Graph graph={graph} interactive={{ panInertia: true }} />
```

## A graph inside a page that scrolls

Set `sharedScroll: true` when people scroll past the graph. It replaces
`wheelAction` and `touchOwnership`:

| Input                         | What happens                        |
| ----------------------------- | ----------------------------------- |
| Mouse wheel, one finger       | scrolls the page                    |
| Ctrl or Command and the wheel | zooms the graph                     |
| Two fingers                   | move and zoom the graph             |
| Tap                           | selects, as before                  |
| Dragging with the mouse       | moves the graph or a node as before |

Whoever scrolls over the graph sees a short hint. Translate it, or pass an empty
string for no hint:

```tsx
<Graph
  graph={graph}
  interactive={{
    sharedScroll: {
      wheelHint: 'Strg + Mausrad vergrößert den Graphen',
      touchHint: 'Den Graphen mit zwei Fingern bewegen'
    }
  }}
/>
```

Style the hint with the class `graphspotlight-scroll-hint` or the CSS variables
`--graphspotlight-scroll-hint-background`, `-color` and `-font`. One finger does
not move nodes in this mode.

## Highlight neighbors on hover

Set `highlightNeighbors: true` on `attachGraphInput`, or use the prop of the same
name on a component. Hovering a node highlights its direct neighbors and dims
the rest. When the pointer leaves, your own highlight comes back. Pass
`'outbound'` or `'inbound'` to follow one direction.

## Tooltips

Set `tooltip: true` on `attachGraphInput`, or use the `tooltip` prop, to show the
label of the hovered node or edge. A function returns your own text or element.
Text is never read as HTML. Return `null` for no tooltip.

The tooltip of a node sits beside it and leaves its name free. The tooltip of an
edge sits at the pointer. With `true`, a node whose whole name is already visible
gets no tooltip, because it would only repeat the name. It gets one when the name is
hidden, shortened or cut off. Your own function always decides itself.

```ts
attachGraphInput(surface, engine, renderer, {
  tooltip: (item) =>
    item.type === 'node:tooltip' ? `Owner: ${item.node.data?.owner}` : null
})
```

The tooltip disappears shortly after the pointer leaves, on a press, when the user
pans or zooms, and with Escape. The pointer can move onto it, so people with a
screen magnifier can read a long text, and everyone can select it or use a link in
your own content. Until the pointer leaves, it covers the part of the graph below
it. Style it with the class `graphspotlight-tooltip` or the CSS
variables `--graphspotlight-tooltip-background`, `-color`, `-font` and `-shadow`.
With a keyboard, the item focused in the
[built-in item list](./accessibility-and-input.md#built-in-item-list) gets the
tooltip and the neighbor highlight. Touch users do not get it, so keep important
details available elsewhere in your page.

### Build your own tooltip

`tooltipEventFromPick` creates node, edge, or canvas tooltip intent payloads
with screen point, world point, viewport, trigger, and delay metadata. Apps own
the tooltip DOM, async content, focus behavior, and dismissal.

Set `includeItemAnchor: true` on the Vanilla DOM input to include visible
renderer geometry in context menu events. It defaults to false. For tooltips,
read the same geometry and pass it to the existing event helper.

```ts
import { tooltipEventFromPick } from '@graphspotlight/interactions'
import { resolveGraphItemAnchor } from '@graphspotlight/renderer'

const viewport = engine.getViewport()
const hit = engine.pick(pointer)
if (hit?.type === 'node') {
  const result = resolveGraphItemAnchor(
    renderer,
    { type: 'node', id: hit.nodeId },
    viewport
  )
  const event = tooltipEventFromPick(hit, viewport, {
    anchor: result.status === 'visible' ? result.anchor : undefined
  })
  showTooltip(event)
}
```

`screenPoint` and `anchor` use CSS pixels relative to the graph surface,
independent of Canvas device pixel ratio. To place an overlay in the document,
add the surface's client rectangle origin and the window's scroll offset.
Node anchors contain the visible body bounds, including its native stroke.
Edge anchors follow the viewport-visible centerline after clipping to the
endpoint bodies. They contain the visible source, target, and length midpoint.
The renderer omits anchors when a full current paint is unavailable or the
visible geometry cannot be determined, such as for custom drawing, dashed
strokes, or locally altered paths at crossings.

Renderers can implement `getItemAnchorResult(item, snapshot?, viewport?)` to
distinguish `visible` with an anchor, `hidden` for confirmed absence from the
painted viewport, and `unknown` for custom geometry or an unavailable matching
paint. A supplied snapshot identifies the exact paint. Callers with only a
viewport can request matching camera geometry. Canvas reports `unknown` when
a painted label remains but body geometry cannot anchor the item.

`resolveGraphItemAnchor()` uses a `visible` or `hidden` result directly and
consults `getItemAnchor()` when the result is `unknown` or the renderer only
supports that method. A Canvas subclass that overrides only `getItemAnchor()`
keeps its override for focus, menus and tooltips. The inherited Canvas
`getItemAnchorResult()` reports `unknown` for such subclasses, which can
implement their own visibility evidence by overriding it explicitly.
Keyboard menus skip `hidden` items and try the visible selection. When
visibility remains `unknown`, keyboard menus can fall back to the logical
position. Pointer menus and tooltips keep the pointer's `screenPoint` and omit
the `anchor` when geometry is unavailable.

Tooltip content should not be the only way to access critical graph
information. See `accessibility-and-input.md` for the current accessibility and
input-mode checklist.

## What the package does not cover

The package intentionally stops before global shortcuts, action registries,
plugin lifecycles, undo/redo, command palettes, and framework-specific event
props. React can adapt these helpers later without changing the core model.

## Keyboard focus

`@graphspotlight/interactions` provides pure `FocusTarget` helpers and configurable
shortcut matching. Focus is one immutable node/edge/null value, separate from
selection and highlights. `moveFocus` wraps over application-supplied visible
items; `reconcileFocus` clears an item removed by data updates or filtering.
`focusToInteractionRenderState` preserves all other interaction fields.

Applications own DOM listeners, editable-target classification, command execution,
and default prevention. See the interactions package README and the shared
keyboard adapter used by vanilla interaction and React callbacks. Optional
bindings never capture Tab or install global listeners. A navigation filter is
shown for keyboard candidates.

The framework components attach [a hidden item list](./accessibility-and-input.md#built-in-item-list)
with its own keys. When your app binds the same keys to the graph, pass
`itemList={false}` and `tabIndex={0}`.
