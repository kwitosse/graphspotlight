import assert from 'node:assert/strict'
import { log } from 'node:console'
import { readFile } from 'node:fs/promises'
import { register } from 'node:module'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { compile } from 'svelte/compiler'
import { render } from 'svelte/server'

register('./svelte-loader.mjs', import.meta.url)
const { Graph } = await import('@graphspotlight/svelte')
assert.equal(
  typeof Graph,
  'function',
  '@graphspotlight/svelte must export Graph'
)
const { body } = render(Graph, {
  props: { graph: { nodes: [], edges: [] }, ariaLabel: 'Installed graph' }
})
assert.match(body, /aria-label="Installed graph"/)

const example = process.argv[2]
if (example) {
  const source = await readFile(example, 'utf8')
  compile(source, { filename: example, generate: 'client' })
  const { default: App } = await import(`./${example}`)
  const { body } = render(App)
  assert.match(body, /aria-label="Service dependencies"/)
  assert.match(body, /aria-label="Selected nodes"[^>]*>None</)
}
log(
  JSON.stringify({
    entry: fileURLToPath(import.meta.resolve('@graphspotlight/svelte')),
    compiledServerRender: 'passed'
  })
)
