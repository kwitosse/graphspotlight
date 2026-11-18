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
artifacts through the normal public contract. The initial source handoff did not claim SDK, public-consumer or browser proof.
The later targeted checks below supersede that initial verification boundary;
full CI/integration acceptance remains separate.

Focused check on 2026-11-18: `vitest run --root graph-library tests/local-artifact-repair.test.ts tests/layout-artifacts.test.ts tests/obstacle-router.test.ts tests/label-placement.test.ts --maxWorkers=1 --minWorkers=1` passed 4 files / 28 tests in 3.23s. At that initial handoff no TypeScript SDK build or browser run had been started.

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

## Public artifacts and real browser evidence

After the coordinator released the exclusive verification slot, source noEmit,
the complete SDK `tsc -b` build and the official export-browser bundle build all
passed. These ran on e2b611ac; the complete runtime packages tree remains exactly
`c52d2fe2e18528c801afb18422ed1f381660713c` through the final proof freeze
`df1524adacc0a84e101dd5268c25703515c69f8f`. Later commits only add proof fixtures.

Run the dedicated proof after building this checkout:

```sh
node scripts/check-local-artifact-repair-consumer.mjs /tmp/lay13-proof/fresh-consumer
```

The consumer starts physically empty, packs the four public Graphora packages,
packs their installed external dependencies and TypeScript, and installs those
local tarballs with offline npm and scripts disabled. Strict NodeNext declaration
compilation and the Node runtime probe passed. Every public import resolves under
the consumer's own `node_modules`; the browser bundle metafile confirms installed
public package inputs without source aliases. No installation targets shared
workspace links. The first fixture start failed before packing because it imported
undeclared `playwright`; the retained original error led to using the declared
`@playwright/test` dependency. A clean corrected freeze passed, then a separate
clean final freeze added stricter route pixel and SVG baseline checks.

The final Chromium 149.0.7827.55 run uses loaded browser fonts and actual Canvas
text metrics at declared reference zoom 1. It exercises nonincident inserted-body
rerouting, unrelated route reuse, validated label reuse, blocked-center replacement,
unchanged existing positions/camera and the real composed layout pipeline. The
accepted label world center `(0, -33.5)` becomes screen `(250, 116.5)`. Live Canvas
and viewport PNG paint at that center; SVG uses x=250 and y=121 with the measured
4.5 baseline offset. Live label picking returns `node:a:label`; route picking returns
`ab`. The accepted provenance graph version and current source version both equal 4.

Actual live, PNG-decoded and SVG-rasterized samples each contain 64 label pixels
and 14 route pixels in the corresponding accepted geometry regions. This proves
actual raster consumption for this explicit viewport/font fixture. It does not
claim general pixel equality, all fonts, all zooms, all exports or global overlap
absence. The run has zero retries and no page errors. Browser and HTTP server were
closed in `finally`; every execution handle reached exit 0 after the documented
initial import failure. No push, merge or deployment occurred.

[Raw evidence and hashes](./evidence/local-artifact-repair-2026-11-18/report.json),
[validation status](./evidence/local-artifact-repair-2026-11-18/validation-status.json),
[browser measurements](./evidence/local-artifact-repair-2026-11-18/browser-report.json),
and [screenshot](./evidence/local-artifact-repair-2026-11-18/browser.png) preserve the
precise package hashes, physical resolution paths, prior failure and terminal status.
The physical installed consumer and tarballs remain under
`/tmp/lay13-proof/consumer-final` for coordinator inspection.
