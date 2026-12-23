---
title: Add Nodes Without Moving the Others
description: Place new nodes with reproducible positions and limit how far the existing nodes of a graph may move.
---

# Stable incremental layout

Add nodes with reproducible positions and limit how far existing nodes move. Use
it when equivalent input batches must produce the same coordinates.

`createStableIncrementalLayout` is an opt-in profile with work limits over the
existing incremental solver. It sorts nodes and edges by type-tagged public IDs before
seeding and force construction. Equivalent input graphs with the same staged
batches and options reproduce coordinates even when each batch is reordered.
Numeric IDs precede string IDs; strings use UTF-16 ordering without locale.
Different batch partitions/histories are different inputs. Legacy Incremental and
Force defaults remain unchanged.

```ts
import { createStableIncrementalLayout } from '@graphspotlight/layouts'

const layout = createStableIncrementalLayout({
  movableNodeKeys: ['released-neighbor', 'new-node'],
  fixedNodeKeys: ['selected-anchor'],
  controlledNodeKeys: ['application-owned'],
  stabilityStrength: 0.5,
  maxDisplacement: 24,
  allowedAxes: 'x',
  iterations: 48
})
const job = engine.startLayout(layout, { fitToView: false })
try {
  await job.finished
  console.log(layout.getReport())
} finally {
  layout.dispose()
}
```

`stabilityStrength` is a soft force. `maxDisplacement` is a strict Euclidean
world-coordinate bound on **positioned actually movable** centers, and
`allowedAxes` (`xy`, `x`, `y`, `none`) preserves excluded baseline coordinates
exactly. Fixed and controlled nodes always retain their current source
coordinates, including signed zero. New unpositioned nodes have no old drift or
axis reference; report `newlyPositionedCount` separately. Measured region bounds
include body size and asymmetric padding. Without complete geometry,
`regionGeometry:'fallback'` records collision-radius fallbacks rather than a
measured-body guarantee. Consumed geometry retains its provenance and Engine
stale guards.

The candidate is projected once into the axis/drift constraint and independently
verified against all final constraints and regions. A conflict rejects the entire
layout before Engine apply; it may be an unresolved search miss rather than proof
that no feasible placement exists. No automatic full relayout, global transform,
no-overlap, convergence or neighbor-order guarantee follows. The current camera
stays unchanged through normal Engine application.

By default, the baseline is the current source coordinates **for this job**.
Three successful runs capped at 12 may move an old node nearly 36 from its
original position. To bound a sequence, supply an application-owned retained
baseline deliberately:

```ts
const current = engine.viewSnapshot()
const layout = createStableIncrementalLayout({
  movableNodeKeys: ['released-neighbor', 'new-node'],
  maxDisplacement: 24,
  baseline: {
    positions: retainedPositions,
    view: current.view
  }
})
```

`retainedPositions` contains `{id,key,position}` for every currently positioned
movable node; other surviving nodes may also be included. The profile copies it.
Unknown keys, mismatched IDs, missing required entries, duplicate keys or a
mismatched visible view stamp reject. A data batch can advance an active view
version: the application must consciously reauthorize the **same old coordinates**
with the current view stamp. This is not a baseline reset. Add each new node's
first accepted coordinate before releasing it in a later retained-baseline run.
Ordinary Core/base views may have no view stamp; ID/key checks cannot distinguish
deletion and same-ID recreation. Applications must retire those historical
references themselves.

Cancel the current scoped job before changing application pins and requesting a
fresh profile. Controller-owned jobs already follow `setPolicy`; this profile
does not install a policy or pin registry. Mutating an external Set silently
cannot invalidate work. Actual drag intent (even without movement), controlled
source publications, source/view/geometry changes and newer manual jobs continue
to win through Engine ownership. Abort only stops this profile's owned solver.

Input defaults/ceilings are 2,000 nodes, 6,000 edges and 256 movable nodes;
`limits` may reduce them. Iterations default to 48 and cannot exceed 256. Key,
region and baseline lists are bounded before copying; keys are at most 4,096
UTF-16 units. Reports retain the latest run only, with at most one conflict key
and at most 32 displacement examples. `displacement.max`, `.median` and
`.violations` (moved count) cover positioned actually movable nodes;
`.checked` gives that scope size. `iterationsCompleted:null` means the solver did
not finish; `budgetEnded:true` means all requested ticks ran, even if final
validation subsequently conflicts. `verificationChecks` counts final nodes,
never exceeds admitted nodes, and says nothing about convergence.
