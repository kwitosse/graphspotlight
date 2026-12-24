---
search: false
---

# Repair routes and labels

Recompute edge routes and label positions without moving nodes. Use this after
node sizes, fonts or styles change.

Create one reusable engine-bound repair layout, install current measurements,
then run it explicitly through the normal scoped layout API.

In this example, `engine` is your existing engine. `measureReferenceLabel` is
an application-supplied label bounds callback, not an Engine method. It receives
the resolved render label and must return its complete finite, nonnegative text
and backing box at reference zoom 1, using the same font, wrapping and backing
rules as your renderer. Make the required fonts ready before measuring.
`fontRevision` is an application-owned string or number: advance it when font
readiness or the measurement provider changes. The Engine does not load fonts
or infer these measurements from the current camera.

```ts
const repair = engine.createLocalArtifactRepair({
  routing: { maxSegmentChecks: 2000000 },
  labels: { maxPlacementChecks: 10000, maxPlacementMs: 12 }
})

// measureReferenceLabel must measure the resolved text/style at reference zoom 1.
// Return the complete text/backing box. Advance metricsRevision for font changes.
engine.setLayoutGeometry(
  engine.createLayoutGeometry({
    metricsRevision: fontRevision,
    measureLabels: measureReferenceLabel
  })
)
await engine.startLayout(repair, {
  output: { edgeRoutes: 'required', labelPlacements: 'required' }
}).finished
console.log(repair.getDiagnostics())
```

Reuse the repair object across explicit edits to retain validated route hints and
preferred label centers. Reinstall measurements after source/view/body/font/style
changes. The engine's geometry generation and scoped run guards reject stale
publication. Repair returns no positions and does not fit or change the camera.

The existing obstacle router rechecks all bodies before accepting cached routes,
including new bodies unrelated to an edge's endpoints. The existing label placer
rechecks preferred centers against current bodies, paths and earlier labels, then
tries its regular alternatives. Base styles are used without transient hover or
selection emphasis. Pipeline candidate positions are projected onto that base
snapshot before placement; the candidate graph must keep the bound engine's
identities and source/view versions.

Diagnostics expose route work-limit/no-path, fallback edge keys, label budget or
conflict status and validated reused label IDs. Omitted route artifacts use the
normal renderer fallback and do not promise obstacle safety. Omitted label
artifacts use normal renderer fallback candidates; they do not suppress labels.

Label placement is evaluated at declared reference zoom 1. Text remains screen
sized in the renderer: these reference measurements do not guarantee the same
visibility or lack of collisions at other camera zooms or export scopes. Drawing,
picking and PNG/SVG consume the same accepted route arrays and world centers;
current screen placement policy may hide a label, but cannot move an accepted
center. This feature does not promise global no-overlap or zero crossings.

## Label-only repair and priority

Label-only repair checks the retained accepted routes. Pipeline-provided route
updates override live accepted routes, including explicit clearing. Retained route
endpoints must match candidate positions; otherwise the job fails before
publication. Priority uses current interaction metadata (selection/focus/drag)
while body/text styles remain base styles. A higher-priority label can therefore
win over an old lower-priority center. Routing-only skips label measurement work.

The same repair instance can serve as the `routing` and `labels` stages of the
existing LayoutPipeline. Candidate positions are projected before placement and
the Engine applies only the final accepted result.

Validation evidence and original attempts
are kept separately from this API guide.
