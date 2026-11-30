# Interactive graph performance hill climb

> Historical evidence from PR #59. The PR added the measurement harness and
> recorded results. The screened renderer/layout candidates did not ship.

The SDK baseline is `b8b21c4bed451c866905c03065f60c74bb1bfbfd`.
Commit `6b05dfc` adds the identical benchmark instrumentation used to build
both sides. The untouched SDK baseline was built before the instrumentation
and archived locally with its lockfile and executable file hashes. Compare the
built artifacts served on loopback.

## Baseline and hypotheses

The existing renderer comparison runs the same seeded worker force layout,
camera motion and label policy for Canvas and WebGL. The initial hardware
profile covered 400/720, 3,000/9,000 and 8,000/48,000 nodes/edges. The dense
case uses the existing dense-hub generator. Chrome reported ANGLE Metal on
Apple M1 at DPR 1 with a 1280 × 800 viewport.

1. **Reused WebGL buffers still trigger full edge geometry for labels.** The
   diagnostic label pass accounted for nearly all synchronous dense WebGL pan
   CPU. The fixture draws node labels. Retain geometry for placement mode and
   when an edge label needs its path. Check a moved curved-edge label on both
   the GPU buffer-reuse and rebuild paths.
2. **Straight WebGL edges allocate temporary paths on rebuild.** Trial emits
   the existing segment directly from unchanged endpoints and retains the
   curve, loop and routed-polyline code. The expected effect is on zoom CPU.
3. **Layout link preparation makes two passes.** Trial creates the same links
   in order in one pass before passing them to the same seeded solver. Cold
   Worker computation dominated startup at all three sizes. The existing
   Worker DTO compilation and structured-clone probes are separate diagnostics.

