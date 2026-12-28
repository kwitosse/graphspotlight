import { mkdir, readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'

import { createMail, drawJobs } from './mail.mjs'

const [font] = process.argv.slice(2)
const { svg, png } = await drawJobs(
  font ? [{ data: await readFile(font) }] : []
)

await mkdir('out', { recursive: true })
await writeFile('out/graph.svg', svg.svg)
await writeFile('out/graph.png', png.data)
await writeFile('out/report.eml', createMail(png))
process.stdout.write('Wrote graph.svg, graph.png and report.eml into out.\n')
