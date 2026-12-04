# NetExplorer SDK compatibility

The synthetic probe exercises B1, B2 and B2x through public SDK imports.
The reading direction follows the accepted NetExplorer pilot
(`2200a9c144dc`, H1–H29 handoff). The old package itself and the
guest/host Mac comparison remain unverified here.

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

Alpha.2's Renderer entry point exposes `GRAPHORA_NODE_SIZE_ATTRIBUTE`
(`graphora:nodeSize`) and `readAppNodeSize`. Use `resizeRectangles: true`
and `tools.resizeRectangle(id, 'north-east', { x: 40, y: -20 })` to apply
a world-coordinate delta. The probe checks all eight named handles,
a fixed opposite corner, a measured-only control, single-step Undo/Redo
and JSON persistence. Modern users can keep `rectangles: {}` and the
four-corner absolute size API. The [TypeScript fixture](src/consumer-types.ts)
checks both controller parameter tuples and exhaustive cancellation callbacks
with the installed SDK. In a source-change cancellation the modern controller
reports `source-change` and the legacy controller reports `graph-updated`.

## Path labels

- `label.rotation: 'along-edge'` aligns one label at the midpoint.
  Both this option and the native renderer-wide `labels.edgeOrientation:
'along-path'` read top to bottom (+90°) for a vertical edge in either
  source-to-target direction. `label.rotation: 'none'` keeps a label horizontal.
- `label.pathLabelOverlap: 'allow'` lets this along-edge label cross prior
  label boxes. It still contributes its own collision box. In placement mode
  it still needs to clear unrelated paths and other obstacles.
- With a stroke color, `label.backgroundStrokeWidth` centers the requested
  width around the backing box. Picking includes the part of the border
  outside the backing. Zero hides the border.

The browser probe exercises Canvas, picking, PNG and SVG at DPR 1 and 2.
The WebGL text overlay consumes the same label layout.

## Historical Alpha.2 comparison

The separate GraphSpotlight Vue 2.7 Pilot Alpha.2 archive, build
`73d8379baf19302a159e0e4155f16ff8bbe33377`, was verified against SHA-256
`6ad069286de148e6aef59a51e2aeccb5d950ffe268c14884c58faf46c4220e6f`
and run separately in Chromium. That package painted a vertical along-edge
label at −90°. The current probe verifies the NetExplorer reading direction.

The archived 45° case measured a 5 CSS pixel text-baseline distance from the
path midpoint. The same probe measured 4 CSS pixels with the compatibility
build. The backing-area pixel counts matched in that probe across three zooms
and DPR 1 and 2.
