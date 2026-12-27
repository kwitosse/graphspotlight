# Display detail

Display detail hides labels in dense or zoomed-out views without changing graph membership, positions or picking IDs. Arrows stay visible unless you set `hideArrows: true`.

Choose a detail mode:

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const engine = createGraphEngine({
  graph,
  renderer: new CanvasGraphRenderer(),
  displayDetail: { mode: 'auto' }
})
engine.setDisplayDetail({ mode: 'minimal' })
engine.setDisplayDetail({ mode: 'off' })
```

`off` adds no suppression. `auto` keeps labels until zoom or visible view counts
cross configured thresholds. `minimal` keeps only labels for selected, focused,
hovered or dragged owners. Neighborhood highlighting alone does not exempt labels.
`structure-only` hides all labels. Primary node shapes and edge paths retain their
styles, interaction feedback and picking identity in every mode.

Arrows remain visible by default. Explicit `hideArrows: true` suppresses them,
which removes the visible direction cue but leaves directed graph data intact.
Hidden styles and view filters are never overridden. Existing Canvas label
options apply after this policy, so important labels can still fail collision
placement. The default engine and direct-renderer behavior is unchanged.

Auto defaults: node/edge minimum zoom 0.5/0.8, node/edge count thresholds
1000/2000, zoom hysteresis 0.1 and count hysteresis 0.1. Counts use active view
membership, not source size or viewport culling. Reduction starts at zoom below
the threshold or count at/above the threshold. Previously reduced labels return
only at zoom >= threshold + hysteresis and count < threshold × (1 − hysteresis).
Changing configuration resets hysteresis. Invalid options throw before mutation.

Direct renderer consumers call `resolveDisplayDetail(options, context, previous)`
and attach the frozen result as `snapshot.displayDetail`. Omit it for off.
`freezeRenderSnapshot` also copies/freezes a supplied decision. The engine owns
configuration, previous decisions and redraw scheduling; React applications may
use the same public engine methods through their engine ref.

Try the controls in the [routing example](../../vanilla/obstacle-routing/index.html).
Current-viewport image export contains the detail actually displayed. Exports of
the whole graph or a selection show every detail with `auto`, because people zoom
into the file. The
performance fixture accepts `?labels=all&detail=auto`; the manual harness accepts
`--labels all --detail auto` (also off/minimal/structure-only). Compare identical
fixtures, seeds and revisions. This is a display workload measurement, not an FPS
or supported-size guarantee.

In auto mode, actual drag, pan, pinch, wheel bursts and intermediate layout/camera
animation temporarily reduce labels and custom visuals to important owners.
Set `reduceDuringMotion: false` to disable that extra reduction. Off, minimal and
structure-only keep their explicit policies. There is no `full` mode; use off to
avoid additional suppression. Temporary motion reduction does not contaminate
zoom/count hysteresis, so steady detail returns when the last owner releases.

Custom visuals use their `simplified` descriptor, or the built-in fallback when
none exists. Drawing, picking and Canvas export use the same chosen definition.
Selected/focused/hovered/dragged items keep full custom visuals in auto/minimal;
structure-only reduces all. Resolvers still run and should be inexpensive.
HTML cards follow the same policy while retaining body measurements. Important
cards retain DOM, subject to the configured mount cap. Measured rectangular body
geometry, Canvas fallback, source records and edge attachments stay unchanged.

For application-owned movement, acquire an independent handle and release it in
cleanup (the reason must be a nonempty string):

```ts
const release = engine.acquireMotion('application-camera-transition')
try {
  await moveCamera()
} finally {
  release()
}
```

Release is idempotent and harmless after destroy. Overlapping owners are
independent. A failed draw does not release application motion. Ordinary viewport
setters never infer movement. The shared native/React input controller accepts
the optional structural `acquireMotion` host method, begins only on actual
movement, and releases on gesture end/cancel/error/disposal. Wheel uses a separate
120ms inactivity timer; it cannot release a drag/pinch or animation owner.
Reduced-motion/stationary animations never acquire motion. Direct renderer
consumers may pass `moving: true` to `resolveDisplayDetail` with the preceding
decision; its `stationaryLabels` snapshot keeps steady hysteresis independent.

Try overlapping motion owners, automatic detail, pan/wheel and focused custom
visuals in the [node shapes example](../../vanilla/node-shapes/index.html).

## Change application labels and load icons on demand

Use `resolveDisplayDetail` with its previous decision to choose the host's
label text. The
<a href="../../storybook/?path=/story/zoom-label-detail--inspect-labels-and-icons" target="_self">zoom labels and icons recipe</a>
uses the node-label decision to switch from short names to full names with
hysteresis. It publishes the text as additional labels with stable owner IDs
at each tier change. Selection and keyboard focus use the same node IDs.

The host acquires the icons once on entry to the detail tier. It retains each
handle through zoom changes, including failures, and releases the cache when
the view unmounts. The native service buttons provide the accessible names.
The adjacent text describes the pending or failed image, and the Canvas image
visual draws a placeholder in those states. The vector SVG preview shows the
current label text and reports how many custom icons it omitted.
