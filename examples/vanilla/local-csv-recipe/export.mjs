import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { exportCsvSelection } from './csv-export.ts'

const [scope = 'visible', directory = 'export', ...extra] =
  process.argv.slice(2)
if (!['visible', 'source'].includes(scope) || extra.length)
  throw new Error('Usage: node export.mjs [visible|source] [new-directory]')

const result = exportCsvSelection(scope, true, { spreadsheetSafe: true })
if (!result.ok)
  throw new Error(result.issues.map((issue) => issue.message).join('\n'))

await mkdir(directory)
for (const name of ['nodes', 'edges'])
  await writeFile(path.join(directory, name + '.csv'), result[name].text)
process.stdout.write(
  `Reimported ${result.graph.nodes.length} nodes and ${result.graph.edges.length} edges. Saved both tables to ${directory}.\n`
)
