import '@angular/compiler'
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { fileURLToPath } from 'node:url'
import { reflectComponentType } from '@angular/core'
import { GraphComponent } from '@graphspotlight/angular'

const metadata = reflectComponentType(GraphComponent)
assert.equal(metadata?.selector, 'graphspotlight-graph')
assert.equal(metadata.isStandalone, true)
assert.ok(
  metadata.inputs.some(
    (input) => input.templateName === 'graph' && input.isSignal
  )
)
assert.ok(
  metadata.outputs.some((output) => output.templateName === 'selectionChange')
)
log(
  JSON.stringify({
    entry: fileURLToPath(import.meta.resolve('@graphspotlight/angular')),
    reflection: 'passed'
  })
)
