# NetExplorer compatibility probe

This synthetic reproduction pins the SDK to
`a5b5b57363c2e0a72f4001f325aff68ad04a8f6e`. It exercises public Core,
Editing, Engine and Canvas entry points. The earlier pilot
`2200a9c144dc` is the compatibility target described by the host handoff.
Its build is separate from this SDK baseline.

```sh
pnpm build
pnpm exec playwright install chromium
node scripts/check-netexplorer-compatibility.mjs /tmp/netexplorer-compatibility.json
```

To run against installed SDK tarballs, copy `index.html` and `src/` to that
consumer and pass its directory as the next script argument. The same probe
then builds without workspace package aliases.

## B1 application adapter

`createCompatibleDiagramTools` forwards the pilot's opt-in
`resizeRectangles` to the native `rectangles` option. Passing both options
is a configuration error. The existing `tools.resizeRectangle()` is used
directly. `GRAPHORA_NODE_SIZE_ATTRIBUTE` names the existing
`graphora:nodeSize` field and `readAppNodeSize` delegates to
`getSourceNodeSize`. All three aliases are local to the example.

The real Canvas/Engine check covers four corners for the app-owned rectangle,
no resize for a measured-only node, and a no-option control. It clamps width,
preserves the opposite corner, keeps unrelated attributes, and verifies one
Undo step with exact Undo/Redo JSON and the saved center and size.
The saved pilot handoff reported eight handles. This check exercises the four
native corners on one rectangle, so eight-handle parity remains unverified.
[Rectangle resize requirements](https://github.com/kwitosse/graphspotlight/issues/129).

## Label compatibility that needs Renderer work

The probe contrasts the pilot spellings with supported behavior on the pinned
SDK. The ordinary and legacy-marked edge labels both remain horizontal.
The renderer-wide `labels.edgeOrientation: 'along-path'` rotates both,
including the unmarked neighbor. The pilot's `pathLabelOverlap: 'allow'`
leaves automatic culling in place. A `backgroundStrokeWidth: 6` request still
yields a 1 CSS-pixel SVG border and the same PNG bytes as a 1-pixel request.
The browser checks these differences at DPR 1 and 2. The example keeps these
unsupported options visible as compatibility gaps.
[Edge label requirements](https://github.com/kwitosse/graphspotlight/issues/127).

### Proposed opt-in contract for the Renderer owner

- Resolve `label.rotation: 'along-edge'` per ordinary edge label. Labels
  without a per-label override follow the existing renderer-wide policy.
  Share the resolved midpoint, upright tangent and label box across Canvas,
  placement, picking, PNG and SVG. Keep the vertical direction deterministic.
- Resolve `pathLabelOverlap: 'allow'` explicitly for eligible path labels.
  Preserve midpoint placement for opted-in labels that would otherwise cull
  each other. Preserve existing fit, visibility and viewport rules and the
  collision behavior of unrelated labels. Avoid mapping this option to
  `mode: 'all'`, which changes collision behavior for the whole renderer.
- Carry a bounded finite `backgroundStrokeWidth` in CSS pixels through style
  resolution and drawing. Retain one CSS pixel when a stroke color is present
  and width is absent. Define zero as disabling the border. Check the same
  inside-border geometry in Canvas, PNG and SVG, including DPR scaling.
- For acceptance, a marked 45-degree edge rotates while an unmarked neighbor
  stays horizontal with the default renderer policy. The overlap fixture
  keeps both opted-in labels at their path midpoints while the default control
  culls one. A requested 6 CSS-pixel stroke appears in both export formats.
  Also verify curved, parallel, waypoint and loop paths, short and degenerate
  paths, and rotated hit boxes. WebGL needs parity or an explicit tested Canvas
  fallback before the same behavior is promised there.

This branch supplies the B1 adapter and a reproducible baseline for B2/B2x.
The seven-package ZIP requires acceptance on one SDK build with the planned
Renderer behavior. The real host and the previous unpublished archive are
outside this reproduction.
