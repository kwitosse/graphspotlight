# Layout and camera animation

Animate a calculated layout result with `engine.animateLayoutResult`:

```ts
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
Old route and label-placement artifacts are temporarily suppressed while node
positions move, so drawing, picking and Canvas export share current endpoints.
Measured dimensions and node styles do not interpolate. Group backgrounds follow
the current rendered bounds. Frame rendering is synchronous with the animation
clock; input does not pick an older paint than the current preview.

For camera focus, use `engine.animateViewport({ center, zoom }, options)`. Camera
center and zoom animate; size and zoom limits remain authoritative. The browser's
Reduced Motion setting is honored by default. Set `reducedMotion: true` to apply
immediately, or provide an explicit application preference. Easing defaults to
`ease-in-out`; `linear` and injectable `scheduler` are available for integrations
and deterministic tests.

Use `engine.getFitViewport()` to calculate a camera target for the current
scene. It leaves the live camera, motion and render scheduling untouched.
Mounted Canvas remeasures node and edge footprints and labels at candidate
zooms, including fixed screen offsets. When inward CSS offsets make both zoom
limits too large, the search narrows toward the minimum extent of the scene
before looking for the largest fitting zoom. Measurement work is bounded.
For custom visuals whose bounds vary arbitrarily with zoom, disjoint fitting
ranges remain best effort. The fit reserves space for labels that
automatic zoom or collision rules might hide. Arbitrary overlay layers stay
outside this calculation. Without a renderer that supplies measured bounds,
the engine uses its existing rendered-extent estimate. Use `extent: 'positions'`
to frame node centers.

```ts
const target = engine.getFitViewport({ padding: 24, belowMinZoom: 'clamp' })
await engine.animateViewport(target, { durationMs: 250 }).finished
```

Animation keeps the current camera limits. For an immediate fit that extends
`minZoom`, pass the full target to `engine.setViewport(target)`. Pan constraints
and labels wider than the available area can still limit the visible fit.

Call `animation.cancel()` to restore canonical layout coordinates and freeze
the camera at its current frame. A newer animation/layout, source/filter/group
change, geometry change, resize, unmount or destroy cancels pending movement.
An old target never overwrites new source data. Drag is a deliberate exception:
the engine commits current interpolated positions once before drag starts, so
the grabbed node stays under the pointer instead of snapping to its old source
position. The interrupted final target is discarded.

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
