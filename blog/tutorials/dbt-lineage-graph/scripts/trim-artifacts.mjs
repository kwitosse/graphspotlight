import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'

const target = process.argv[2] ?? 'target'
function trim(file, change) {
  const input = JSON.parse(readFileSync(`${target}/${file}`, 'utf8'))
  const output = JSON.stringify(change(input), null, 1)
  writeFileSync(`src/data/${file}`, output + '\n')
}
const pick = (resources) => {
  const entries = Object.entries(resources).map(([id, resource]) => {
    const { name, resource_type, attached_node } = resource
    return [id, { name, resource_type, attached_node }]
  })
  return Object.fromEntries(entries)
}

trim('manifest.json', ({ nodes, sources, exposures, parent_map }) => ({
  nodes: pick(nodes),
  sources: pick(sources),
  exposures: pick(exposures),
  parent_map
}))
trim('run_results.json', ({ args, results }) => {
  if (args.which !== 'build')
    throw new Error(`The last command was "dbt ${args.which}". Run dbt build.`)
  return {
    results: results.map(({ unique_id, status, execution_time }) => {
      return { unique_id, status, execution_time }
    })
  }
})
