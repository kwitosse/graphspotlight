import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import process from 'node:process'

export const PRIMITIVE_REGRESSION_METRICS = [
  'firstRenderMs',
  'panRenderBoundaryMs',
  'zoomRenderBoundaryMs'
]
export function combinedTargetLimits(nodeCount, detail) {
  if (!['off', 'auto'].includes(detail))
    throw new Error('Unknown combined target policy.')
  return {
    ...(detail === 'auto'
      ? {
          rendererCallMs: nodeCount <= 180 ? 50 : 100,
          panBoundaryMs: nodeCount <= 180 ? 100 : 200,
          zoomBoundaryMs: nodeCount <= 180 ? 100 : 200
        }
      : {}),
    fiveNodePicksMs: 20,
    fiveMissPicksMs: 20,
    incrementalComputeMs: 300
  }
}
const stable = (value) => JSON.stringify(value)
const plain = (record) => record.record ?? record
export function comparePrimitiveEvidence(baselineInput, currentInput) {
  const baseline = plain(baselineInput),
    current = plain(currentInput)
  for (const input of [baselineInput, currentInput]) {
    const value = plain(input)
    if (
      typeof value.environment?.sourceRevision !== 'string' ||
      !value.environment.sourceRevision ||
      value.environment.sourceDirty !== false
    )
      throw new Error('Primitive comparison requires clean source revisions.')
    if (
      input.artifact &&
      (input.artifact.sourceRevision !== value.environment.sourceRevision ||
        input.artifact.sourceDirty !== false ||
        typeof input.artifact.sha256 !== 'string' ||
        input.artifact.sha256.length !== 64)
    )
      throw new Error(
        'Primitive artifact provenance does not match its source record.'
      )
  }
  for (const key of [
    'fixture',
    'layoutMode',
    'workload',
    'displayDetail',
    'labeled',
    'labelWorkload'
  ])
    if (stable(baseline[key]) !== stable(current[key]))
      throw new Error(`Primitive workloads differ: ${key}`)
  if (
    stable(baselineInput.artifact?.harnessSources) !==
    stable(currentInput.artifact?.harnessSources)
  )
    throw new Error('Primitive fixture/harness source hashes differ.')
  for (const key of [
    'node',
    'browser',
    'os',
    'architecture',
    'cpu',
    'viewport',
    'headless',
    'runs'
  ])
    if (
      stable(baseline.environment?.[key]) !== stable(current.environment?.[key])
    )
      throw new Error(`Primitive environments differ: ${key}`)
  if (baseline.environment?.sourceDirty || current.environment?.sourceDirty)
    throw new Error('Primitive comparison requires clean source revisions.')
  const comparisons = PRIMITIVE_REGRESSION_METRICS.map((metric) => {
    const before = baseline.statistics?.[metric],
      after = current.statistics?.[metric]
    for (const statistics of [before, after])
      if (
        !statistics ||
        !Number.isFinite(statistics.medianMs) ||
        statistics.medianMs <= 0 ||
        !Number.isFinite(statistics.minMs) ||
        !Number.isFinite(statistics.maxMs) ||
        statistics.minMs < 0 ||
        statistics.minMs > statistics.medianMs ||
        statistics.maxMs < statistics.medianMs
      )
        throw new Error(`Invalid primitive metric: ${metric}`)
    const ratio = after.medianMs / before.medianMs
    const noisy = [before, after].some(
      (value) => (value.maxMs - value.minMs) / value.medianMs > 0.5
    )
    return {
      metric,
      baseline: before,
      current: after,
      ratio,
      regressionPercent: (ratio - 1) * 100,
      withinOriginalBudget: ratio <= 1.2,
      needsRepeat: ratio > 1.2 || noisy
    }
  })
  return {
    kind: 'primitive-comparison',
    baselineRevision: baseline.environment.sourceRevision,
    currentRevision: current.environment.sourceRevision,
    fixture: baseline.fixture,
    comparisons,
    withinOriginalBudget: comparisons.every(
      (value) => value.withinOriginalBudget
    ),
    needsRepeat: comparisons.some((value) => value.needsRepeat),
    limitations:
      'Local paired targets; no hosted CI timing gate, FPS or supported-size guarantee.'
  }
}
function indexPrimitiveFixtures(records, side) {
  if (records.length === 0)
    throw new Error(`The ${side} report contains no primitive scenarios.`)
  const fixtures = new Map()
  for (const [index, input] of records.entries()) {
    const fixture = input && plain(input).fixture
    if (
      !fixture ||
      typeof fixture !== 'object' ||
      Array.isArray(fixture) ||
      Object.keys(fixture).length === 0 ||
      (input.kind !== undefined && input.kind !== 'primitive')
    )
      throw new Error(`Invalid ${side} primitive scenario at row ${index + 1}.`)
    const key = stable(fixture)
    if (fixtures.has(key))
      throw new Error(`Duplicate ${side} primitive scenario: ${key}`)
    fixtures.set(key, input)
  }
  return fixtures
}
export function comparePrimitiveReports(baseline, current) {
  const before = indexPrimitiveFixtures(baseline, 'baseline')
  const after = indexPrimitiveFixtures(current, 'current')
  for (const key of before.keys()) {
    if (!after.has(key))
      throw new Error(`Missing current primitive scenario: ${key}`)
  }
  for (const key of after.keys()) {
    if (!before.has(key))
      throw new Error(`Unexpected current primitive scenario: ${key}`)
  }
  return Array.from(before, ([key, evidence]) =>
    comparePrimitiveEvidence(evidence, after.get(key))
  )
}

export function summarizeQualitySamples(samples) {
  if (!Array.isArray(samples) || samples.length === 0)
    throw new Error('At least one quality sample is required.')
  const keys = Object.keys(samples[0])
  if (
    keys.length === 0 ||
    samples.some(
      (sample) =>
        stable(Object.keys(sample).sort()) !== stable([...keys].sort())
    )
  )
    throw new Error('Quality sample metric keys must match.')
  return Object.fromEntries(
    keys.map((key) => {
      const values = samples.map((sample) => sample[key])
      if (
        values.some(
          (value) =>
            typeof value !== 'number' || !Number.isFinite(value) || value < 0
        )
      )
        throw new Error(`Invalid quality sample: ${key}`)
      values.sort((a, b) => a - b)
      const middle = Math.floor(values.length / 2),
        median =
          values.length % 2
            ? values[middle]
            : (values[middle - 1] + values[middle]) / 2
      return [
        key,
        {
          min: values[0],
          median,
          max: values.at(-1),
          samples: samples.map((sample) => sample[key])
        }
      ]
    })
  )
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [baselineFile, currentFile] = process.argv.slice(2)
  if (!baselineFile || !currentFile)
    throw new Error(
      'Usage: node scripts/quality-comparison.mjs baseline.jsonl current.jsonl'
    )
  const read = (file) => {
    const contents = readFileSync(file, 'utf8').trim()
    return contents ? contents.split('\n').map((line) => JSON.parse(line)) : []
  }
  const comparisons = comparePrimitiveReports(
    read(baselineFile),
    read(currentFile)
  )
  for (const comparison of comparisons)
    process.stdout.write(`${JSON.stringify(comparison)}\n`)
}
