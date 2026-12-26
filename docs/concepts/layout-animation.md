---
title: Animate Graph Layout Changes
description: Move nodes and camera smoothly to a new layout, change source positions only once and respect reduced motion.
---

# Layout and camera animation

Set `animate: true` on a layout run, and nodes, edges and camera move smoothly from
the current picture to the new layout. It works with every layout.

```ts
import { createTreeLayout } from '@graphspotlight/layouts'

engine.setLayout(createTreeLayout({ direction: 'LR' }))
await engine.runLayout({ animate: true, fitToView: { padding: 40 } })
```

In React, Vue, Svelte and Angular, put it into `layoutOptions`. The graph then moves
whenever its layout changes, and when a branch or a group opens:

```tsx
import { Graph } from '@graphspotlight/react'

const layoutOptions = { animate: true, fitToView: { padding: 40 } }

<Graph graph={graph} layout={layout} layoutOptions={layoutOptions} />
```

Try it in the <a href="../../storybook/?path=/story/choose-layout--compare-layouts" target="_self">layout chooser example</a>.

## What moves

- **Nodes** move from where they are drawn to their new places. New nodes grow out
  of the group or the neighbor they belong to.
- **Edges** stay attached, and bent edges change their bends gradually.
- **The camera** moves in step. A node that is in view before and after stays in
  view on the way.
- A picture that turns, for example a tree from top-down to right-to-left, really
  turns. A mirrored one, for example from top-down to left-to-right, changes in a
  wave from one end to the other. On straight ways, both would shrink to a point or
  a line halfway.

The movement takes half a second, or 0.7 seconds for a wave. Pass
`animate: { durationMs: 300 }` to change that.

## What happens in between

The layout is applied at once. Only the drawing lags behind, so `runLayout()` resolves
right away, and positions, saved views and `onViewportChange` already have the final
values. To wait for the movement, use the handle in the result:

```ts
const run = await engine.runLayout({ animate: true })
await run?.animation?.finished
```

- Another animated layout starts from the current picture, without a jump.
- When a person pans or zooms, the camera is theirs and the nodes finish their way.
- `fitToView()` frames the finished layout, and the camera goes there with the nodes.
- A dragged node stays under the pointer. The others go to their new places at once.
- New data, filters or `animation.cancel()` end the movement with the finished layout.

## When nothing moves

`animation` is missing in the result, and the new layout appears at once:

- for the first layout, because there is no picture to start from
- when the browser asks for reduced motion. `animate: { reducedMotion: false }`
  overrides that, for example for a setting in your app
- for more than 20,000 nodes and edges in view

A device that needs more than 50 milliseconds for one picture several times in a row
ends the movement early.

## Move first, apply at the end

`engine.animateLayoutResult` is the older way. It keeps the old positions in the graph
until the movement ends, and an interruption returns to them. Use it when the app must
be able to take a layout back.

```ts
import { createCircularLayout } from '@graphspotlight/layouts'

const result = createCircularLayout({ radius: 160 }).run(engine.viewSnapshot())
const animation = engine.animateLayoutResult(result, {
  durationMs: 300,
  fitToView: { padding: 40 }
})
const outcome = await animation.finished // { status: 'completed' | 'cancelled' }
```

Intermediate coordinates exist only in engine render/pick snapshots. Source
positions and versions remain unchanged until the final target is applied once.
Source nodes and synthetic group positions retain their separate ownership.
Old route and label-placement artifacts are temporarily suppressed while this
method moves nodes, so drawing, picking and Canvas export share current endpoints.
Measured dimensions and node styles do not interpolate. Group backgrounds follow
the current rendered bounds. Frame rendering is synchronous with the animation
clock; input does not pick an older paint than the current preview.

For camera focus, use `engine.animateViewport({ center, zoom }, options)`. Camera
center and zoom animate; size and zoom limits remain authoritative. The browser's
Reduced Motion setting is honored by default. Set `reducedMotion: true` to apply
immediately, or provide an explicit application preference. Easing defaults to
`ease-in-out`; `ease-out`, `linear` and injectable `scheduler` are available for integrations
and deterministic tests.

