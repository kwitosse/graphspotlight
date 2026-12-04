# NetExplorer SDK compatibility

The synthetic probe covers the documented B1, B2 and B2x pilot options with
public Core, Editing, Engine and Canvas entry points. Its starting SDK
baseline is `a5b5b57363c2e0a72f4001f325aff68ad04a8f6e`. The old pilot
`2200a9c144dc` was identified in the host handoff. Its package declarations
were unavailable for direct comparison during this work.

```sh
pnpm build
pnpm exec playwright install chromium
node scripts/check-netexplorer-compatibility.mjs /tmp/netexplorer-compatibility.json
```

For an installed SDK check, copy `index.html` and `src/` into the consumer and
pass that directory as the next script argument. To use Vue, install
`vue@2.7.16`, copy `vue27-entry.ts`, and point the consumer's HTML at it with
a `<div id="vue-probe"></div>` mount. Vue owns the DOM surface and the probe
creates and destroys the engines inside the component's mounted hook. The
browser report includes the Vue version and the remaining Canvas count.

## Resize

The published Core entry point exposes `GRAPHORA_NODE_SIZE_ATTRIBUTE`
(`graphora:nodeSize`) and `readAppNodeSize` alongside `getSourceNodeSize`.
Editing accepts the legacy `resizeRectangles` spelling alongside
`rectangles`. Supply one option. Both use the same `tools.resizeRectangle()`
implementation, world sizes and limits. A no-option control and a measured-only
node stay ineligible. The fixture checks four corners, a fixed opposite
corner, one Undo step, exact Undo/Redo JSON and the saved center and size.
The host handoff recorded eight handles. This verification covers the four
native corners of one rectangle. Eight-handle parity remains open.
[Rectangle resize requirements](https://github.com/kwitosse/graphspotlight/issues/129).

## Path labels

- `label.rotation: 'along-edge'` opts an ordinary edge label into path
  midpoint orientation. The browser checks 45° for a marked edge and 0°
  for its neighbor. The independent renderer-wide control rotates both.
- `labels.pathLabelOverlap: 'allow'` keeps two overlapping eligible path
  labels at their shared midpoint without changing ordinary culling.
- `label.backgroundStrokeWidth` requests a finite nonnegative inside
  stroke in CSS pixels. SVG emits the requested six pixels when they fit,
  PNG pixels differ from the one-pixel control, and zero omits the stroke.
  Both Canvas backing scales, DPR 1 and 2, are exercised.

The existing upright rule reports +90° for a vertical path in both directions.
Historical references describe both +90° and −90°. The old exact sign remains
unverified. The tests apply the current rule to the compatibility spelling.
The browser checks Canvas, label picking, PNG and SVG. The WebGL text pass
consumes the same resolved layout, and GPU device parity needs a separate
browser check. [Edge label requirements](https://github.com/kwitosse/graphspotlight/issues/127).
