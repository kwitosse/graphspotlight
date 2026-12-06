# Preview an orthogonal edge bend

Refs #227. This private feasibility fixture has two synthetic devices, one
selected edge and one fixed horizontal-then-vertical corner. Click the marked
corner, or focus it and press Enter or Space. The dashed path is the draft.
**Cancel preview** and Escape discard it and return focus to the corner.
**Confirm bend** commits its world coordinate to the existing edge.

The draft lives in a separate, pointer-transparent host canvas. The store,
selected edge, renderer picking and PNG/SVG exports use the published route
until confirmation. The recipe then writes one `bends` attribute through
`updateEdgeAttributes`. The existing `createPortModel` and
`createPortAnchorResolver` supply the published bend. The renderer clips the
ends to the existing node boundaries.

The existing `createDiagramTools` bend handles write into the store during the
gesture and use their edit transaction for rollback. This pilot covers a
different need: inspect and cancel a proposal before it reaches the store or
renderer. Node alignment (#208), splitting an edge into new records (#209)
and multi-resize (#211) are independent. The fixture leaves general point
editing, snapping, obstacle routing, and shape and port handles for separate
decisions.

To run from a built checkout:

```sh
pnpm exec vite examples/vanilla/orthogonal-bend --config examples/vanilla/vite.config.ts
```

For a standalone Vite consumer, copy `index.html` and `pilot.ts`. Copy the
complete repository [MIT license](../../../LICENSE) into the consumer's
`public/GRAPHORA-LICENSE.txt`. Install matching tarballs for
`@graphspotlight/core`, `@graphspotlight/editing`, `@graphspotlight/engine`
and `@graphspotlight/renderer`.

Run `node scripts/check-orthogonal-bend-pilot.mjs` to verify the installed
declarations and the local browser fixture. The test checks the rendered draft,
the same candidate by keyboard and pointer, both cancellation paths, picking
and both export formats before and after publication.
