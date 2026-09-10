import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = path.join(root, 'dist/site')
const docsSource = path.join(root, 'docs')
const docsBuild = path.join(root, 'dist/docs')
const examplesBuild = path.join(root, 'dist/examples')
const revision = process.env.GRAPHORA_REVISION ?? 'local'

if (!/^(local|[a-f0-9]{40})$/.test(revision)) {
  throw new Error('GRAPHORA_REVISION must be local or a full Git commit SHA.')
}

await rm(output, { recursive: true, force: true })
await cp(examplesBuild, output, { recursive: true })
await cp(docsBuild, path.join(output, 'docs'), {
  recursive: true
})
await cp(
  path.join(docsSource, 'api/reference'),
  path.join(output, 'docs/api/reference'),
  { recursive: true }
)
await copyLegacyMarkdown(docsSource)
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
  await writeSourceViewer(destination)
}
await writeFile(path.join(output, 'revision.txt'), `${revision}\n`)
await writeFile(
  path.join(output, 'index.html'),
  '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="description" content="Graphora interactive graph visualization">' +
    '<meta http-equiv="refresh" content="0;url=./gallery/">' +
    '<title>Graphora</title></head><body>' +
    '<a href="./gallery/">Open Graphora</a></body></html>\n'
)

process.stdout.write(`Assembled complete site in ${output}\n`)

async function copyLegacyMarkdown(directory, relative = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryRelative = path.join(relative, entry.name)
    if (
      entryRelative === '.vitepress' ||
      entryRelative === path.join('api', 'reference')
    ) {
      continue
    }

    const source = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      await copyLegacyMarkdown(source, entryRelative)
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      const destination = path.join(output, 'docs', entryRelative)
      await mkdir(path.dirname(destination), { recursive: true })
      await cp(source, destination)
    }
  }
}

async function writeSourceViewer(sourcePath) {
  const source = await readFile(sourcePath, 'utf8')
  const escaped = source
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
  const title = path.basename(sourcePath)
  await writeFile(
    `${sourcePath}.html`,
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      `<title>${title} — Graphora source</title>` +
      '<style>body{margin:0;background:#f4f4f1;color:#0c0c09}' +
      'pre{box-sizing:border-box;min-width:max-content;margin:0;padding:24px;' +
      'font:13px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace}' +
      '</style></head><body>' +
      `<pre><code>${escaped}</code></pre></body></html>\n`
  )
}
