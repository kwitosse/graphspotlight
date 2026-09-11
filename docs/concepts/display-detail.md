# Display detail

Choose detail without changing graph membership, positions or picking IDs:

```ts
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
Current-viewport image export contains the detail actually displayed. The
performance fixture accepts `?labels=all&detail=auto`; the manual harness accepts
`--labels all --detail auto` (also off/minimal/structure-only). Compare identical
fixtures, seeds and revisions. This is a display workload measurement, not an FPS
or supported-size guarantee.

Viewport motion and custom visual fallbacks are subsequent implementation slices.
This policy does not infer movement from ordinary viewport setters.
