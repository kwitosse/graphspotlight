import { performance } from 'node:perf_hooks'
import process from 'node:process'

import { createGraphStore } from '../packages/core/dist/index.js'
import { applyComponentPacking } from '../packages/layouts/dist/index.js'

const nodeCount = readCount(process.argv.slice(2), '--nodes', 2_000)
const store = createGraphStore({
  nodes: Array.from({ length: nodeCount }, (_, index) => ({
    id: `n-${index}`
  })),
  edges: Array.from({ length: nodeCount }, (_, index) => index)
    .filter((index) => index % 4 !== 0)
    .map((index) => ({ source: `n-${index - 1}`, target: `n-${index}` }))
})
const snapshot = store.snapshot()
const columns = Math.ceil(Math.sqrt(nodeCount))
const candidate = {
  positions: snapshot.nodes.map((node, index) => ({
    id: node.id,
    key: node.key,
    position: {
      x: (index % columns) * 18,
      y: Math.floor(index / columns) * 18
    }
  })),
  bounds: null
}
const geometry = {
  units: 'world',
  provenance: {
    graphVersion: snapshot.version,
    styleRevision: 'diagnostic-theme',
    metricsRevision: 0
  },
  nodes: snapshot.nodes.map((node, index) => ({
    id: node.id,
    key: node.key,
    size: {
      width: 12 + (index % 7) * 5,
      height: 12 + (index % 5) * 7
    },
    padding: {
      top: index % 3,
      right: (index + 1) % 4,
      bottom: (index + 2) % 3,
      left: (index + 3) % 4
    }
  })),
  labels: []
}

const startedAt = performance.now()
const output = applyComponentPacking(snapshot, candidate, geometry)
const elapsedMs = performance.now() - startedAt

process.stdout.write(
  `${JSON.stringify({
    node: process.version,
    nodeCount,
    elapsedMs: Math.round(elapsedMs * 100) / 100,
    ...output.diagnostics,
    limitation:
      'Diagnostic only: component packing preserves internal offsets; this is not a node-separation or frame-rate guarantee.'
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
