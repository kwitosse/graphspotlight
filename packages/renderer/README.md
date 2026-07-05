# Renderer Package

Package name: `@graphora/renderer`

Planned responsibility: renderer interfaces, viewport and camera coordination, drawing, labels, style resolution, hit testing, and picking.

## Viewport Model

The current implementation exposes pure viewport state and coordinate utilities.
These utilities do not depend on DOM, Canvas, or browser globals.

Coordinate convention:

- World coordinates are graph coordinates.
- Screen coordinates are pixel coordinates relative to the top-left of the render surface.
- Positive `x` moves right.
- Positive `y` moves down.
- `zoom` is pixels per world unit.
- `center` is the world coordinate shown at the center of the viewport.

Public viewport helpers:

- `createViewport`
- `setViewport`
- `worldToScreen`
- `screenToWorld`
- `panBy`
- `zoomAt`
- `fitBounds`
- `clampZoom`
- `clampViewportZoom`

`setViewport`, `zoomAt`, and `fitBounds` clamp zoom to the viewport's
`minZoom` and `maxZoom`.

`panBy` accepts a screen-space drag delta. A drag delta of
`{ x: 10, y: 0 }` at zoom `1` moves the viewport center to the left by `10`
world units, so visible world content follows the drag direction.

`fitBounds(null)` returns the current viewport normalized through the same
validation and clamping path. Zero-size bounds center on the point and use the
clamped maximum zoom.
