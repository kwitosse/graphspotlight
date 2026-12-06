# Scale selected rectangles from one corner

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

Accepting the preview writes sizes and positions in one existing edit-history
batch. The source snapshot version must still match the preview. A concurrent
edit, even to an unrelated node, invalidates it. Undo and redo restore the
touched rectangles as one step. Source labels, edge records and port IDs are
preserved. Port positions resolve from their original side and offset against
the resized rectangle. The viewport SVG captures the committed body geometry
and port-based links.

## Recipe scope

This example uses a single corner and uniform scale on a flat graph with
straight edges. It keeps label styling at its existing size. Overlap
resolution, manual bends, collapsed groups and group membership editing
require separate host decisions. The copyable recipe uses public size,
selection, port, renderer and history APIs.
