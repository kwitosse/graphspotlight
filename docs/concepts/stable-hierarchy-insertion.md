# Stable hierarchy insertion

Add nodes to a dependency hierarchy without changing existing ranks or sibling
order. Use it for directed acyclic graphs.

Choose `createStableHierarchyLayout` for this. The profile
reuses `ConstrainedDagLayout`. Directed outward rooted trees are supported as
single-parent DAGs; this profile does not expose TreeLayout's explicit root
selection, incoming/undirected traversal or spanning-tree cycle handling.

```ts
import {
  createStableHierarchyLayout,
  captureHierarchyBaseline
} from '@graphspotlight/layouts'

const first = createStableHierarchyLayout()
const snapshot = store.snapshot()
const firstResult = first.run(snapshot, context)
// Apply firstResult through the existing application/Engine layout workflow.
const baseline = captureHierarchyBaseline(snapshot, first.getDiagnostics()!)

// After adding children/stages, explicitly request the next layout.
const next = createStableHierarchyLayout({
  baseline,
  rankPolicy: 'prefer',
  direction: 'TB',
  constraints: { layers: [{ nodeId: 'deploy', layer: 5 }] }
})
// Supply current measurements and use Engine.startLayout(next, { fitToView:false }).
```

Capture only after a successful job, using that job's snapshot and diagnostics.
Capture the next successful baseline deliberately; the layout retains no graph
history. Removed/recreated nodes or changed visible-view identity require a fresh
baseline. Added nodes need no baseline record. Graph versions may advance as
nodes are inserted; node IDs/active keys and view identity must still match.

A visible-view membership version change rejects the baseline, even if some old
nodes remain visible. This first profile primarily supports source-snapshot
insertion without a changing visible-view stamp. It does not automatically
transfer old order through filtered/grouped view membership changes.

Matching ID/key pairs do not identify a node incarnation: removing and readding
the same public ID can reuse its active key and cannot be detected here. Callers
**must recapture** after removal/recreation; the baseline identity check is not
an automatic lifecycle fence.

`prefer` retains prior ranks where feasible. Added dependency stages raise only
required descendants. An explicit downstream stage may force upstream preferred
ranks lower. `exact` fixes every old ordinal rank and rejects an insertion that
cannot fit. Exact layers, roots/sinks and edge minimum spans always win; exact
rank conflicts return `DagConstraintError` with `kind: 'conflict'`.

Within a rank, old relative order wins lexical tie-breaking; new siblings follow
old siblings unless hard constraints specify otherwise. Explicit `constraints.order`
is hard and needs equal explicit rank anchors for its endpoints (including
`rankPolicy:'exact'` baseline anchors). Cyclic order conflicts. Relative order is
soft when an explicit ordering overrides it or dependency changes move nodes to
different ranks. Unrelated branches retain their rank and within-rank sequence.

This guarantees ordinal/model stability, not unchanged coordinates. Packing uses
current variable measured bodies and asymmetric padding; row centering can move
old positions. TB, BT, LR and RL use the same rank/order semantics. Optional
measurements missing for a node use the existing point-node fallback, reported
in diagnostics. No displacement bound or preserved subtree bounding box is promised.

Parallel edges keep independent minimum spans. Multiple parents and merging
components work when acyclic and compatible with exact stages. Back edges that
form cycles and self-loops conflict. Undirected edges and physical fixed/controlled
XY pins are unsupported. A rejected run returns no partial position result;
Engine's existing atomic apply and source/view/geometry/drag guards still own
application. The profile never changes the camera or schedules itself.

Positions only: port placement, compound layout and general constraints are not
part of this profile. Required routes/labels are unsupported. Use existing routing stages
explicitly after an accepted position layout if needed.

Baseline count shares `maxNodes` and `maxConstraints`; layers share `maxLayers`
(default 1024 available ranks, hard ceiling 10000). Public capture caps nodes at 20000. The existing graph, edge, constraint and coordinate ceilings also apply.
No new defaults are installed into TreeLayout or existing ConstrainedDagLayout.
