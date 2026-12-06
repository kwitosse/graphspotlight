# Locate workshop equipment on two floors

Open the ground floor and select **Inlet sensor**. Switch to the upper floor.
The same spot now picks **Studio fan**. A selection on another floor remains
named in the equipment list. **Show network topology** displays every original
device and connection, including the unplaced devices. **Return to upper floor**
restores that floor. All actions are also available through native controls.

## Coordinate reference

Both original drawings describe the same fictional 20 × 10 metre footprint.
They share a 240 × 144 SVG viewBox. The southwest control point is at SVG
(20, 122) and the northeast control at (220, 22). East increases to the right;
north increases upward. Ten SVG units represent one metre on both axes.

The Canvas world layer draws the SVG from world (−120, −72), at its intrinsic
width and height. For local coordinates `(east, north)` in metres, a device's
world position is `(−100 + 10 × east, 50 − 10 × north)`.
For example, (4, 7) maps to world (−60, −20), or SVG (60, 52). The two red
squares mark the controls in both drawings. The camera transforms the plan and
nodes together at fit size and at 125% magnification. Device pixel ratio changes
the density of the bitmap. The calibration applies only to these drawings.

## Data, input and export

`plan.ts` holds the source IDs, topology positions and optional floor measurements.
The host prepares a display graph per view. A floor contains only devices with a
valid measurement on that floor and original links whose endpoints are both
visible. Topology restores the source positions and cross-floor links. Missing
locations, unknown floors, non-finite coordinates and points outside the closed
footprint are reported by the placement function. The example includes a missing
measurement and a meter outside the footprint.

The host owns selection by original device ID. The selected device can remain
in the list while absent from the drawing. Canvas clicks and taps select devices;
walls, labels printed in the SVG, calibration marks and links offer visual context.
Keyboard users choose the same devices with the list buttons. A floor with an
unavailable SVG reports the error and disables its PNG action. The list and
topology remain usable.

**Download view as PNG** captures the current Canvas viewport, including the
active floor drawing, visible links and devices. The surrounding HTML controls,
list and caption are outside that image. This recipe provides a viewport PNG;
it implements no vector export, floor editing, GIS or surveying workflow.

## Run and copy

From a checkout with workspace dependencies installed:

```sh
pnpm build
pnpm exec vite examples/vanilla/local-floor-plan --config examples/vanilla/vite.config.ts
```

For a standalone Vite app, copy `index.html`, `main.ts`, `plan.ts`, `style.css`,
`ground.svg` and `upper.svg` into its root. Copy the repository's complete
[MIT license](../../../LICENSE) to `public/GRAPHORA-LICENSE.txt` in the app.
Vite copies this file unchanged to `dist/GRAPHORA-LICENSE.txt` during the
production build. Both original floor plans share that license.

Install matching core, engine, layouts and renderer tarballs from one revision
using the [isolated consumer guide](../../../docs/getting-started/isolated-consumers.md).
Serve the project with Vite. The drawings and all runtime assets are local.

From the checkout, run the coordinate tests and the independent installed
consumer check:

```sh
pnpm exec vitest run tests/local-floor-plan.test.ts
node scripts/check-local-floor-plan-consumer.mjs
```

The consumer builds the actual example outside the workspace with installed
tarballs and separate SVG files. It checks that the production preview serves
the exact repository license bytes. Chromium checks both calibration marks,
room and device pixels, pointer/touch picks, keyboard selection, topology
return and the downloaded PNG at desktop DPR 1 and mobile DPR 2.
