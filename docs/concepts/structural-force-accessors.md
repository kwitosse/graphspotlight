---
title: Force Layout Weighted by Node and Edge Data
description: Tune force layout spacing and pull by node degree, community or edge data when one setting for all is not enough.
---

# Weighted force layouts

Tune force layout spacing and pull by node degree, community or edge data. Use it
when one scalar setting for all nodes and edges is not enough.

The force solver reads these values through optional numeric accessors. A policy changes charge, collision radius, centering,
relative node mass, link distance or spring strength.

```ts
import { createForceLayout } from '@graphspotlight/layouts'

interface NodeData {
  community: string
  radius: number
}
interface EdgeData {
  strength: number
}

const layout = createForceLayout<NodeData, EdgeData>({
  seed: 4,
  accessors: {
    nodeCharge: (_node, topology) => -80 * (1 + topology.degree),
    nodeCollisionRadius: (node) => (node.data?.radius ?? 16) + 6,
    linkDistance: (_edge, { source, target }) =>
      source.data?.community === target.data?.community ? 72 : 180,
    linkStrength: (edge) => edge.data?.strength ?? 0.12
  }
})
```

Pass the layout to the engine and call `engine.runLayout()`. The browser Worker
factory accepts the same options. `createForceSimulation` and
`createBrowserWorkerForceSimulation` also accept accessors when a continuous
session is needed; they use the existing simulation transaction and pinning rules.

Every supplied callback runs exactly once for each captured item, in input order.
Each node visits charge, collision radius, centering and mass, then each edge visits
distance and strength. The frozen node context contains total `degree`, directed
`inDegree`/`outDegree` and `undirectedDegree`. Loops count twice toward total degree,
parallel links count individually, and isolated nodes have zero degree. Edge
contexts contain original source/target node records and their frozen
`sourceTopology`/`targetTopology`. These are records from the captured snapshot:
synthetic group endpoints stay synthetic and hidden members are not expanded.
Direction remains a policy input; the physical
spring itself is symmetric. Engine layouts use the current visible snapshot, so
filters and groups determine the topology presented to callbacks.

Callbacks must be synchronous, pure and independent of time or changing external
state. Configuration is copied and frozen at construction. Returning a Promise,
throwing, or producing an invalid number prevents numerical allocation and
identifies the accessor and original item key in `ForceAccessorError`. Every
supplied value is checked before constructing a solver or Worker. Charge may be
positive or negative within ±1e9; distances/radii are within [0, 1e9], and spring
strength/centering within [0, 1]. These five force settings accept zero. No values are silently clamped.

### Prioritized and pinned nodes

Use `nodeMass: (node) => node.id === 'Priority' ? 4 : 1` for a movable
priority node. Each tick adds the combined change in velocity from the ordinary
forces divided by that node's mass. Existing velocity then decays normally.
Mass 1 preserves the ordinary impulse. A mass of 4 gives a node one quarter of
its first displacement under the same forces. Later positions affect subsequent
forces, so the first-tick ratio need not persist. Mass is dimensionless and
must lie in [1e-9, 1e9]. Zero, negative and non-finite values reject the run.
For a fixed position, use a simulation pin. Charge controls the force a node
exerts on other nodes. Link strength controls the spring at both endpoints.

The <a href="/storybook/?path=/story/priority-force--compare-impulses" target="_self">priority force story</a>
compares identical CPU and Worker starts with an exact pin and an initially
stretched spring. Choose the CPU or browser Worker solver for mass profiles.
The WebGL layout accepts scalar forces and rejects a supplied mass profile at
construction, including when automatic CPU fallback is enabled.

Omitted accessors preserve scalar behavior, including d3's existing
degree-dependent link-strength default. The accessorless path preserves the
existing default golden coordinates. The one-node opt-in path performs normal
force integration: centering zero preserves its start point; nonzero centering
moves it gradually. The legacy one-node path still places it immediately at the
configured center.

Compilation is O(V + E), with at most 4V + 2E callback calls. The opt-in policy
defaults to 5,000 nodes/20,000 edges and has hard ceilings of 20,000/100,000.
One-shot accessor jobs allow up to 10,000 ticks and bound starting/intermediate
coordinates to ±1e9. Continuous sessions retain their existing total/request tick
budgets. Callback execution cannot be preempted, so application callback cost
remains part of job latency. These additional limits do not change legacy scalar
force options or the SOTA24 benchmark fixtures.

Worker callbacks execute on the caller thread. Only private, validated numeric
profiles and function-free DTOs cross the thread boundary; profiles are never an
application-level layout input or output. Exact keys, positions, source version
and view identity are checked before numerical work. A new job, cancelled signal
or reentrant source mutation through `engine.runLayout` prevents the old job from
allocating or publishing. The optional abort capability allocates a controller
only for layouts that support it. Its signal is removed from the Worker DTO and
listeners are released at completion, error, timeout or cancellation. Direct
snapshot/run/apply callers still own their source-version checks.

Continuous sessions compile once at initialization and reuse those numeric forces
through reheat and pause/resume. Drag pins and controlled positions win. With
`measuredCollision:true`, the effective radius is at least the padded body's
circumcircle, even if an accessor asks for zero. This is an approximation and does
not promise a globally non-overlapping result.

The [force example](../../vanilla/force-layout/index.html)
includes weighted CPU/Worker jobs, weighted simulations and a read-only backend
comparison against the original default result. Weights can improve separation
for a chosen graph while increasing edge-length variation or computation cost.
Evaluate the policy against your own graph rather than assuming universal gains.

The separate `scripts/force-accessor-diagnostic.mjs` comparison uses three fixed
seeds and balanced AB/BA ordering. Its raw artifact records constructor/compilation/
solver latency, within-/between-group edge lengths, circular-body overlap and
edge-length variation. It excludes label/crossing quality and Worker startup
timing. This opt-in comparison never changes the shared primitive quality budgets.

On the recorded 120-node/360-edge fixture, the weighted policy approximately
doubled relative community separation (4.07–4.09 → 8.34–8.37). Its CPU medians
increased from 33.23–38.88 ms to 46.49–50.58 ms, and edge-length variation also
increased. Both policies already had zero declared body overlaps. All 24 raw
samples, with three seeds and balanced ordering, remain in
`tests/diagnostics/force-accessors-runtime.json`. This evidence excludes label and
crossing quality and does not change the scalar-default quality contract.
