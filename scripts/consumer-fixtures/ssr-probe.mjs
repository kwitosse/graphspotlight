import assert from 'node:assert/strict'
import { log } from 'node:console'

for (const name of [
  'document',
  'Image',
  'Worker',
  'navigator',
  'OffscreenCanvas'
])
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get() {
      throw new Error(`SSR unexpectedly read ${name}`)
    }
  })
const React = await import('react')
const { renderToString } = await import('react-dom/server')
const { GraphClient } = await import('./typed/GraphClient.js')
const { graph } = await import('./typed/graph.js')
const before = JSON.stringify(graph)
const html = renderToString(React.createElement(GraphClient, { graph }))
assert.match(html, /role="group"/)
assert.match(html, /Installed service dependency graph/)
assert.ok(!html.includes('<canvas'))
assert.equal(JSON.stringify(graph), before)
log(
  JSON.stringify({
    html,
    status: 'guarded-client-recipe-SSR-host',
    nextFrameworkBuild: false
  })
)
