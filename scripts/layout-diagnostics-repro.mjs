// Run after `pnpm exec tsc -b packages/layouts` from graph-library.
import { log } from 'node:console'
import { diagnoseLayout } from '../packages/layouts/dist/index.js'

// A fixed API and a newly inserted service overlap in measured world space.
// Keeping both pins and separating these bodies cannot hold simultaneously.
const provenance = {
  graphVersion: 3,
  styleRevision: 'service-cards',
  metricsRevision: 1
}
const positions = [
  { id: 'fixed-api', key: 'string:fixed-api', position: { x: 0, y: 0 } },
  { id: 'new-service', key: 'string:new-service', position: { x: 5, y: 0 } }
]
const report = diagnoseLayout(
  {
    expectedProvenance: provenance,
    positions,
    baseline: positions,
    hardPinKeys: positions.map((node) => node.key),
    unchangedKeys: [],
    geometry: {
      units: 'world',
      provenance,
      nodes: positions.map((node) => ({
        id: node.id,
        key: node.key,
        size: { width: 10, height: 10 },
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      })),
      labels: []
    }
  },
  { maxItems: 16, maxChecks: 16, maxExamples: 4 }
)
log(JSON.stringify(report, null, 2))
if (
  report.pins.status !== 'satisfied' ||
  report.overlaps.status !== 'conflicting' ||
  report.overlaps.area !== 50
) {
  throw new Error(
    'Expected preserved pins and one measured rectangle conflict.'
  )
}
