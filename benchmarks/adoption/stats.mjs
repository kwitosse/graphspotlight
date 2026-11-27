/**
 * Pure summary helpers shared by run.mjs, summarize.mjs and the unit test.
 * p95 is deliberately withheld below MIN_P95_SAMPLES measured samples.
 */
export const MIN_P95_SAMPLES = 20

export function summarizeValues(values) {
  const sorted = values
    .filter((value) => typeof value === 'number' && Number.isFinite(value))
    .sort((a, b) => a - b)
  if (sorted.length === 0) return undefined
  const median = quantile(sorted, 0.5)
  const min = sorted[0]
  const max = sorted.at(-1)
  return {
    n: sorted.length,
    median: round(median),
    min: round(min),
    max: round(max),
    spreadRatio: median > 0 ? round((max - min) / median) : 0,
    p95: sorted.length >= MIN_P95_SAMPLES ? round(quantile(sorted, 0.95)) : null
  }
}

/** Linear-interpolated quantile over an ascending array. */
export function quantile(sorted, q) {
  if (sorted.length === 1) return sorted[0]
  const position = (sorted.length - 1) * q
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  const weight = position - lower
  return sorted[lower] * (1 - weight) + sorted[upper] * weight
}

/** Summaries for every numeric metric present in any measured sample. */
export function summarizeSamples(samples) {
  const metrics = new Set()
  for (const sample of samples)
    for (const [name, value] of Object.entries(sample))
      if (typeof value === 'number') metrics.add(name)
  return Object.fromEntries(
    [...metrics]
      .sort()
      .map((name) => [
        name,
        summarizeValues(samples.map((sample) => sample[name]))
      ])
  )
}

export function round(value) {
  return Math.round(value * 100) / 100
}

export function scenarioKey(scenario) {
  return [
    scenario.layout,
    scenario.shape,
    scenario.nodes,
    scenario.density
  ].join('/')
}
