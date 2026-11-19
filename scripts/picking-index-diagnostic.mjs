// Build the workspace, then run with node --expose-gc.
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { ScreenIndex } from '../packages/renderer/dist/spatial-scene.js'

const runs = 9
const indexedCopies = 32
const queryRepeats = 64
const buildRepeats = 32

if (!globalThis.gc) throw new Error('Run with node --expose-gc.')

const fixtures = {
  small: Array.from({ length: 40 }, (_, i) => ({
    minX: (i % 8) * 32,
    minY: Math.floor(i / 8) * 32,
    maxX: (i % 8) * 32 + 18,
    maxY: Math.floor(i / 8) * 32 + 18
  })),
  'dense-hub': Array.from({ length: 1800 }, (_, i) => ({
    minX: 0,
    minY: 0,
    maxX: 60 + (i % 21),
    maxY: 60 + (i % 17)
  })),
  'long-routes': Array.from({ length: 1800 }, (_, i) => ({
    minX: -2400,
    minY: i * 16,
    maxX: 2400,
    maxY: i * 16 + 12
  })),
  'wide-overflow': Array.from({ length: 1800 }, () => ({
    minX: -2400,
    minY: -2400,
    maxX: 2400,
    maxY: 2400
  }))
}
const samples = {}
for (const [name, bounds] of Object.entries(fixtures)) {
  const changed = bounds.map((box) => ({
    ...box,
    minX: box.minX + 80,
    maxX: box.maxX + 80
  }))
  const points = Array.from({ length: 256 }, (_, i) => {
    if (name === 'long-routes')
      return { x: 0, y: ((i * 137) % bounds.length) * 16 + (i % 16) }
    const axis = name === 'wide-overflow' ? 2400 : 110
    return { x: (i * 17) % axis, y: (i * 37) % axis }
  })
  const index = new ScreenIndex(bounds)
  const counts = points.map((point) => {
    const expected = bounds.flatMap((box, i) =>
      point.x >= box.minX &&
      point.x <= box.maxX &&
      point.y >= box.minY &&
      point.y <= box.maxY
        ? [i]
        : []
    )
    const actual = index.query(point)
    if (
      actual.length !== expected.length ||
      actual.some((entry, i) => entry !== expected[i])
    )
      throw new Error(`Candidate mismatch in ${name}`)
    return expected.length
  })
  const measure = () => {
    globalThis.gc()
    const heapStart = process.memoryUsage().heapUsed
    const start = performance.now()
    const retained = Array.from(
      { length: indexedCopies },
      () => new ScreenIndex(bounds)
    )
    const buildMs = (performance.now() - start) / indexedCopies
    globalThis.gc()
    const heapBytes =
      (process.memoryUsage().heapUsed - heapStart) / indexedCopies
    const rebuildStart = performance.now()
    let checksum = 0
    for (let i = 0; i < buildRepeats; i++) {
      const replacement = new ScreenIndex(i % 2 === 0 ? changed : bounds)
      checksum += replacement.query(points[i]).length
    }
    const rebuildAndQueryMs = (performance.now() - rebuildStart) / buildRepeats
    const queryStart = performance.now()
    for (let i = 0; i < queryRepeats; i++)
      for (const point of points) checksum += retained[0].query(point).length
    const queryBatchMs = (performance.now() - queryStart) / queryRepeats
    return { buildMs, heapBytes, rebuildAndQueryMs, queryBatchMs, checksum }
  }
  measure()
  samples[name] = {
    boxes: bounds.length,
    hits: counts.filter(Boolean).length,
    candidates: counts.reduce((sum, count) => sum + count, 0),
    samples: Array.from({ length: runs }, measure)
  }
}
process.stdout.write(
  JSON.stringify(
    {
      node: process.version,
      runs,
      indexedCopies,
      buildRepeats,
      queryRepeats,
      samples
    },
    null,
    2
  )
)
