import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { drawDiagram } from './diagram.mts'
import { readPackages } from './workspace.mts'

const { values } = parseArgs({
  options: {
    root: { type: 'string', default: '.' },
    out: { type: 'string', default: 'docs' },
    'skip-private': { type: 'boolean', default: false },
    check: { type: 'boolean', default: false }
  }
})
const packages = readPackages(values.root).filter(
  (item) => !(values['skip-private'] && item.private)
)
const diagram = await drawDiagram(packages)

for (const theme of ['light', 'dark'] as const) {
  const file = join(values.out, `architecture-${theme}.svg`)
  if (!values.check) {
    mkdirSync(values.out, { recursive: true })
    writeFileSync(file, diagram[theme])
    console.log(`${file}: ${packages.length} packages, ${diagram.width}px wide`)
  } else if (
    !existsSync(file) ||
    readFileSync(file, 'utf8') !== diagram[theme]
  ) {
    console.error(
      `${file} is out of date. Run "npm run diagram" and commit it.`
    )
    process.exitCode = 1
  }
}