The baseline already includes viewport raster preview, render-record reuse,
prepared Worker geometry and label-priority indexing. The relevant backlog
covers Canvas viewport preview, record reuse, GPU evidence and long sessions.
[#5](https://github.com/kwitosse/graphspotlight/issues/5)
[#6](https://github.com/kwitosse/graphspotlight/issues/6)
[#10](https://github.com/kwitosse/graphspotlight/issues/10)
[#18](https://github.com/kwitosse/graphspotlight/issues/18)

## Initial diagnostics

These records came from the shared Mac under concurrent load. Use them for
attribution and reproduction. The runs cannot establish an acceptance result.

- At 8,000 nodes and 48,000 edges the instrumented WebGL pan label-pass CPU
  matched virtually all of the renderer's synchronous p95. The buffers were
  reused and the frame drew node labels. The dense Canvas preview path already
  reused a raster and showed much less synchronous pan work.
- On dense Canvas, Worker force layout used 6.43 s of the 7.06 s app-ready
  boundary in the diagnostic sample. Canvas paint after layout occupied about
  350 ms. The layout probe and interactive browser phases have separate clocks.
- Identical dense WebGL artifacts produced very different tail samples as machine
  saturation increased. The first dense A/B screen timed out. A medium pair
  matched visual and picking checkpoints, with timing contaminated by a large
  change in the duration of the unchanged Worker layout.
- The curved-edge regression exercised the normal scheduler and verified that
  a reused-buffer frame moves the label and matches a rebuild at that viewport.

Raw baseline hardware profiles and the partial A/A series are retained below.
The A/A series has six complete pairs. Host saturation interrupted the seventh.

- [Baseline renderer screen](baseline-renderer-screen.jsonl)
- [Baseline attribution](baseline-attribution.jsonl)
- [Shared-host A/A](baseline-aa-shared.jsonl)
- [Candidate screening and failures](candidate-screen-shared.jsonl)

Both follow-up trials used the medium profile and two opposite-order pairs.
Direct straight-segment tessellation left RAF p95 at the refresh boundary.
Its zoom CPU deltas changed sign. One-pass link preparation preserved the
browser output and produced opposite-sign Worker startup deltas. Both trials
were removed after screening. Cold layout warrants profiling within
the seeded force ticks before another preparation optimization.

## Reproduce

Build the benchmark-only revision and the candidate in isolated checkouts with
the same pinned dependencies. The runner serves the example bundles on
ephemeral loopback ports. Save the JSONL output with the tested commit SHAs.

```sh
pnpm build
pnpm examples:build:renderer-comparison
node scripts/performance-interactive-comparison.mjs \
  /path/to/baseline/dist/examples /path/to/candidate/dist/examples \
  7 small/webgl medium/webgl dense/webgl > comparison.jsonl
```

Use the baseline directory for both inputs to measure A/A noise. Keep the same
Chrome version, backend, hardware and warmup. The runner records asset hashes,
raw per-frame samples, medians, extrema, MAD and paired deltas. It measures
the demo's trusted workload click to renderer completion and the fitted graph's
ready boundary after two RAF opportunities. It checks node picking, misses,
zero remaining host children and matching pan/zoom screenshots. The reported
CDP heap values cover browser-side JavaScript and backing storage. Physical
display latency and GPU allocation are outside this probe.

The target is a 25% median paired reduction in dense WebGL pan RAF p95. A
demonstrated gain requires positive deltas in at least six of seven pairs
and an absolute gain exceeding 2 ms and twice the quiet A/A paired MAD. Small and
medium pan and all zoom p95 medians may increase by at most 2 ms or 10%,
whichever is larger. The tolerances for startup, first input and picking are
5 ms or 10%. Destroy uses 2 ms or 10%, and JavaScript heap uses 2 MiB or 5%.
Concurrent load invalidates acceptance measurements.

## Hardware qualification outcome

Two full dense series used seven opposite-order pairs each. All pairs passed
the picture, picking, graph and backend comparisons. The shared system then
exceeded the external CPU guard during both runs. The dense pan p95 medians
were 33.4 ms and 16.7 ms in both screens. This finding remains provisional.

The third series timestamped nine pairs per graph size. The CPU thresholds
were fixed before taking the new measurements. The analysis rejected any
pair overlapping two consecutive high-load samples. A high-load sample
means more than 1.5 total background cores or more than 0.75 core from a
single background process. The preflight required eight consecutive quiet
2.5-second samples. Every pair had to have complete load coverage. macOS
`mediaanalysisd` was observed using about one core independently of Chrome
during the dense measurement.

| WebGL workload | Attempted pairs | Qualified pairs |
| -------------- | --------------: | --------------: |
| Small          |               9 |               9 |
| Medium         |               9 |               5 |
| Dense          |               9 |               0 |

The dense target and the medium guardrail count remain open. The control
wait was stopped once the A/B sample count failed qualification. The renderer
trial is archived locally as `dist/performance-hillclimb/h1.patch`, SHA-256
`a9bb680267f8aede8044775488d41603db5c03ab2790c368c62a8122e813c7aa`. The next run should replay that patch on the same SDK baseline
and collect seven qualifying pairs plus an A/A control on an idle machine.

- [Raw A/B measurements](desktop-m1-ab-screen.jsonl)
- [Process load telemetry](desktop-m1-load.jsonl)
- [Pair qualification and available guardrails](desktop-m1-qualification.json)

## Local validation

- Build, Typecheck (54 example projects), lint and format passed.
- The full unit suite passed with 2,665 tests across 207 files after
  canonicalizing the macOS temporary root. The default symlinked `/var` path
  made ten Vite/Rollup fixture cases fail on generated HTML paths.
- The WebGL browser checks passed for Canvas parity, picking, pan buffer
  reuse, export, context recovery and fallback. The isolated renderer
  experiment also passed the curved-edge label reuse regression.
- An isolated offline consumer installed the packed WebGL package with its
  renderer and core dependencies and exercised the public factory.
  The repository-wide artifact check stopped on the Angular peer dependency.
  [Angular and Svelte package gate](https://github.com/kwitosse/graphspotlight/issues/54)

On this Mac, the passing unit invocation was
`TMPDIR="$(realpath "$TMPDIR")" pnpm test --maxWorkers=2 --minWorkers=1`.

## Follow-up

Engine orchestration has its own attribution handoff.
[Engine handoff](engine-handoff.md)
