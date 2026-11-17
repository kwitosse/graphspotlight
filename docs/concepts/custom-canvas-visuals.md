# Custom Canvas node and edge visuals

`CanvasGraphRenderer.setVisuals({ node, edge })` accepts pure resolvers for
application-owned drawings and hit regions. Return `null` to keep a built-in
visual. The [node shapes example](/vanilla/node-shapes/) has a Custom visuals
toggle demonstrating a ring with a pickable body and empty center, a small
status/metric card, and a clickable edge badge away from its path.

```ts
renderer.setVisuals({
  node(node) {
    if (node.id !== 'service') return null
    return {
      bounds: () => ({ minX: -16, minY: -16, maxX: 16, maxY: 16 }),
      draw(context) {
        context.beginPath()
        context.arc(0, 0, 16, 0, Math.PI * 2)
        context.arc(0, 0, 8, 0, Math.PI * 2)
        context.fill('evenodd')
      },
      hitTest(point) {
        const distance = Math.hypot(point.x, point.y)
        return distance >= 8 && distance <= 16
      }
    }
  }
})
```

Configure the service's base body at least as large as the declared rectangle.
Node callback coordinates are world units relative to its center; the renderer
applies zoom, DPR, style opacity and initial fill/stroke. `hitTest` gets the same
local world coordinates. All drawing is clipped to declared bounds. Bounds must
be finite with positive width/height and must fit the configured measured body
envelope. This initial slice deliberately does not expand layout measurements,
route anchors or label obstacles: those still use the base shape and size.
Use that shape for the intended outer boundary. Decorative drawings smaller than
the base body can leave a gap before edge attachments. Arbitrary custom outer
attachment geometry and automatic measurement are later work.

The engine now supports [measured rectangle bodies](measured-html-nodes.md).
On those explicitly rectangular nodes, custom Canvas visuals decorate the solid
base body; rectangle picking/culling and edge attachments remain authoritative.
Unmeasured custom visuals keep the replacement and custom hit-test behavior above.

Edge callbacks receive the actual `EdgePathGeometry` after routing and parallel/
loop handling. Edge bounds, drawings and hit tests use CSS screen pixels.
`distanceToEdgePath(point, geometry)` measures the same resolved path used by
built-in picking. A custom edge replaces the complete drawing including arrows;
draw any desired markers explicitly. Declared bounds replace the edge spatial
index/culling envelope, so include every badge/marker you draw. Pixels and hits
outside the declared bounds are clipped/rejected. Node-first picking precedence
and deterministic later-edge ties are preserved.

Under reduced detail, a definition's optional `simplified` variant supplies its
own bounds/draw/hit behavior. Without it the renderer falls back to built-in
geometry for both painting and picking. The existing important-item policy keeps
selected/focused/hovered nodes and edges at full detail; structure-only always
simplifies. Call `setVisuals({})` to restore all built-ins.

Resolvers and definitions are cached for immutable snapshots. After captured
application state changes, call `renderer.invalidateVisuals()` to rebuild visual
bounds and the spatial index, even if the graph snapshot is unchanged. Async
asset completion can call it after callbacks return. Configuration changes or
synchronous invalidation inside callbacks throw to prevent render feedback
loops. Callbacks must be synchronous and must not manipulate Canvas save/restore
ownership; the renderer scopes its own save/restore and clip on failures.

Custom Canvas drawings are included in viewport bitmap export. Normal browser
image-origin restrictions still apply: external image content may taint a
Canvas. [Managed image assets](managed-visual-assets.md) provide shared loading,
cleanup and export-readiness checks. [Measured HTML cards](measured-html-nodes.md)
provide the explicit rectangle basis and thin React adapter; arbitrary custom
outer attachment geometry remains separate work.
