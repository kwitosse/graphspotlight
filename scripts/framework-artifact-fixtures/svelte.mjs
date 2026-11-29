import assert from 'node:assert/strict'
import { log } from 'node:console'
import { register } from 'node:module'
import { fileURLToPath } from 'node:url'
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
log(
  JSON.stringify({
    entry: fileURLToPath(import.meta.resolve('@graphspotlight/svelte')),
    compiledServerRender: 'passed'
  })
)
