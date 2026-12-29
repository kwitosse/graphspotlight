---
title: Animated Edges to Show Direction
description: Animate dots along active edges to show direction and activity without changing data, layout or selection.
---

# Directed activity flow

Activity flow animates dots along the directed edges you mark as active, to show direction and activity. It changes presentation only, not source data, layout, highlights or selection.

The
[export example](../../vanilla/image-export/index.html)
provides an opt-in workflow with an accessible source-to-target activity list.

```ts
renderer.setEdgeFlow({
  enabled: true,
  activeEdgeIds: ['request-a'],
  sourceContext: () => ({
    source: engine.snapshot(),
    view: engine.viewSnapshot()
  }),
  speed: 48,
  spacing: 48,
  dotRadius: 2.5,
  dotColor: '#ffffff'
})
renderer.setEdgeFlowPaused(true)
const report = renderer.getEdgeFlowReport()
```

`Graph` and the other framework components load the code for the flow with the
first `setEdgeFlow` call. The dots appear a moment later, and until then
`getEdgeFlowReport()` returns null. Invalid options are then reported as an
uncaught error. A `new CanvasGraphRenderer()` of your own has the code from the
start and throws at once.

The default is off. Owner IDs follow Core's `String(id)` normalization, including
valid empty strings; duplicate numeric/string aliases reject. The source context
is synchronous and pure. Source existence, original view provenance and directed
ownership are verified; missing/filtered owners retain configuration and may
reappear. Aggregate/group and custom edge visuals are excluded. A visible native
end triangle is required, including the legacy directed arrow. Symmetric or
explicitly hidden endpoints do not acquire an inferred direction arrow; their
flow is suppressed with diagnostics. Keep the app activity list usable when
motion is disabled.

Dots travel the actual native routed/curved/loop path. Raised crossing arcs use their
real semicircle lengths; phase continues across all parts. Own endpoint markers
are avoided. A long edge spends its `maxDotsPerEdge` only on the part in view, so
it flows wherever you look. Later upper-edge halos occlude lower-edge dots. Dot picking is
the ordinary owner path/arc behavior. Dots add no layout/collision obstacles.
The independent hex overlay fill uses owner opacity without changing legacy
SVG base/marker composition; choose contrast suitable for your palette.

The existing engine RenderScheduler owns the single pending presentation frame.
Flow creates no RAF/timer. Pure phase frames keep the same prepared snapshot,
bundled snapshot, scene, crossing plan, text metrics and flow distance tables.
Ordinary source/style/geometry/view/camera changes still invalidate their usual
caches. Flow does not acquire camera/layout `acquireMotion` ownership or
continuously suppress labels. Direct Canvas consumers may pass an optional
`{ timeMs }` to render from their existing application loop; omitted frame
context keeps phase fixed and starts no fallback loop.

Frame demand stops while disabled, explicitly paused, hidden, Reduced Motion,
unmounted, failed, speed zero or without an eligible visible path. Browser
Reduced Motion always wins over auto motion; `motion: 'static'` requests less
motion explicitly. Resume rebases time instead of catching up. Visibility/media
listeners belong only to an enabled mounted session. Reconfiguration validates
before replacing state and resets phase; pause retains it. Injected schedulers
must be asynchronous and return finite clock values. Nonboolean/promise demand
is an error, not implicit consent to continue.

Defaults/hard ceilings: active IDs 200/1000; source/view edge records combined
20000/100000; render edges 20000/100000; route points per edge 512/2048; segments
per edge 256/512 and total 20000/50000; dots per edge 8/32 and total 1000/4000.
Curve flattening shares the crossing arcs' 0.5px approximation. Failed subdivision attempts
consume their allotted segment work. Unexamined owners receive budget diagnostics
rather than a false missing result. Source graph preparation/painting still
scales with graph and route size; there is no guaranteed frame rate.

Speed ranges 0..240 CSS px/s, radius 1..6px and spacing 12..512px, independent of
zoom/DPR. Colors are bounded opaque three/six-digit hex values. Phase is finite
and deterministic; frame deltas clamp to 100ms. Reports identify revision,
source/view/viewport, phase, accepted dots/owners, pause reason, omissions and crossing-arc status. A complete flow report covers its eligible display policy and does
not claim complete crossing analysis or traffic throughput.

PNG/SVG freeze phase/configuration once at entry. Scoped exports resolve their
own selected paths without changing live phase, clock, report or bundle state.
SVG contains ordinary circles, no SMIL/scripts. Existing source/view selection
and finite export allocation limits apply. Graph JSON and SavedView do not
persist activity. `createEdgeBundlingRenderer` forwards frame context and
capability through its actual cached bundled geometry. Custom forwarding
renderers must do the same if they expose this optional capability.

Runtime failure stops that capability; Canvas valid reconfiguration creates a
fresh identity. Source publication is never rolled back by a paint error.
Secondary cancellation/error-hook failures preserve the original failure and
cannot discard another pending source repaint. See the separate controls for
[layout and camera animation](./layout-animation.md) and
[native color transitions](./styling.md#optional-native-color-transitions).
