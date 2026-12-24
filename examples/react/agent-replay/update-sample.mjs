// Writes src/sample.json, the run that plays when the page opens.
// Run it from the repository root with a session file, followed by the files
// of its subagents:
//   node examples/react/agent-replay/update-sample.mjs session.jsonl agent-1.jsonl
// Add --recorded only for a real, unchanged recording. Read the result before
// you commit it: it holds the prompts, commands and file contents of the run.
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'

const args = process.argv.slice(2)
const recorded = args.includes('--recorded')
const paths = args.filter((arg) => !arg.startsWith('--'))
if (paths.length === 0) throw new Error('Name at least one session file.')

const source = new URL('./src/', import.meta.url)
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('session.ts', source))],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false
})
const { readSession } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
)
const texts = await Promise.all(paths.map((path) => readFile(path, 'utf8')))
const run = readSession(texts)

// The page needs no path outside the project, and nobody should see one.
const folders = new Set(
  texts.flatMap((text) =>
    [...text.matchAll(/"cwd":"([^"]+)"/g)].map((match) => match[1])
  )
)
let json = JSON.stringify({ recorded, ...run }, null, 2)
for (const folder of folders)
  json = json.replaceAll(`${folder}/`, '').replaceAll(folder, '.')
const left = json.match(/\/(?:home|Users|root|tmp)\/[^\s"\\]*/g)
if (left) throw new Error(`Remove these paths first: ${[...new Set(left)]}`)
await writeFile(new URL('sample.json', source), `${json}\n`)
console.log(`${run.steps.length} steps, ${run.agents.length} agents`)
