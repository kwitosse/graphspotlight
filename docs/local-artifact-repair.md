# Explicit local route and label repair

Create one reusable engine-bound repair layout, install current measurements,
then run it explicitly through the normal scoped layout API:

```ts
const repair = engine.createLocalArtifactRepair({
  routing: { maxSegmentChecks: 2000000 },
  labels: { maxPlacementChecks: 10000, maxPlacementMs: 12 }
})

// measureReferenceLabel must measure the resolved text/style at reference zoom 1.
// Return the complete text/backing box. Advance metricsRevision for font changes.
engine.setLayoutGeometry(
  engine.createLayoutGeometry({
    metricsRevision: fontRevision,
    measureLabels: measureReferenceLabel
  })
)
await engine.startLayout(repair, {
  output: { edgeRoutes: 'required', labelPlacements: 'required' }
}).finished
console.log(repair.getDiagnostics())
```

Reuse the repair object across explicit edits to retain validated route hints and
preferred label centers. Reinstall measurements after source/view/body/font/style
changes. The engine's geometry generation and scoped run guards reject stale
publication. Repair returns no positions and does not fit or change the camera.

The existing obstacle router rechecks all bodies before accepting cached routes,
including new bodies unrelated to an edge's endpoints. The existing label placer
rechecks preferred centers against current bodies, paths and earlier labels, then
tries its regular alternatives. Base styles are used without transient hover or
selection emphasis. Pipeline candidate positions are projected onto that base
snapshot before placement; the candidate graph must keep the bound engine's
identities and source/view versions.

Diagnostics expose route work-limit/no-path, fallback edge keys, label budget or
conflict status and validated reused label IDs. Omitted route artifacts use the
normal renderer fallback and do not promise obstacle safety. Omitted label
artifacts use normal renderer fallback candidates; they do not suppress labels.

Label placement is evaluated at declared reference zoom 1. Text remains screen
sized in the renderer: these reference measurements do not guarantee the same
visibility or lack of collisions at other camera zooms or export scopes. Drawing,
picking and PNG/SVG consume the same accepted route arrays and world centers;
current screen placement policy may hide a label, but cannot move an accepted
center. This feature does not promise global no-overlap or zero crossings.

## Verification boundary

Focused source units cover nonincident insertion, validated route and label reuse,
blocked-center alternatives, candidate position projection, camera independence,
font revision invalidation, reentrant measurement mutation, stale publication,
budget diagnostics and foreign identities. Existing obstacle-router,
label-placement and layout-artifact tests exercise the reused paths.

Initial attempts failed before test collection because package-local dependency
links were absent (d3-force). After read-only local links were added, initial new
integration units exposed two implementation/test errors: invalid zero-size
canonical viewport and awaiting a nonexistent handle.result instead of
handle.finished. Both were corrected without changing budgets or acceptance
semantics. A later budget fixture omitted the explicit artifact output request;
its router diagnostics were consequently absent. The fixture now requests both
artifacts through the normal public contract. Exact final checks are recorded in the integration handoff. Browser,
SDK build, package installation and full CI acceptance are separate coordinator
checks; no such proof is claimed here.

Focused check on 2026-11-18: `vitest run --root graph-library tests/local-artifact-repair.test.ts tests/layout-artifacts.test.ts tests/obstacle-router.test.ts tests/label-placement.test.ts --maxWorkers=1 --minWorkers=1` passed 4 files / 28 tests in 3.23s. No TypeScript SDK build or browser run was started.

Label-only repair checks the retained accepted routes. Pipeline-provided route
updates override live accepted routes, including explicit clearing. Retained route
endpoints must match candidate positions; otherwise the job fails before publication. Priority uses the
current interaction metadata (selection/focus/drag) while body/text styles remain
base styles. Priority therefore can win over an old lower-priority center.

Review follow-up corrected three concrete findings: label-only repair now uses
retained accepted detours (or explicit pipeline routes), identity/owner lookups
are linear map preparation, and interaction priority metadata is preserved
separately from neutralized body/text styles. A deterministic Canvas unit checks
the accepted center through draw calls, label picking, PNG draw calls and SVG
text coordinates. These mocked Canvas checks are not browser or pixel-raster proof.
The same repair instance also composes as `routing` and `labels` in the existing
LayoutPipeline; candidate positions are projected and artifacts are rebased through
the normal final Engine application. Routing-only skips label measurement work.

Final review-follow-up focused check: the same four test files plus
`tests/layout-pipeline.test.ts` passed 5 files / 68 tests in 3.91s with one worker.
The integration file contains 12 tests. `git diff --check` passed.
