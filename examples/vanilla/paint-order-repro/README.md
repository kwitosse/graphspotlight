# Persistent paint order feasibility

The synthetic case uses a Canvas renderer subclass and an application-owned
`example:paintRank` attribute. Existing attribute updates, edit history and
RawGraph JSON already carry the authored value. The stock renderer does not
interpret that attribute.

Within each node or edge pass, the pilot sorts by ascending safe integer
rank. Missing, zero and uninterpretable values keep baseline priority.
Equal ranks keep the snapshot order. The no-rank path hands the original
snapshot to Canvas. The projection never rewrites the order used by the core
store, layouts or topology algorithms.

The browser check opens a real Canvas engine and compares the two overlap
pixels, engine picks and the SVG paint order. Applying two attribute edits
in one batch advances the formerly lower node and edge. Undo restores the
original JSON and SVG, redo restores the edit, and a new engine reopens the
authored JSON with the same result. Source indexes and unrelated record
references remain stable. The three history batches emit no add, remove or
replacement events. Canvas SVG exports the most recently rendered snapshot.
The repro explicitly renders before reading pixels and exporting.

```sh
pnpm build
pnpm exec playwright install chromium
node scripts/check-persistent-paint-order.mjs /tmp/paint-order.json
```

## Proposed SDK slice

Use a single engine presentation projection after view filtering and before
the optional transient active-item raise. Keep the authored rank in a scoped
attribute, validate safe integers at the editing boundary, and clear the rank
with an undoable attribute replacement that retains unrelated attributes.
Reuse the exact projection in Paint, Pick and export, with a cache keyed by
the immutable snapshot. Avoid sorting an unranked pass. Set or clear
explicit ranks for stable IDs in one batch. For a relative raise/lower
command, define overflow and bounded renumbering up front.

The proposed strata preserve existing layer boundaries. A node body stays
above the edge pass, and labels, HTML and group overlays keep their existing
layer contracts. Node hit testing chooses the top eligible body. Edge hit
testing still chooses the closest path and uses paint order for equal
distances. A requirement for frontmost edges throughout the hit tolerance,
or interleaving nodes with edges, needs its own opt-in behavior and tests.

This pilot exercises Canvas at DPR 1 and SVG record order. WebGL paint,
group or aggregate ranks, bridges and crossings, labels, export timing
during concurrent rendering, and active selection priority require separate
verification. The example deliberately uses overlapping straight edges with
distinct endpoint IDs. A future SDK change should check curved parallel
edges for geometry stability as well as rank ordering.
