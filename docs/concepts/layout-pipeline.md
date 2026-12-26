---
title: Chain Layout, Overlap Removal and Routing
description: Combine node placement, overlap removal, edge routing and labels into one graph update that succeeds or fails together.
---

# Layout pipelines

`createLayoutPipeline` chains placement, overlap removal, routing and labels into one update. Use it when these stages must succeed or fail together.

It combines an explicit position layout, optional measured repair and component packing, routing, and an application label layout. It is an ordinary `GraphLayout`: use the existing `engine.startLayout` or `runLayout`.
The source graph and camera stay unchanged while stages compute. Only the final
validated result reaches the Engine. A late error or cancellation publishes none
of the candidate positions or artifacts.

```ts
import {
  createIncrementalLayout,
  createLayoutPipeline,
  createObstacleRouter,
  type GraphLayout
} from '@graphspotlight/layouts'

// Your label layout consumes measured labels and candidate routes (see below).
declare const labelLayout: GraphLayout
const movableNodeKeys = ['new-node']
const fixedNodeKeys = ['pinned-node']
const pipeline = createLayoutPipeline({
  positions: {
    layout: createIncrementalLayout({ movableNodeKeys, fixedNodeKeys }),
    supportsConstraints: ['fixed', 'movable']
  },
  constraints: { movableNodeKeys, fixedNodeKeys },
  repair: { maxIterations: 32, maxPairChecks: 100_000 },
  packing: { gap: 40 },
  routing: createObstacleRouter(),
  labels: labelLayout
})

const job = engine.startLayout(pipeline, {
  fitToView: false,
  output: { edgeRoutes: 'required', labelPlacements: 'required' }
})
await job.finished
// job.cancel() cancels this job; it does not dispose shared child layouts.
```

Repair, packing and routing need the size of every node. The engine measures the
nodes when you have not supplied sizes; use `measureNodes: { padding: 8 }` for
room around them. Supply measured label geometry for the label owners you place.
A pipeline with a routing stage draws its routes unless the run says
`edgeRoutes: 'ignore'`. Label placements have to be requested. Direct
`pipeline.run(snapshot, context)` evaluates all configured stages unless ignored.
It returns a frozen result; it never applies anything itself.

Position results may be partial: omitted nodes retain their candidate positions.
Every active node must have a position before repair/routing/labels start. The
pipeline recomputes complete active node bounds, including measured bodies and
per-side padding where geometry is available, rather than trusting a partial
patch's bounds. Legacy runs without geometry use node-center bounds.
Repair must finish with `separated`; packing must finish with `packed`.
Residual conflicts and exhausted work budgets fail the entire job.

Every stage receives a frozen full candidate and the original geometry
provenance. A label layout can use the public extended context:

```ts
import type {
  LayoutInput,
  LayoutPipelineContext,
  LayoutResult
} from '@graphspotlight/layouts'

function runLabels(
  snapshot: LayoutInput,
  context?: LayoutPipelineContext
): LayoutResult {
  const routes = context?.edgeRoutes
  // Use current routes and measured context.geometry.labels to choose centers.
  // Return positions: [] plus an explicit labelPlacements replace/clear update.
  return {
    positions: [],
    bounds: snapshot.bounds,
    provenance: context?.geometry?.provenance,
    labelPlacements: { mode: 'clear' }
  }
}
```

`candidateRevision` is local to this evaluation and advances after position and
route stages. It is independent of source graph version. Labels see exactly the
validated route update produced for the current positions; source Engine
artifacts are never imported. Routing may only update routes; labels may only
update label placements. Position stages cannot emit artifacts. Stage identity,
coordinates, route endpoints, provenance and label ownership are validated before
the next stage executes. Missing stages and explicit clears use the Engine's
existing artifact invalidation and renderer fallbacks.

Declare constraints on the pipeline as well as configuring the selected solver.
`fixedNodeKeys`, `controlledNodeKeys` and the complement of `movableNodeKeys`
preserve original coordinates exactly. `regions` constrain node centers, and
`ranks` express explicit minimum distance inequalities along x or y; these are
not a general DAG constraint language. The position stage must explicitly declare
each supported kind and its actual result is checked. Repair and packing support
fixed/movable ownership and reject region/rank combinations **before any solver
runs**. Pins anchor their whole component during packing. Packing may therefore
preserve a component instead of moving it.

Hidden constraints inside a custom solver cannot be inferred. Repeat every
constraint whose preservation matters in the pipeline configuration. Broader DAG
stage, same-rank alignment or application-specific restrictions require a solver
and a verifier that support them; do not advertise support using the narrower
axis inequality contract. A failing declaration never bypasses output checks.

Success returns invocation-local `result.pipeline` diagnostics with stage names
and candidate revisions. `LayoutPipelineFailure` identifies the failed stage,
completed stages and original `cause`; abort failures have name `AbortError`.
Existing Engine source/view/geometry, newer job and drag ownership guards still
win over late computations. Individual layouts remain usable directly.