Use `engine.getFitViewport()` to calculate a camera target for the current
scene. It leaves the live camera, motion and render scheduling untouched.
Mounted Canvas measures node and edge footprints and labels, including fixed
screen offsets and the engine's `panExtent`. For native node bodies, CSS labels
and eligible straight edges, the fit solves the CSS bounds over the zoom
interval, including narrow fitting windows between two infeasible limits.
For native geometry the fit checks zoom intervals from highest to lowest.
World-size limits, minimum label gaps and halos, stroke limits and changes
in pan constraints define the interval boundaries. Within each interval the
affine solver checks the full range of feasible camera translations, so a gap
between fitting intervals does not hide a higher fit. Before measuring
segments, the fit drops zooms where the uncut visible node bodies alone are
wider or taller than the padded viewport. Camera translation and pan limits
cannot reduce that span.
When native size limits create many segments, the exact search uses up to 64
full-scene measurements. After that, it refines a measured fitting zoom
with up to 26 further measurements. This fallback can miss a higher disjoint
fit. If it finds no fitting zoom, the camera uses the existing best-effort
minimum-zoom frame, which may clip content.
Custom geometry and zoom-dependent effects such as crossings and curved or
decorated routes use a bounded measured search. If the search yields no fit,
the camera uses the existing minimum zoom and respects the pan extent. The
fit reserves space for labels that automatic zoom or collision rules might
hide. Overlay layers stay outside this calculation. Without a renderer that
supplies measured bounds, the engine uses its rendered-extent estimate.
Use `extent: 'positions'` to frame node centers.

```ts
const target = engine.getFitViewport({ padding: 24 })
await engine.animateViewport(target, { durationMs: 250 }).finished
```

Passing the returned target to the same engine carries its zoom range,
including any lower minimum needed by the fit. Pass
`useTargetZoomLimits: true` to adopt the range of a deliberately copied
target. Ordinary center and zoom animations preserve the live limits.
For an immediate fit, pass the full target to `engine.setViewport(target)`.

Call `animation.cancel()` to restore canonical layout coordinates and freeze
the camera at its current frame. A newer animation/layout, source/filter/group
change, geometry change, resize, unmount or destroy cancels pending movement.
Paint-only style rule updates such as node fill or label color preserve an
in-flight layout animation. Geometry changes from style rules, such as node
radius or label font size, cancel it.
World-sized renderer labels and strokes resolve from the viewport without
setting new style rules on a zoom step. Manual camera input, including wheel
zoom and a direct fit, interrupts a running layout animation by default.
An old target never overwrites new source data. Drag is a deliberate exception:
the engine commits current interpolated positions once before drag starts, so
the grabbed node stays under the pointer instead of snapping to its old source
position. The interrupted final target is discarded.

## Let manual zoom or fit take over the camera

Opt in per layout animation when a viewer should be able to reframe the graph
while nodes finish moving:

```ts
const animation = engine.animateLayoutResult(result, {
  fitToView: { padding: 40 },
  cameraUpdates: 'continue-layout'
})
```

A wheel zoom, immediate fit or rectangle zoom takes ownership of the camera,
even when the zoom is already at a limit. The animation keeps interpolating
positions through to a single publication. It leaves the new camera where the
user put it, including when the animation originally included a fit. Hosts
with their own zoom controls can call `engine.setZoomViewport({ zoom, center })`
to identify a zoom request explicitly. A change in zoom through `setViewport`
works too. A neutral `setViewport` call retains the existing interruption
behavior.

Pan, resize, a change to zoom limits or new camera animation can still cancel
the layout. The opt-in also cancels on changed node measurements, geometry
rules or a competing source, view or position update. In those cases
`animation.finished` resolves with `{ status: 'cancelled' }` and the old layout
target is discarded. Paint-only updates and unchanged measurements can continue.

See the <a href="../../storybook/?path=/story/layout-presentation--layout-transaction" target="_self">layout transaction example</a>
for a step-by-step comparison.

For an expand transition, first configure the expanded group view, calculate its
layout and supply `fromPositions` for visible members using the former group
center. All IDs/keys must belong to the current visible snapshot. Topology itself
changes immediately; this API animates positions, not disappearing records.
Validate asynchronous layout work against the current source/view before calling
this method; normal `runLayout()` retains its own stale-result safeguards.

The composable-filter example includes local arrangement, animated layout and
camera-focus buttons. This runtime provides no node-style morphing, fade-out
ghost nodes or general animation timeline/editor.

## Observe frame work

Use the engine's `render:before` and `render:after` lifecycle events to count
actual paints. Invalidation and frame requests can coalesce before a paint.
Keep effects on the mounted renderer's frame contract so static presentation can
settle and unmount can release its work. Edge flow and color transitions share
that contract with the engine. [Directed activity flow](./edge-flow.md)

When comparing scheduling or draw cost, record the active render detail mode,
DPR, viewport, data and interaction. Compare `off` and `auto` as separate
profiles. Capture the complete first steady frame after movement as well as the
interaction frames. Check that picking, selection and export agree with the
current rendered state. [Display detail](./display-detail.md)
