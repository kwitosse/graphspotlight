import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const [directory, ...phases] = process.argv.slice(2)
assert.ok(directory && phases.length, 'Usage: summarize.mjs OUTPUT PHASE ...')

const read = async (phase) =>
  JSON.parse(
    await readFile(path.join(directory, phase, 'results.json'), 'utf8')
  )

function median(values) {
  if (!values.length) return null
  const sorted = values.toSorted((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

function total(samples, extract) {
  return samples
    .flatMap(({ turns }) => turns)
    .reduce((sum, turn) => sum + extract(turn), 0)
}

function count(samples) {
  return {
    passed: samples.filter(({ status }) => status === 'passed').length,
    samples: samples.length,
    shellCalls: total(samples, ({ commands }) => commands.length),
    inputTokens: total(samples, ({ usage }) => usage?.input_tokens ?? 0),
    cachedInputTokens: total(
      samples,
      ({ usage }) => usage?.cached_input_tokens ?? 0
    ),
    outputTokens: total(samples, ({ usage }) => usage?.output_tokens ?? 0),
    linesToReviewForQuestions: total(
      samples,
      ({ questions }) => questions.length
    )
  }
}

const baseline = await read('baseline')
const comparison = []
for (const phase of phases) {
  const trial = await read(phase)
  for (const key of [
    'revision',
    'model',
    'version',
    'effort',
    'node',
    'fixtureSha256',
    'prompts',
    'provenance'
  ]) {
    assert.deepEqual(
      trial[key],
      baseline[key],
      'Mismatched ' + key + ' in ' + phase
    )
  }
  const control = new Map(
    baseline.results.map((result) => [result.key, result])
  )
  const pairs = trial.results.map((sample) => {
    assert.ok(control.has(sample.key), 'No baseline for ' + sample.key)
    return [control.get(sample.key), sample]
  })
  assert.ok(pairs.length > 0, 'No samples for ' + phase)
  const before = count(pairs.map(([sample]) => sample))
  const after = count(trial.results)
  const comparable = pairs.filter(
    ([left, right]) =>
      left.status === 'passed' &&
      right.status === 'passed' &&
      left.firstCheckMs !== null &&
      right.firstCheckMs !== null
  )
  const beforeMs = median(comparable.map(([sample]) => sample.firstCheckMs))
  const afterMs = median(comparable.map(([, sample]) => sample.firstCheckMs))
  const successDeltaPoints =
    (100 * (after.passed - before.passed)) / pairs.length
  const medianReductionPercent =
    beforeMs === null ? null : (100 * (beforeMs - afterMs)) / beforeMs
  const regressions = pairs
    .filter(
      ([left, right]) => left.status === 'passed' && right.status !== 'passed'
    )
    .map(([sample]) => sample.key)
  comparison.push({
    phase,
    before,
    after,
    successDeltaPoints,
    firstCheckPairs: comparable.length,
    beforeMs,
    afterMs,
    medianReductionPercent,
    regressions
  })
}
process.stdout.write(JSON.stringify(comparison, null, 2) + '\n')
