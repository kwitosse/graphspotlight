import process from 'node:process'
import { performance } from 'node:perf_hooks'

import { createGraphStore } from '../packages/core/dist/index.js'

const nodeCount = readCount(process.argv.slice(2), '--nodes', 10_000)
const store = createGraphStore({ nodes: [{ id: 'root' }] })
const operations = []
for (let index = 0; index < nodeCount; index += 1) {
  operations.push({ type: 'add-node', node: { id: `n-${index}` } })
  operations.push({
    type: 'add-edge',
    edge: {
      id: `e-${index}`,
      source: index === 0 ? 'root' : `n-${index - 1}`,
      target: `n-${index}`
    }
  })
}
for (let index = 0; index < nodeCount; index += 2)
  operations.push({ type: 'remove-node', id: `n-${index}` })

const events = []
store.onAny((event) => events.push(event.type))
const startedAt = performance.now()
const result = store.applyBatch(operations, { id: 'batch-diagnostic' })
const elapsedMs = performance.now() - startedAt
const expectedRemainingNodes = Math.floor(nodeCount / 2) + 1

if (
  result.version !== 2 ||
  result.operationCount !== operations.length ||
  store.getNodes().length !== expectedRemainingNodes ||
  store.getEdges().length !== 0 ||
  events.join(',') !== 'graph:batch-applied,graph:changed'
) {
  throw new Error('Atomic batch diagnostic invariants failed.')
}

process.stdout.write(
  `${JSON.stringify({
    node: process.version,
    operationCount: operations.length,
    insertedNodeCount: nodeCount,
    removedNodeCount: Math.ceil(nodeCount / 2),
    finalNodeCount: store.getNodes().length,
    finalEdgeCount: store.getEdges().length,
    versionDelta: 1,
    eventTypes: events,
    elapsedMs: Math.round(elapsedMs * 100) / 100
  })}\n`
)

function readCount(args, name, fallback) {
  const index = args.indexOf(name)
  if (index === -1) return fallback
  const value = Number(args[index + 1])
  if (!Number.isInteger(value) || value < 2)
    throw new Error(`${name} must be an integer of at least 2.`)
  return value
}
