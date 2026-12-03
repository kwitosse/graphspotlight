// Prints Markdown tables from run.mjs JSONL: median [min–max] per cell.
// Usage: node summarize.mjs results.jsonl [more.jsonl ...]
import { readFileSync } from 'node:fs'
import process from 'node:process'

const METRICS = [
  ['parseMs', 'Parse'],
  ['validateMs', 'Validate'],
  ['normalizeDerivedMs', 'Normalize'],
  ['convertMs', 'Convert'],
  ['importMs', 'Import'],
  ['engineCreateMs', 'Engine create'],
  ['mountMs', 'Mount'],
  ['layoutTotalMs', 'Layout total'],
  ['requestPostMessageMs', 'Request replay, synchronous postMessage'],
  ['requestReplayRoundTripMs', 'Request replay + acknowledgement (round trip)'],
  ['resultReplayRoundTripMs', 'Command + result replay (round trip)'],
  ['requestTransferMs', 'Legacy request estimate (cross-clock, unreliable)'],
  ['resultTransferMs', 'Legacy result estimate (cross-clock, unreliable)'],
  ['layoutWorkerDerivedMs', 'Legacy compute estimate (unreliable)'],
  ['applyMs', 'Apply'],
  ['firstDrawBoundaryMs', 'First draw'],
  ['timeToFirstDrawMs', 'Time to first draw'],
  ['panBoundaryMs', 'Pan, two-frame boundary'],
  ['panFirstRenderMs', 'Pan, first library render'],
  ['panSettledMs', 'Pan, last render (settled)'],
  ['panRenders', 'Pan, render count'],
  ['zoomBoundaryMs', 'Zoom, two-frame boundary'],
  ['zoomFirstRenderMs', 'Zoom, first library render'],
  ['zoomSettledMs', 'Zoom, last render (settled)'],
  ['zoomRenders', 'Zoom, render count'],
  ['pickHitMs', 'Pick hit'],
  ['pickCornerMs', 'Pick corner'],
  ['disposeMs', 'Dispose'],
  ['liveHeapDeltaMiB', 'Live heap Δ MiB'],
  ['retainedHeapAfterDisposeMiB', 'Retained after dispose MiB']
]

const records = process.argv.slice(2).flatMap((file) =>
  readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
)
const summaries = records.filter((record) => record.type === 'summary')
const hashChecks = new Map(
  records
    .filter((record) => record.type === 'hash-check')
    .map((record) => [record.key, record])
)
const keys = [...new Set(summaries.map((summary) => summary.key))]

for (const key of keys) {
  const cells = summaries.filter((summary) => summary.key === key)
  const libraries = cells.map((cell) => cell.library)
  const hash = hashChecks.get(key)
  const sha = cells.find((cell) => cell.fixture)?.fixture
  process.stdout.write(
    `\n#### ${key}${cells.some((cell) => cell.stress) ? ' (stress)' : ''}\n\n`
  )
  if (sha)
    process.stdout.write(
      `Fixture ${sha.nodeCount} nodes / ${sha.edgeCount} edges, ${sha.bytes} bytes, sha256 \`${sha.sha256.slice(0, 16)}…\`` +
        `${hash ? (hash.consistent ? ', identical for all libraries' : ', HASH MISMATCH') : ''}.\n\n`
    )
  process.stdout.write(
    `| Metric (ms unless noted) | ${libraries.join(' | ')} |\n`
  )
  process.stdout.write(`| --- |${libraries.map(() => ' --- |').join('')}\n`)
  process.stdout.write(
    `| Status (n) | ${cells
      .map((cell) =>
        cell.status === 'measured'
          ? `measured (${cell.measuredSamples})`
          : cell.status
      )
      .join(' | ')} |\n`
  )
  for (const [metric, label] of METRICS) {
    const values = cells.map((cell) => format(cell, metric))
    if (values.every((value) => value === '–')) continue
    process.stdout.write(`| ${label} | ${values.join(' | ')} |\n`)
  }
}

function format(cell, metric) {
  const statistic = cell.statistics?.[metric]
  if (statistic === undefined) {
    const unavailable = cell.unavailable?.find(
      (entry) => entry.metric === metric
    )
    return unavailable ? 'n/a' : '–'
  }
  if (statistic.n === 1) return `${statistic.median}`
  return `${statistic.median} [${statistic.min}–${statistic.max}]`
}
