# Group backgrounds and reusable node templates

This recipe draws a background behind grouped nodes and reuses one node template. Use it for a fixed group that your application assigns.

<a href="../../storybook/?path=/story/group-node-template--inspect-group" target="_self">Open the grouped templates recipe</a> and copy its TypeScript. The host assigns two synthetic relay nodes to one group. Each node uses the same chamfered plate in a different palette.

- The existing Group Background Layer supplies a padded envelope around the visible members. The recipe adds rounded corners and paints before edges and nodes. It skips drawing a rectangle outside the viewport. Membership and placement belong to the host. The envelope comes from measured node bodies, so the stock layer and this recipe work without a shape-specific group model.
- The custom node template declares a local world-space bounding box within the native body envelope. The template declares body replacement explicitly and its cut corners are absent from the point hit area. Canvas uses the declared bounds for culling and the template's explicit hit test for the shape. The story's counters show actual draws in the latest live frame. They measure paint calls; the renderer can still prepare geometry and the group layer still computes its member envelope.
- **Use native node bodies** restores visible circles and their native picking with the same positions, labels and topology. The control is a focusable HTML button on an exclusive layer, with its own pointer and keyboard events. Empty group paint adds no hit target.
- Viewport PNG and SVG include the group shape and whichever node bodies are active. The SVG path uses supported vector primitives, and both exports omit the live HTML control. Graph-scoped exports use graph geometry for their crop. The included group layer is reported as unbounded for that crop. Use the viewport export when the full padding matters.

Run `node scripts/check-group-node-template-consumer.mjs` in the SDK checkout to repeat the browser probe with installed SDK tarballs in a temporary app.

A generic hull needs a host definition of membership, gaps, overlaps and updates. Routing around such a hull needs a separate obstacle policy. Dynamic charts and transient highlights have their own presentation contracts. The recipe demonstrates a fixed, host-assigned group and static reusable node geometry.
