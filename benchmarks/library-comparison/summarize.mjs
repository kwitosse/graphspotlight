// Prints Markdown tables. Usage: node summarize.mjs results.jsonl [...]
import { readFileSync } from 'node:fs'
import process from 'node:process'

import { median, range } from './stats.mjs'

const records = process.argv.slice(2).flatMap((file) =>
  readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
)
const environments = records.filter((record) => record.type === 'environment')
const samples = records.filter(
  (record) => record.type === 'sample' && record.round >= 0
)
const libraries = [...new Set(samples.map((sample) => sample.library))]
const sizes = [...new Set(samples.map((sample) => sample.nodes))].sort(
  (a, b) => a - b
)

/** Camera updates that reached the screen, at most one per frame. */
const updates = (stats) =>
  Math.min(stats.fps, stats.redrawsPerSecond ?? Infinity)
const metrics = [
  ['First image, ms (lower is better)', (s) => s.firstImageMs, 0, 'low'],
  ['Pan, updates per second', (s) => updates(s.drag), 0, 'high'],
  ['Pan, longest frame in ms', (s) => s.drag.longestFrameMs, 0, 'low'],
  ['Zoom, updates per second', (s) => updates(s.zoom), 0, 'high'],
  ['Zoom, longest frame in ms', (s) => s.zoom.longestFrameMs, 0, 'low'],
  ['Wheel, updates per second', (s) => updates(s.wheel), 0, 'high'],
  [
    'Pan, frames presented per second',
    (s) => s.drag.trace && (s.drag.trace.presented / s.drag.durationMs) * 1000,
    0,
    'high'
  ]
]

const print = (line = '') => process.stdout.write(`${line}\n`)
for (const environment of environments) {
  print(
    `${environment.date}: ${environment.cpu}, ${environment.gpu}, ` +
      `Chrome ${environment.browser}, ${environment.options.dpr}x pixels`
  )
  const { versions } = environment
  print(
    `\nVersions: GraphSpotlight ${versions['@graphspotlight/react']}, ` +
      `React Flow ${versions['@xyflow/react']}, ` +
      `Cytoscape.js ${versions.cytoscape}, Sigma.js ${versions.sigma}, ` +
      `React ${versions.react}`
  )
  if (environment.softwareRendering)
    print('\n**No GPU here. These timings say nothing about real devices.**')
}
for (const [title, read, digits, better] of metrics) {
  const rows = libraries.map((library) => ({
    library,
    cells: sizes.map((nodes) => {
      const own = samples.filter(
        (sample) => sample.library === library && sample.nodes === nodes
      )
      const values = own
        .filter((sample) => sample.status === 'measured')
        .map(read)
        .filter(Number.isFinite)
      const failed = own.find((sample) => sample.status !== 'measured')
      return { values, status: failed?.status ?? (own.length ? '' : 'skipped') }
    })
  }))
  if (rows.every((row) => row.cells.every((cell) => !cell.values.length)))
    continue
  // A blank page has no redraws. It only shows the ceiling.
  const best = sizes.map((_, column) => {
    const medians = rows
      .filter((row) => row.library !== 'blank')
      .map((row) => median(row.cells[column].values))
      .filter(Number.isFinite)
    return better === 'low' ? Math.min(...medians) : Math.max(...medians)
  })
  print(`\n### ${title}\n`)
  print(`| Library | ${sizes.map((nodes) => `${nodes} nodes`).join(' | ')} |`)
  print(`| --- |${sizes.map(() => ' ---: |').join('')}`)
  for (const { library, cells } of rows)
    print(
      `| ${library} | ${cells
        .map(({ values, status }, column) => {
          if (values.length === 0) return status || '–'
          const middle = median(values)
          const { min, max } = range(values)
          const text = middle.toFixed(digits)
          return (
            (library !== 'blank' && middle === best[column]
              ? `**${text}**`
              : text) +
            ` (${min.toFixed(digits)}–${max.toFixed(digits)})` +
            (status ? `, ${status}` : '')
          )
        })
        .join(' | ')} |`
    )
}
