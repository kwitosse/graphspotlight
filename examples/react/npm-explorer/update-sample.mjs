// Writes src/sample.json, the tree that is shown before anyone searches.
// Run it from the repository root: node examples/react/npm-explorer/update-sample.mjs
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'

const source = new URL('./src/', import.meta.url)
const { outputFiles } = await build({
  stdin: {
    contents: "export * from './registry'\nexport * from './resolve'",
    resolveDir: fileURLToPath(source)
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false
})
const { createRegistry, resolveTree } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
)
const tree = await resolveTree(createRegistry(), 'create-react-app', 'latest')
await writeFile(
  new URL('sample.json', source),
  `${JSON.stringify(
    { date: new Date().toISOString().slice(0, 10), ...tree },
    null,
    2
  )}\n`
)
console.log(`${tree.root}: ${tree.packages.length} packages`)
