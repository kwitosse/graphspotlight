---
search: false
---

# Evaluate graph quality and performance

Use the [combined quality example](/performance/combined-quality/index.html) to
inspect layout, rendering, and interaction on one repeatable synthetic graph.
Try both detail modes with the same graph and viewport. Check whether selecting
a node and tracing a relationship still work after fitting or moving the graph.

When comparing changes, record the exact source revision, browser, viewport,
graph size, and settings. Compare matching configurations, repeat runs, and
report medians alongside the sample range. Keep time to render distinct from
interaction measurements. A faster synthetic run does not establish a
performance guarantee for an application or a different device.

After building, run
`node scripts/library-hot-path-benchmark.mjs --filter render --runs 7 --json /tmp/graphspotlight-render.json`
to record the headless rendering workloads. Keep the sampled order, warm-up
count, fixture script and package build hashes, and any failed repetitions with
the result. These engine and scene timings complement the real Chromium
workload from `pnpm perf:manual`. Compare Off and Auto as separate workloads.

The standalone repository does not publish research archives. Its reproducible
checks and package verification are described in the
[release guide](./releases.md).
