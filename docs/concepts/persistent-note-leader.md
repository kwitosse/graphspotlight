# Pinned note with a leader line

Attach a note with a leader line to a node and keep it after reload. This recipe
handles one sample note attached to a source node.

<a href="../../storybook/?path=/story/persistent-note-leader--follow-source" target="_self">Open the relay note recipe</a> and copy its TypeScript. Both synthetic nodes have the same label. A pointer click or one of the named keyboard controls attaches the sample note to the original node ID. Dragging a node and running the fixture layout both preserve that association.

The existing annotation registry owns the text, source ID and CSS-pixel offset. **Save note document** writes its version-1 JSON to this browser under a key reserved for the example. Reload validates and restores that document. The fixture graph is rebuilt on reload, so source removal and layout changes are local to the session. Deleting a note changes the live registry. Save the empty document to keep the deletion across reloads. Inaccessible or invalid storage leaves the synthetic example available.

The stock annotation layer paints the box. A separate host layer reads the same annotation resolution and joins the visible node center to the nearest boundary of the box. The endpoint dot and stroke use CSS pixels, so zoom moves the anchor while the offset and stroke stay constant. The leader disappears if either its box is offscreen or its endpoint is outside the frame. An anchor already inside the box has no leader and is reported as covered. The text alternative keeps the note and source ID visible even when the owner is filtered or removed. A missing owner never causes an automatic match by label.

Viewport PNG and SVG include the line and note box; SVG uses vector and plain-text primitives. The visible HTML text alternative belongs to the host. The graph crop uses graph geometry: a note above the crop can be clipped or absent. Its layer IDs appear in the unbounded-layer metadata. The saved document keeps the complete text and anchor regardless of the export crop.

The recipe attaches to source nodes and uses a fixed leader policy for its one sample note. Routed edge anchors, per-note leader preferences and editing belong to separate host choices. Run `node scripts/check-persistent-note-leader-consumer.mjs` from the SDK checkout to repeat the installed-package browser probe.
