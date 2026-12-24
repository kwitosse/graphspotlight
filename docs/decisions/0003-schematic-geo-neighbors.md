---
search: false
---

# 0003 Schematic neighbors around geographic anchors

> Decision record. For current behavior, check the linked guides and public API.

**Status** — Accepted for the geographic visitor example.

The source catalog contains services with valid geographic coordinates and
logical neighbors that lack a location. For example, the Berlin gateway has a
relationship to the unlocated queue. Show that nearby relationship when the
visitor requests schematic neighbors. Keep invalid and unsupported coordinates
in the source catalog and topology. The optional MapLibre adapter and provider
capability contract remain available to ordinary SDK consumers as before.

Each eligible neighbor keeps its source node ID. Use a visible, valid anchor
at one end of an original relationship. A stable ordering of original edge keys
chooses the anchor when several are available. Preserve that relationship and
anchor in the presentation metadata. Cards are CSS-pixel annotations around the
map-projected position. A dashed connector attaches each annotation to its
geographic anchor. The companion source panel provides the same original
selection and details. No longitude or latitude is assigned to the neighbor.

The app derives small local layout inputs from the current source view. The
origin of each local layout is fixed at its anchor. Retain offsets for existing
members of that anchor and make only newly admitted members movable. Layout
uses card dimensions and padding in display pixels. Leave candidate and
published offsets outside the canonical graph or saved-mode schema. A source
replacement clears the offset cache. Filtering, expanding a group and restoring
a saved view can reuse the offsets associated with surviving source IDs. Layout
completion must match the current view and the app cancels superseded work.

The native camera owns map pan and zoom. The app reprojects the anchor and applies
its retained display offset at the new camera. It tries a bounded set of
nearby positions when the resulting card would cover a geographic anchor, its
label or another card. A marker absorbed into a geographic cluster has no
individually visible anchor until the cluster expands. Omitted annotations are
reported in the UI and remain available through source search. The local layout
owns no topology position, graph store, map camera or coordinate binding.

The layer is an app-owned HTML layer. Composite PNG is unavailable while
schematic cards are visible, with the reason beside the export control.
Topology and the existing native map remain available when the layer is disabled.
