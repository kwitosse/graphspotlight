import { qualityAreas, qualityIndex } from './metrics.mjs'

const isOwn = (library) => library.startsWith('graphspotlight')

export const format = (value) => {
  if (value === undefined) return ''
  if (value === 0) return '0'
  if (Math.abs(value) >= 1000) return Math.round(value).toLocaleString('en-US')
  return String(Number(value.toPrecision(3)))
}

/** One table per area: a row per case and metric, a column per library. */
export function writeReport({ environment, metrics, records }) {
  const lines = [
    '# Benchmark report',
    '',
    `${environment.date.slice(0, 10)}, commit ${environment.commit.slice(0, 8)}, ` +
      `Node.js ${environment.node}, ${environment.cpu}, ${environment.cores} cores, ` +
      `${environment.os}${environment.quick ? ', quick run' : ''}.`,
    '',
    'Lower is better everywhere. Times are medians. "script" is JavaScript time',
    'per frame, which does not depend on the graphics card. "frame p95" does.',
    ''
  ]
  const indexed = qualityAreas.flatMap((area) => {
    const own = [
      ...new Set(
        metrics.filter((m) => m.area === area).map(({ library }) => library)
      )
    ]
    return own.flatMap((library) => {
      const index = qualityIndex(metrics, area, library, isOwn)
      return index === null ? [] : [[area, library, index]]
    })
  })
  if (indexed.length > 0) {
    lines.push(
      '## Layout quality index',
      '',
      'Against the best other library in each single metric. 1 means as good as',
      'all of them at once.',
      '',
      '| Family | Library | Index |',
      '| --- | --- | ---: |',
      ...indexed.map(
        ([area, library, index]) =>
          `| ${area.replace('layout-', '')} | ${library} | ${format(index)} |`
      ),
      ''
    )
  }
  for (const area of new Set(metrics.map((metric) => metric.area))) {
    const rows = metrics.filter((metric) => metric.area === area)
    const libraries = [...new Set(rows.map(({ library }) => library))]
    lines.push(
      `## ${area}`,
      '',
      `| Case | Metric | ${libraries.join(' | ')} |`,
      `| --- | --- | ${libraries.map(() => '---:').join(' | ')} |`
    )
    const seen = new Set()
    for (const { case: name, metric, unit } of rows) {
      const key = `${name}|${metric}`
      if (seen.has(key)) continue
      seen.add(key)
      const cells = libraries.map((library) =>
        format(
          rows.find(
            (row) =>
              row.case === name &&
              row.metric === metric &&
              row.library === library
          )?.value
        )
      )
      lines.push(
        `| ${name} | ${metric}${unit ? ` (${unit})` : ''} | ${cells.join(' | ')} |`
      )
    }
    lines.push('')
  }
  const failed = records.filter(({ error }) => error)
  if (failed.length > 0)
    lines.push(
      '## Not measured',
      '',
      ...failed.map(
        ({ area, name, options, error }) =>
          `- ${area} ${name} ${options.library ?? ''}: ${error.split('\n')[0]}`
      ),
      ''
    )
  return lines.join('\n')
}
