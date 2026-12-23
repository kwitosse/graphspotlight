# Scale selected rectangles from one corner

Scale selected rectangular nodes together from one corner, by dragging or with the
keyboard. Your application sets the size limits for each rectangle.

Open the <a href="/storybook/?path=/story/selection-resize--scale-selected-rectangles" target="_self">selection resize recipe</a>. Select Source and Relay, then drag the bottom-right handle. The top-left corner stays fixed. Focus the handle and use the arrow keys to preview changes, Enter to apply, or Escape to discard them. The demo uses the same frame for pointer, touch and keyboard input.

## Proposal and commit

A host must explicitly admit each positioned, source-sized rectangle and
provide finite minimum and maximum widths and heights. Selection size and
position come from the same source snapshot. A missing or unapproved
rectangle invalidates the whole selection. The fixture's outside node stays
fixed. Its rectangle policy is separate from labels and port metadata.

The recipe projects the pointer displacement onto the original frame diagonal.
It clamps one positive scale to the intersection of every member's allowed
width and height ratios. The same scale changes each source rectangle's size
and its center's offset from the top-left anchor. Projected outlines are
presentation only. An unchanged scale produces no edit.

Pass a proposal from `proposeSelectionResize` to
`createSelectionResizeHistory(store).apply(proposal)`. It checks the source
version immediately before applying sizes and positions in one atomic batch.
Any edit since capture makes the proposal `stale`. The recipe records its own
geometry before and after the batch. History callbacks receive the completed
step, after the batch is published.

Undo and redo match the saved node IDs and compare their positions and
dimensions with the current rectangles before changing them together. Independent host edits, including
changes to a resized node's label, other attributes or ports, stay in the
graph. If the graph was replaced or a recorded position or dimension has
changed, replay returns `conflict` and leaves the graph as it is.

If a synchronous host callback changes recorded geometry after publication,
`committed-conflict` reports that the batch committed and asks the host to
reconcile against the current graph. A callback exception after publication
reports `observer-error` when the recorded geometry still matches. Keep the current graph visible and
start a fresh preview once the host has resolved the conflict. Replay remains
guarded by the recorded geometry.

Port positions resolve from their current side and offset against the
resized rectangle. The viewport SVG captures the committed body geometry
and port-based links.

## Recipe scope

This example uses a single corner and uniform scale on a flat graph with
straight edges. It keeps label styling at its existing size. Overlap
resolution, manual bends, collapsed groups and group membership editing
require separate host decisions. The copyable recipe uses public size,
selection, port, renderer and atomic batch APIs.
