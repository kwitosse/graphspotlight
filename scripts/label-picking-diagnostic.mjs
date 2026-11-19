import process from 'node:process'
import { performance } from 'node:perf_hooks'
import { pickRenderLabel } from '../packages/renderer/dist/label-picking.js'

import { createViewport } from '../packages/renderer/dist/viewport.js'

const owner = {
  id: 'owner',
  key: 'owner',
  style: { visible: true, opacity: 1 }
}
const snapshot = {
  viewport: createViewport({ width: 1000, height: 1000 }),
  nodes: [owner],
  edges: [owner]
}

const labels = Array.from({ length: 1800 }, (_, index) => ({
  id: 'label-' + index,
  ownerType: index % 2 === 0 ? 'node' : 'edge',
  ownerKey: owner.key,
  ownerId: owner.id,
  position: { x: 0, y: 0 },
  style: {},
  screenPoint: {
    x: (index % 45) * 20 + 10,
    y: Math.floor(index / 45) * 20 + 10
  },
  textLayout: { width: 12, height: 16 }
}))

const hits = Array.from({ length: 256 }, (_, index) => ({
  point: labels[(index * 137) % labels.length].screenPoint,
  label: labels[(index * 137) % labels.length]
}))
const misses = hits.map(({ point }) => ({
  point: { x: point.x + 10, y: point.y }
}))
const samples = {}
for (const [name, probes] of Object.entries({ hits, misses })) {
  for (const { point, label } of probes) {
    const result = pickRenderLabel(point, snapshot, labels)
    if (result?.label.id !== label?.id || result?.type !== label?.ownerType)
      throw new Error('Label picking mismatch.')
  }
  const measure = () => {
    let checksum = 0
    const start = performance.now()
    for (let i = 0; i < 16; i++)
      for (const { point } of probes)
        checksum +=
          pickRenderLabel(point, snapshot, labels)?.label.id.length ?? 0
    return { queryBatchMs: (performance.now() - start) / 16, checksum }
  }
  measure()
  samples[name] = Array.from({ length: 9 }, measure)
}
process.stdout.write(
  JSON.stringify(
    { node: process.version, labels: labels.length, samples },
    null,
    2
  )
)
