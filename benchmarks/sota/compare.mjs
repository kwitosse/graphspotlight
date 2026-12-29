// Compares runs of two versions from the same computer:
//   node compare.mjs base.json[,base2.json] head.json[,head2.json]
// Fails when an exact value gets more than 5 % worse, or a time more than 25 %.
// With several runs per side the best one counts, because other work on the
// computer only ever makes a run slower.
import { readFileSync } from 'node:fs'
import process from 'node:process'

import { format } from './report.mjs'

const LIMITS = { exact: 0.05, measured: 0.25 }
/**
 * Values that may grow by more than that, up to this number, because the growth
 * was worth it. Say why, and remove the line once it is part of the base.
 */
const ACCEPTED = {
  // Map edges follow routes with up to a million points (#760).
  'size · download · graphspotlight · package adapter-maplibre': 58,
  // The automatic layout places nodes more evenly (#750), so right-angled edges
  // find other ways. With fixed nodes every value stays the same, and over all
  // eight graphs about as many values improve as get worse.
  'routing · dag-100 · graphspotlight · joinedLength': 0.12,
  'routing · real-hono-imports · graphspotlight · joinedLength': 1.09,
  'routing · real-hono-imports · graphspotlight · crossings': 2100,
  'routing · real-hono-imports · graphspotlight · bendsPerEdge': 2.93
}
/** Differences below these are noise, whatever their share. */
const SMALLEST = {
  ms: 1.5,
  µs: 20,
  MB: 0.5,
  KB: 1,
  'ms/s': 2,
  '': 0.02,
  edges: 0.02
}

const [base, head] = process.argv.slice(2, 4).map((list) => {
  const best = new Map()
  for (const file of list.split(','))
    for (const metric of JSON.parse(readFileSync(file, 'utf8')).metrics) {
      // Other libraries do not change here, and frames need a real screen.
      if (
        !metric.library.startsWith('graphspotlight') ||
        metric.metric.endsWith('frame p95')
      )
        continue
      const key = [
        metric.area,
        metric.case,
        metric.library,
        metric.metric
      ].join(' · ')
      const other = best.get(key)
      if (!other || metric.value < other.value) best.set(key, metric)
    }
  return best
})

const worse = []
const better = []
const accepted = []
for (const [key, { value, unit, exact }] of head) {
  const before = base.get(key)?.value
  if (before === undefined) continue
  const difference = value - before
  if (Math.abs(difference) <= SMALLEST[unit]) continue
  if (difference > 0 && value <= ACCEPTED[key]) {
    accepted.push([key, before, value, unit, difference / before])
    continue
  }
  const share = before === 0 ? Infinity : difference / before
  if (share > LIMITS[exact ? 'exact' : 'measured'])
    worse.push([key, before, value, unit, share])
  else if (share < -LIMITS[exact ? 'exact' : 'measured'])
    better.push([key, before, value, unit, share])
}
const missing = [...base.keys()].filter((key) => !head.has(key))

const table = (rows) =>
  rows
    .map(
      ([key, before, after, unit, share]) =>
        `| ${key} | ${format(before)} ${unit} | ${format(after)} ${unit} | ${share === Infinity ? 'new' : `${Math.round(share * 100)} %`} |`
    )
    .join('\n')
const HEAD =
  '| Measurement | Before | After | Change |\n| --- | ---: | ---: | ---: |\n'
process.stdout.write(
  `## Benchmarks\n\nCompared ${head.size} values.\n\n` +
    `### Worse: ${worse.length}\n\n${worse.length ? HEAD + table(worse) : ''}\n\n` +
    `### Better: ${better.length}\n\n${better.length ? HEAD + table(better) : ''}\n` +
    (accepted.length ? `\n### Accepted\n\n${HEAD + table(accepted)}\n` : '') +
    (missing.length ? `\n### Missing\n\n${missing.join('\n')}\n` : '')
)
if (worse.length > 0 || missing.length > 0) process.exitCode = 1
