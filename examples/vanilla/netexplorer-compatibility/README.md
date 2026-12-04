# NetExplorer SDK compatibility

The synthetic probe exercises B1, B2 and B2x through public SDK imports.
The reference archive is GraphSpotlight Vue 2.7 Pilot Alpha.2, build
`73d8379baf19302a159e0e4155f16ff8bbe33377`, SHA-256
`6ad069286de148e6aef59a51e2aeccb5d950ffe268c14884c58faf46c4220e6f`.
The separate `2200a9c144dc` pilot remains unverified.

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
four-corner absolute size API.

## Path labels

- `label.rotation: 'along-edge'` aligns one label at the midpoint.
  A vertical label has rotation −90° with this option and +90° under the
  native renderer-wide option. `label.rotation: 'none'` opts an individual
  label out of rotation.
- `label.pathLabelOverlap: 'allow'` lets this along-edge label cross prior
  label boxes. It still contributes its own collision box. In placement mode
  it still needs to clear unrelated paths and other obstacles.
- With a stroke color, `label.backgroundStrokeWidth` centers the requested
  width around the backing box. Picking includes the part of the border
  outside the backing. Zero hides the border.

The browser probe exercises Canvas, picking, PNG and SVG at DPR 1 and 2.
The WebGL text overlay consumes the same label layout.
