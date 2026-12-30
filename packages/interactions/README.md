# @graphspotlight/interactions

Pan, zoom, drag, selection, keyboard and touch input for GraphSpotlight graphs.

**Stability:** stable candidate, one of the six core packages. The API can still
change during the public alpha.

[Website](https://graphspotlight.dev/) · [Docs](https://graphspotlight.dev/docs/) · [Examples](https://graphspotlight.dev/gallery/) · [GitHub](https://github.com/kwitosse/graphspotlight)

## Install

```sh
npm install @graphspotlight/interactions
```

Using React? Start with
[`@graphspotlight/react`](https://www.npmjs.com/package/@graphspotlight/react),
which installs this package. This is a public alpha. APIs can change between releases, so pin the exact version.

## API notes

`attachGraphResultList` is an optional native ordered result presenter with
keyed focus retention, literal text, unavailable explanations and explicit
pending/error states. Structural rows and callbacks keep it independent from
analytics; it never computes or selects. See [graph investigations](../../docs/concepts/graph-investigations.md)
and the example (`examples/vanilla/investigations/`).

## Shared pointer and touch controller

`attachGraphInput(surface, engine, renderer, options)` and the React adapter use
the same `createGraphInputController`. Configure independent hover, click,
selection, drag, pan and zoom through `options.policy`.

```ts
import { attachGraphInput } from '@graphspotlight/interactions'

const detach = attachGraphInput(surface, engine, renderer, {
  policy: { touchOwnership: 'graph', longPressMs: 500 },
  onLongPress: (pick) => showApplicationMenu(pick)
})
```

Graph-owned touch uses one finger for node drag/background pan and two fingers
for anchored pinch/pan. Returning to one finger rebases a fresh pan without
resuming the old node drag or emitting a ghost click. Capture loss, cancellation
and disposal release the full gesture and timers. Already-applied positions
remain; cancellation does not undo graph data. Long press is callback-only;
movement, another pointer or release disarms it. `longPressMs: 0` disables it.
Keyboard focus/highlight and selection stay independent; touch creates no hover.

Use `touchOwnership: 'page'` or `touch: false` to leave browser scrolling/pinch
untouched (`touch-action: auto`). With `touchOwnership: 'page'` a tap still
clicks and selects, while `touch: false` ignores every touch. Mouse/pen behavior
remains configurable.
When the DOM attachment uses a policy function, call `input.syncTouchAction()`
after changing touch ownership and before the next gesture. The browser decides
touch ownership before dispatching the gesture. The attachment restores its
original inline value and priority on detach if it still owns that style.
React updates ownership through its `interactive` prop.

Only surface/direct renderer-Canvas targets start gestures. Nested forms,
contenteditable UI and HTML-layer widgets retain pointer/wheel input. Synthetic
groups pan rather than attempting unsupported source-store writes. Guarded
engine picking is used when available, including stale-view rejection. Framework
adapters can propose selection through an external callback rather than applying
it immediately. Automated Chromium touch/mouse/keyboard regressions are covered;
physical-device/browser touch behavior remains a separate unverified gate.

## DOM Input Binding

`attachGraphInput(container, engine, renderer)` adds primary-pointer hover,
node/edge selection, node dragging, background panning and wheel zoom to a
mounted vanilla graph. Call its returned disposer before destroying the engine.
It uses a structural host interface and has no engine or React dependency.
Optional `onClick` and `onDragEnd` callbacks support app-owned status UI.

See [interaction concepts](../../docs/concepts/interactions.md) and the vanilla
interaction example. Keyboard controls and menus remain app-owned. A simple
tooltip and neighbor highlighting are built in as `tooltip` and
`highlightNeighbors`.

## Programmatic Highlight

Highlight is immutable visual emphasis independent from hover, focus,
selection, and drag. `createHighlightState`, `replaceHighlight`, and
`clearHighlight` manage explicit node and edge IDs.

`highlightNeighborhood(snapshot, { nodeId, mode })` derives a depth-one
neighborhood from a public graph snapshot. `direct` and `all` include inbound
and outbound relations; `inbound` and `outbound` respect directed edges.
`highlightToInteractionRenderState` copies only highlight IDs into an existing
renderer interaction state, preserving its other fields.

## Hover State

The first interaction primitive is framework-agnostic hover state. It converts
renderer pick results into immutable hover state without owning selection,
focus, drag, DOM listeners, or React behavior.

```ts
import {
  createHoverState,
  updateHoverFromPick
} from '@graphspotlight/interactions'

let hover = createHoverState()
const update = updateHoverFromPick(hover, renderer.pick(point, snapshot))

if (update.changed) {
  hover = update.state
}
```

Hover state tracks node and edge targets separately:

- `hoveredNodeId`
- `hoveredEdgeId`

Canvas and miss picks clear hover. Selection, focus, click handling, dragging,
and pointer listener lifecycle are intentionally left to later interaction
tasks.

## Selection State

Selection state is also framework-agnostic and stores node and edge IDs
separately. It does not require edge picking to be implemented, and it does not
own click handling, keyboard shortcuts, selected styling, hover, focus, or drag
state.

```ts
import {
  createSelectionState,
  selectItem,
  toggleSelection
} from '@graphspotlight/interactions'

let selection = createSelectionState()
selection = selectItem(selection, { type: 'node', nodeId: 'a' }).state
selection = toggleSelection(selection, { type: 'edge', edgeId: 'ab' }).state
```

Selection helpers return `{ state, previousState, changed }`, so integrations
can skip redraws for idempotent operations. Selected IDs are duplicate-free,
in deterministic insertion order, and frozen.

Use `selectionToInteractionRenderState(selection)` when a renderer snapshot
needs the selected node and edge arrays. Visual selected styling is still owned
by later styling work.

## Node Dragging

The shared controller optionally supports `policy.dragSelectedNodes: true`.
It captures the accepted visible source selection, moves it with one atomic
world-delta publication, and shares group pins with an active preview simulation.
Budget rejection, fixed/synthetic exclusions and terminal reasons remain explicit;
Escape/cancel keeps already accepted positions. Existing anchor callbacks expose
optional immutable `group` metadata. React uses the same controller. See the
[interaction guide](../../docs/concepts/interactions.md) for limits, lifecycle,
controlled-selection behavior and the two runnable examples.

The default single-node drag is represented as a pure drag session. It tracks one active node,
an optional pointer ID, start/current screen points, and the current node
position in world coordinates.

```ts
import {
  applyNodeDragPosition,
  startNodeDrag,
  updateNodeDrag
} from '@graphspotlight/interactions'

let drag = startNodeDrag({
  nodeId: 'a',
  pointerId: 1,
  screenPoint: { x: 100, y: 100 },
  nodePosition: { x: 0, y: 0 },
  viewport
}).state

drag = updateNodeDrag(drag, {
  pointerId: 1,
  screenPoint: { x: 120, y: 100 },
  viewport
}).state

applyNodeDragPosition(store, drag)
```

Screen-space movement is divided by the viewport zoom, so a 20px pointer move
at zoom `2` moves the node by 10 world units. Applying a drag uses
`GraphStore.updateNodePosition`, preserving core position-update and
`graph:changed` events.

This package does not yet attach DOM pointer listeners or call
`setPointerCapture`; integrations can use the stored pointer ID as the
framework-agnostic capture token until pointer lifecycle work lands.

## Pan And Zoom

Pan and zoom controls wrap the renderer viewport utilities with small
interaction-state helpers. They do not attach DOM event listeners.

```ts
import {
  startPan,
  updatePan,
  zoomViewportByWheel
} from '@graphspotlight/interactions'

let pan = startPan({
  pointerId: 1,
  screenPoint: { x: 120, y: 80 },
  viewport
}).state

const nextPan = updatePan(pan, {
  pointerId: 1,
  screenPoint: { x: 140, y: 80 }
})

const nextZoom = zoomViewportByWheel(nextPan.viewport!, {
  screenPoint: { x: 200, y: 120 },
  deltaY: -100
})
```

`updatePan` uses the viewport from pan start plus the current screen delta, so
the visible graph follows the pointer according to the established viewport
`panBy` convention. `zoomViewportByWheel` delegates to `zoomAt`, preserving the
world point under the cursor while clamping to the viewport zoom range.

Use `fitViewportToBounds` and `fitViewportToNode` for graph and item fitting.

## Lasso Selection

Lasso selection uses the same pure-state style as pan, zoom, hover, drag, and
click helpers. It tracks one active pointer, rectangle or polygon geometry in
screen space, and the matching world-space bounds/points used for node hit
testing.

```ts
import {
  applyLassoSelection,
  nodeIdsInLasso,
  startLasso,
  updateLasso
} from '@graphspotlight/interactions'

let lasso = startLasso({
  pointerId: 1,
  screenPoint: { x: 120, y: 80 },
  viewport
}).state

lasso = updateLasso(lasso, {
  pointerId: 1,
  screenPoint: { x: 220, y: 160 },
  viewport
}).state

const selectedNodeIds = nodeIdsInLasso(lasso, renderNodes)
selection = applyLassoSelection(selection, selectedNodeIds).state
```

Integrations can draw active feedback from `screenBounds` for rectangle mode or
`screenPoints` for polygon mode. The helpers intentionally avoid DOM listeners
and renderer overlay ownership, so lasso can compose with app-specific pointer
capture and canvas/SVG/HTML feedback layers.

Lasso applies only to nodes for now and preserves selected edge IDs. Edge
selection behavior is explicitly deferred until edge hit-testing and selection
semantics are expanded.

## Click And Focus Helpers

Click helpers convert renderer pick results into framework-agnostic payloads for
node, edge, and canvas clicks. They also keep click-vs-drag threshold logic out
of DOM-specific code.

```ts
import {
  clickEventFromPick,
  focusViewportOnNode,
  isClickWithinDragThreshold
} from '@graphspotlight/interactions'

if (isClickWithinDragThreshold(pointerDownPoint, pointerUpPoint)) {
  const event = clickEventFromPick(renderer.pick(pointerUpPoint), viewport)
}

const focused = focusViewportOnNode(viewport, {
  position: { x: 20, y: -10 },
  radius: 16
})
```

`clickEventFromPick` returns `node:clicked`, `edge:clicked`, or
`canvas:clicked` payloads with screen point, world point, and viewport context.
Miss or null picks return `null`. DOM listener wiring and React callbacks are
left to later layers.

## Context Menu Helpers

Context-menu helpers reuse renderer pick results so vanilla, React, and other
integrations can render menus without duplicating graph hit testing. The
interactions package only creates the intent payload; the app owns the menu DOM,
commands, focus management, and whether to suppress the browser's default
context menu.

```ts
import { contextMenuEventFromPick } from '@graphspotlight/interactions'

container.addEventListener('contextmenu', (event) => {
  event.preventDefault()

  const point = screenPointFromEvent(event)
  const menu = contextMenuEventFromPick(
    renderer.pick(point),
    engine.getViewport(),
    { trigger: 'pointer' }
  )

  if (menu?.type === 'node:context-menu') {
    showNodeMenu(menu.nodeId, menu.screenPoint)
  }
})
```

`contextMenuEventFromPick` returns `node:context-menu`,
`edge:context-menu`, or `canvas:context-menu` payloads with screen point, world
point, viewport context, and a trigger of `pointer`, `keyboard`, or
`programmatic`. Miss or null picks return `null`.

Keyboard integrations should provide the screen point where the menu should
open, such as the focused item center or the viewport center, then pass
`{ trigger: 'keyboard' }`. Keep `preventDefault()` in the integration layer so
apps can choose where native browser context menus remain available.

## Tooltip Helpers

Tooltip helpers reuse renderer pick results to create framework-agnostic
tooltip intent payloads. The package does not render tooltip DOM, manage async
content, or own hover/focus/click listener timing; integrations decide those
details.

```ts
import { tooltipEventFromPick } from '@graphspotlight/interactions'

container.addEventListener('pointermove', (event) => {
  const point = screenPointFromEvent(event)
  const tooltip = tooltipEventFromPick(
    renderer.pick(point),
    engine.getViewport(),
    { trigger: 'hover', showDelayMs: 120, hideDelayMs: 80 }
  )

  if (tooltip?.type === 'node:tooltip') {
    showTooltip(tooltip.nodeId, tooltip.screenPoint)
  }
})
```

`tooltipEventFromPick` returns `node:tooltip`, `edge:tooltip`, or
`canvas:tooltip` payloads with screen point, world point, viewport context,
trigger, and optional show/hide delay metadata. Miss or null picks return
`null`.

Supported triggers are `hover`, `focus`, `click`, and `programmatic`. Async
content remains application-owned: keep pending requests, loading states, and
DOM or framework rendering outside `@graphspotlight/interactions`.

## Built-in item list

`attachGraphItemList(surface, engine, bindings, texts?)` adds a visually hidden
list box with the nodes and edges in view, for keyboard and screen reader users.
The framework components attach it for you. In plain TypeScript, call it after
mounting and give the surface a name and `role="group"`:

```ts
import {
  attachGraphItemList,
  selectionToInteractionRenderState
} from '@graphspotlight/interactions'

const detachList = attachGraphItemList(container, engine, {
  onSelectionChange: (selection) =>
    engine.setInteractionState(
      selectionToInteractionRenderState(selection, engine.getInteractionState())
    )
})
```

See [keys, texts and limits](../../docs/concepts/accessibility-and-input.md#built-in-item-list).

## Optional keyboard and item focus

`createFocusState`, `moveFocus`, `reconcileFocus`, `clearFocus` and
`focusToInteractionRenderState` manage one node/edge target independently of
selection, hover, highlight and DOM focus. `moveFocus` wraps in the supplied
visible order; `reconcileFocus` clears removed/filtered targets. IDs compare by
`String(id)` within separate node/edge namespaces. Always reconcile after changing
visible data, even when the next key has not arrived yet.

```ts
import {
  createFocusState,
  moveFocus,
  focusToInteractionRenderState,
  matchKeyboardShortcut,
  DEFAULT_GRAPH_SHORTCUTS
} from '@graphspotlight/interactions'

let focus = createFocusState()
focus = moveFocus(focus, [{ type: 'node', nodeId: 'a' }])
engine.setInteractionState(
  focusToInteractionRenderState(focus, engine.getInteractionState())
)
const shortcut = matchKeyboardShortcut(
  { key: 'ArrowRight', editable: false },
  DEFAULT_GRAPH_SHORTCUTS
)
// Application executes shortcut?.command and decides whether to preventDefault.
```

Import these helpers from `@graphspotlight/interactions`. The matcher accepts normalized
input, never a required DOM event. It rejects editable, composing and already
handled events, and requires exact key/modifier matches. Apps inspect composed
paths/ancestors for form controls, contenteditable regions and custom editors;
pass the result as `editable`. Matching is disabled by `enabled: false` or an
empty binding list. Only `allowEditable: true` overrides editability suppression.
Defaults are optional; Tab is unbound and shortcuts never install global listeners.

The vanilla interaction and React callbacks examples share app-owned wiring in
`examples/shared/keyboard-demo.ts`: node/edge navigation, candidate-ID filtering,
selection toggling, fit focused/selected items, and independent focus clearing.
They remap node-navigation defaults to item-navigation commands. Edge fitting uses
positioned endpoints. Canvas remains a visual surface; applications own semantic
the surrounding UI and screen-reader validation.

## Reusable search and semantic companion

`searchGraph(snapshot, query, options)` searches source IDs, labels and edge
endpoints with optional domain text/predicate callbacks. Pass `{ fuzzy: true }`
to `searchGraph` or `createGraphExploration` for bounded typo matching on label
words after exact matches. `createGraphExploration`
coordinates search, hidden-match explanations and independent logical
focus/selection over a structural engine host. Wire source/view/interaction
notifications to its `refresh` callback, or call it explicitly after changes.

`attachGraphCompanion(container, controller)` optionally renders native node and
edge lists, labeled search, focus buttons, selection checkboxes and a polite
status region. Dispose the companion before destroying the controller. Importing
either API installs no listeners. See the
[guide](../../docs/concepts/reusable-exploration.md) and
runnable example (`examples/vanilla/exploration/`).

## Bounded region selection

Set `policy.regionSelection` (React: `interactive.regionSelection`) to opt into
the shared pointer controller's rectangle/polygon capture. Explicit replace,
add, subtract and toggle operations support visible node centers and optional
edges with both endpoint centers inside. This is endpoint selection rather than
edge/curve intersection. Source data and layout stay unchanged; cancellation
and budget exhaustion publish no partial selection. Existing node-only lasso
helpers remain available, with the additive `subtract` mode.

`queryRegionSelection` and `applyRegionSelection` provide the bounded pure query
and normalized-ID composition. `createGraphRegionOverlay` is optional
pointer-transparent DOM/SVG feedback on a positioned surface; forward
`onRegionChange` and dispose it with the controller. Controlled callbacks receive
optional `{kind:'region',proposalId,isCurrent}` metadata: check the live guard
immediately before deferred acceptance. See the [interaction guide](../../docs/guides/interactions.md)
and native example (`examples/vanilla/interaction/`).

## Annotation text editor

`attachGraphAnnotationEditor(container, registry)` adds a full-text note list and
one native textarea draft with explicit Save/Cancel/Reload/Delete controls. It
preserves drafts/focus across unrelated changes and blocks stale saves after
external edits, reanchors or deletions. Navigation is an explicit app callback;
graph gestures and selection remain independent. Dispose the editor through its
returned cleanup before removing the host. See [annotations](../../docs/concepts/annotations.md)
and the opt-in export example (`examples/vanilla/image-export/`).

When `attachGraphInput` accepts a pointer press, it focuses the surface without
scrolling. Give a noninteractive container `tabindex="0"` to make it
focusable and reachable by keyboard. The adapter never sets a tab index.
Descendant HTML controls keep native focus. On macOS a Control-click remains
a context action. Set `focusOnPointerDown: false` when the host manages focus.

Use the callable DOM input handle for application-owned graph refreshes:

```ts
import { attachGraphInput } from '@graphspotlight/interactions'

const input = attachGraphInput(surface, engine, renderer, { initialGraph })
input.updateGraph(nextGraph)
input.updateGraph(replacementGraph, 'replace')
input()
```

The preserve policy is shared with the React binding. Equivalent inputs skip
publication. Compatible pan and pinch continue, and held targets are cancelled
if they change. Rectangle, lasso and selected-group drags can defer a refresh
until capture releases. The most recent request wins. A controlled selection
proposal can be invalidated by that later source publication if the host has
yet to accept it. Escape releases the gesture and applies queued data. Detach
discards queued work. Explicit replacement cancels active graph gestures.
Direct store mutations remain immediate.

A direct engine or store load or clear starts a new source baseline and discards
any queued preserve refresh. A compatible preserve publication can keep a
pointer connection active with `createEdgeEditing`. The released proposal is
validated against the current source version. A change to the connection's
target, fixed endpoint, or edited edge, or an explicit reload, ends the
connection with the existing `stale` reason. Once confirmation has started, a
subsequent source refresh invalidates the existing plan.

### Drag cancellation, live data and region input

The same `GraphInputPolicy` works with `attachGraphInput(..., { policy })`
and React's `<Graph interactive={...}>`.

- `dragCancelBehavior: 'restore'` restores the drag-start positions before
  reporting cancellation, for single and selected-node drags. The default
  `'keep'` keeps the last published positions. A host replacement or loss of
  position ownership is authoritative; rollback does not overwrite that state.
  In preserve mode, resending an equal source snapshot is a no-op, not an
  instruction to restore local positions.
- `dragGraphUpdate: 'defer'` applies the newest preserve-mode snapshot after
  release instead of cancelling an active drag when its source records change.
  Data and non-dragged node positions come from the newest snapshot; dragged
  nodes retain the terminal gesture position (or restored position on cancel).
  A deleted drag member still cancels immediately. Use DOM
  `input.updateGraph(graph, 'preserve')` (the default) or React
  `graphUpdatePolicy="preserve"`; explicit replacement still takes precedence.
- `regionSelection: { startOnElement: true }` starts region selection from
  nodes and edges only after moving past `dragThresholdPx`; a Shift click is
  handled as a click. For `nodeMatch: 'contained'` or `'touching'`, optionally
  set `nodeBounds: 'visual'` to use declared custom Canvas visual bounds. Where
  the renderer provides no footprint, the measured body remains authoritative.
  This does not measure arbitrary HTML or text.
- `wheelAction` defaults to `'zoom'`. `'pan'` moves the graph and `'page'` lets the
  page scroll. Pinching and Ctrl or Command with the wheel zoom in every mode.
  `'auto'` moves the graph for a trackpad and zooms for a mouse wheel, by a guess.
  A list that can scroll inside an HTML card gets the wheel first.
- `pinchZoomSensitivity` defaults to 0.01, so that the graph follows the fingers on a
  trackpad. One event zooms by a factor of at most 1.28, because Ctrl with a mouse
  wheel sends the same event in large steps.
- `snapDrag` defaults to false. With `true` or options, dragged nodes line up with
  visible neighbors, keep equal gaps or land on a `grid`, and lines show why.
  Holding Ctrl or Command moves freely. `attachGraphInput` draws the lines; with
  `createGraphInputController`, pass the graph element as `surface`.
- `panInertia` defaults to false. With it, the graph glides on after a pan and stops
  at the next press. It respects the system setting for less motion.
- `sharedScroll` defaults to false. With it, the wheel and one finger scroll the
  page, two fingers move and zoom the graph, and a short hint explains this.
- `wheelLineHeightPx` defaults to 16. It affects line-mode wheel units only.
  `doubleClickZoomDurationMs` defaults to 0; a positive duration uses the
  engine's camera animation, which honors reduced-motion preference.
