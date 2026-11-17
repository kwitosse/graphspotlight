import { writeFile } from 'node:fs/promises'
import process from 'node:process'
import { performance } from 'node:perf_hooks'
import {
  createEdgeBundles,
  createEdgeBundlingRenderer
} from '../packages/renderer/dist/index.js'
import { createBundlingFixture } from '../examples/shared/edge-bundling-fixture.ts'

const samples = []
for (const count of [1000, 5000]) {
  const { snapshot } = createBundlingFixture(count, 3)
  const raw = { individualMs: [], defaultBudgetMs: [], coldMs: [], warmMs: [] }
  const base = {
    mount() {},
    unmount() {},
    resize() {},
    render() {},
    pick() {
      return null
    }
  }
  const adapter = createEdgeBundlingRenderer(base, {
    enabled: true,
    maxEdges: 15000
  })
  let report, defaultReport
  for (let run = 0; run < 7; run++) {
    let start = performance.now()
    createEdgeBundles(snapshot, { enabled: false })
    raw.individualMs.push(performance.now() - start)
    start = performance.now()
    defaultReport = createEdgeBundles(snapshot, { enabled: true }).report
    raw.defaultBudgetMs.push(performance.now() - start)
    start = performance.now()
    report = createEdgeBundles(snapshot, {
      enabled: true,
      maxEdges: 15000
    }).report
    raw.coldMs.push(performance.now() - start)
    adapter.render(snapshot)
    start = performance.now()
    adapter.render(snapshot)
    raw.warmMs.push(performance.now() - start)
  }
  adapter.destroy()
  samples.push({
    nodes: count,
    edges: snapshot.edges.length,
    defaultBudget: {
      maxEdges: 5000,
      status: defaultReport.status,
      fallbackReason: defaultReport.fallbackReason
    },
    explicitBudget: 15000,
    bundles: report.bundles.length,
    bundledEdges: report.bundles.reduce(
      (sum, bundle) => sum + bundle.edges.length,
      0
    ),
    metrics: report.metrics,
    raw
  })
}
const result = {
  runtime: process.version,
  platform: process.platform,
  architecture: process.arch,
  method:
    'Seven sequential raw samples; individual=disabled presentation overhead; defaultBudget=enabled with default 5k edge budget; cold=pure derivation with explicit 15k edge opt-in; warm=prepared snapshot adapter cache with that opt-in. Length metrics are CSS-pixel polyline estimates, not measured readability, FPS or pixel coverage.',
  samples
}
const text = JSON.stringify(result, null, 2) + '\n'
if (process.argv[2]) await writeFile(process.argv[2], text)
process.stdout.write(text)
