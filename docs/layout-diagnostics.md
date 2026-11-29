# Bounded layout diagnostics

`diagnoseLayout` from `@graphspotlight/layouts` explains specific constraints over an
explicit position scope. It is a pure opt-in helper: existing layouts and Engine
behavior incur no new diagnostics work. It neither moves nodes nor changes the
camera, layout stage reports, source graph, active artifacts, or pins.

Supply complete current `LayoutNodePosition[]`, the expected current
`LayoutGeometryProvenance`, and evidence for the rules you need. A layout result
may be a partial patch: overlay it on the current public positions before calling
this helper. The caller owns scope completeness and current revision selection.
Never present a partial patch as a complete graph.

Optional inputs are baseline positions and explicit `hardPinKeys`/`unchangedKeys`,
current `LayoutGeometrySnapshot`, public route artifacts with endpoint keys, and
public label placements. Route and label collections carry their own provenance.
Stale graph/view/style/metrics evidence is unsupported; stale measurements do not
prove a clean layout. IDs remain typed: numeric `1` and string `'1'` are distinct.
No graph records, label text, or opaque application data enter the report.

Rules separately report `satisfied`, `conflicting`, `unsupported`, or `unknown`.
Read `complete` before using exact totals. A truncated scan can prove a conflict,
but `violations`, area, displacement max/median, or coverage remain `null` when
not fully measured. `observedViolations`, `observedArea`, `observedMax` and
`observedMedian` describe only checked evidence. Bounded examples can truncate
independently of an otherwise complete scan. There is no overall success flag.

Defaults admit 4096 input records/route points, evaluate 100000 shared checks,
and retain 32 examples per rule. Override with finite nonnegative safe integers
`maxItems`, `maxChecks`, and `maxExamples`. Oversized input is rejected before
large copies. Validation is linear in the admitted input; pair and segment tests
consume the shared check budget. The deterministic order is pins, unchanged
movement, bounds, body overlaps, edge/body intersections, then label coverage.
Later rules can run out of budget. No background scan or telemetry is installed.

Body metrics use padded axis-aligned rectangles, including asymmetric padding.
Touching is allowed; zero-area bodies do not overlap. Overlap area sums pairwise
intersection areas, including repeated area in triple intersections. Drift uses
Euclidean world distance to the explicit baseline, with exact zero comparison.
Bounds enclose the measured padded bodies, rather than point centers.

Edge/body evidence covers supplied orthogonal centerline artifacts only and
reuses router segment checks. First/last segments exempt their endpoint bodies;
other segment/body intersections count separately. Diagonal or degenerate routes
are unsupported in this slice. This is not exact rendered stroke/arrow geometry,
a test of fallback edges, or an edge crossing metric. Label coverage means the
fraction of measured labels with a matching placement owner and ID; it proves
neither visibility nor absence of label collisions at a particular zoom.

Run the small conflict repro from `graph-library`:

```sh
pnpm exec tsc -b packages/layouts
node scripts/layout-diagnostics-repro.mjs
```

The [repro](https://github.com/kwitosse/graph-tool-research/blob/main/graph-library/scripts/layout-diagnostics-repro.mjs) holds `fixed-api` and
`new-service` at centers five world units apart with ten-unit measured bodies.
It reports satisfied pins and one overlap of area 50 with both original IDs.
Keeping those exact pins and separating those bodies cannot both hold. An
application may explain the conflict and offer more space or fewer pins; this
helper performs no corrective action. Routes/labels are unsupported there
because no artifact evidence was supplied.

The [contract](https://github.com/kwitosse/graph-tool-research/blob/main/product/specs/bounded-layout-diagnostics.md) defines this
slice. Existing `LocalInsertionLayout.getReport()`, measured no-overlap, and
routing diagnostics continue to explain their own stage outcomes. This report
does not replace them, prove layout optimality, or grade overall readability.

## Combined validation

On the Root integration based on merged LAY-02, 155 selected tests passed in
one run across diagnostics, insertion, existing update/scoped controllers,
measured separation, packing, incremental layouts, manifests and obstacle routing.
Layouts/Engine TypeScript, changed-source lint and the original-ID conflict repro
passed. A fresh independent review found no blocker and separately exercised
empty scopes, budget exhaustion, mismatched baseline identity and provenance
isolation through the compiled diagnostics module. That review did not establish
package-entry resolution or a broad browser gate.
