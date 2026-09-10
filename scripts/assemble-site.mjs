import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = path.join(root, 'dist/site')
const revision = process.env.GRAPHORA_REVISION ?? 'local'

if (!/^(local|[a-f0-9]{40})$/.test(revision)) {
  throw new Error('GRAPHORA_REVISION must be local or a full Git commit SHA.')
}

await rm(output, { recursive: true, force: true })
await cp(path.join(root, 'dist/examples'), output, { recursive: true })
await cp(path.join(root, 'docs'), path.join(output, 'docs'), {
  recursive: true
})
const manifest = JSON.parse(
  await readFile(path.join(root, 'examples/manifest.json'), 'utf8')
)
await writeFile(
  path.join(output, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
)
for (const example of manifest.examples) {
  const destination = path.join(output, 'source', example.sourcePath)
  await mkdir(path.dirname(destination), { recursive: true })
  await cp(path.join(root, example.sourcePath), destination)
}
await writeFile(path.join(output, 'revision.txt'), `${revision}\n`)
await writeFile(
  path.join(output, 'index.html'),
  '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="refresh" content="0;url=./gallery/">' +
    '<title>Graphora</title></head><body>' +
    '<a href="./gallery/">Open the Graphora demo</a></body></html>\n'
)

process.stdout.write(`Assembled complete site in ${output}\n`)
