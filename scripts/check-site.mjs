import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

// The same checks run against the exact local artifact and the public HTTPS site.
const output = fileURLToPath(new URL('../dist/site/', import.meta.url))
const remote = process.argv[2]
const base = new URL(remote ?? 'https://artifact.invalid/')
if (!base.pathname.endsWith('/')) base.pathname += '/'
const checked = new Set()

async function read(relative) {
  const url = new URL(relative, base)
  assert.equal(url.origin, base.origin)
  assert.ok(
    url.pathname.startsWith(base.pathname),
    `Escaping site: ${relative}`
  )
  if (remote) {
    const response = await globalThis.fetch(url, {
      signal: globalThis.AbortSignal.timeout(15000)
    })
    assert.equal(response.status, 200, `HTTP failure: ${url}`)
    return response.text()
  }
  const filename = path.join(output, url.pathname.slice(base.pathname.length))
  assert.ok((await stat(filename)).isFile(), `Missing file: ${relative}`)
  return readFile(filename, 'utf8')
}

async function checkHtml(relative) {
  const html = await read(relative)
  assert.match(html, /<!doctype html>/i)
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const target = match[1]
    if (target.startsWith('#') || /^(https?:|data:|mailto:)/.test(target))
      continue
    const url = new URL(target, new URL(relative, base))
    url.hash = ''
    if (url.pathname.endsWith('/')) url.pathname += 'index.html'
    if (!checked.has(url.href)) {
      checked.add(url.href)
      await read(url.href)
    }
  }
}

await checkHtml('index.html')
await checkHtml('gallery/index.html')
const manifest = JSON.parse(await read('manifest.json'))
for (const example of manifest.examples) {
  await checkHtml(new URL(example.previewPath, new URL('gallery/', base)).href)
  await read(`source/${example.sourcePath}`)
}
for (const name of [
  'graph-data',
  'engine-lifecycle',
  'rendering-and-layouts',
  'react'
]) {
  await read(`docs/concepts/${name}.md`)
}
await checkHtml('docs/api/reference/index.html')
const revision = (await read('revision.txt')).trim()
assert.match(revision, /^(local|[a-f0-9]{40})$/)
if (process.env.GRAPHORA_REVISION) {
  assert.equal(
    revision,
    process.env.GRAPHORA_REVISION,
    'Wrong deployed revision'
  )
}
process.stdout.write(
  `Site verified: root, gallery, ${manifest.examples.length} previews, assets, sources, docs; revision ${revision}\n`
)
