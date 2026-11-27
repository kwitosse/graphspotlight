import { describe, expect, it } from 'vitest'

import {
  MIN_P95_SAMPLES,
  quantile,
  summarizeSamples,
  summarizeValues
} from '../benchmarks/adoption/stats.mjs'
import {
  createAdoptionFixture,
  sha256Hex
} from '../benchmarks/adoption/src/fixture'

describe('adoption benchmark fixture', () => {
  it('is byte-identical for the same options, so every library parses the same text', async () => {
    const options = {
      nodeCount: 1000,
      density: 3,
      shape: 'dense-hubs' as const,
      positions: true
    }
    const first = createAdoptionFixture(options)
    const second = createAdoptionFixture(options)
    expect(second.text).toBe(first.text)
    expect(await sha256Hex(second.text)).toBe(await sha256Hex(first.text))
    expect(first.metadata).toMatchObject({
      nodeCount: 1000,
      edgeCount: 3000,
      seed: 20260910,
      positions: 'seeded-cluster-disc',
      labels: 'none'
    })
    expect(first.metadata.bytes).toBe(
      new TextEncoder().encode(first.text).byteLength
    )
  })

  it('removes labels, keeps generator topology and positions every node', () => {
    const { graph } = createAdoptionFixture({
      nodeCount: 1000,
      density: 1.8,
      shape: 'clustered',
      positions: true
    })
    expect(graph.nodes.every((node) => node.label === undefined)).toBe(true)
    expect(
      graph.nodes.every(
        (node) =>
          Number.isFinite(node.position?.x) && Number.isFinite(node.position?.y)
      )
    ).toBe(true)
    expect(graph.edges).toHaveLength(1800)
    const ids = new Set(graph.nodes.map((node) => node.id))
    expect(
      graph.edges?.every((edge) => ids.has(edge.source) && ids.has(edge.target))
    ).toBe(true)
  })

  it('changes the hash when the seed or shape changes', async () => {
    const base = { nodeCount: 1000, density: 3, positions: true }
    const clustered = createAdoptionFixture({ ...base, shape: 'clustered' })
    const hubs = createAdoptionFixture({ ...base, shape: 'dense-hubs' })
    const reseeded = createAdoptionFixture({
      ...base,
      shape: 'clustered',
      seed: 1
    })
    const hashes = await Promise.all(
      [clustered, hubs, reseeded].map((fixture) => sha256Hex(fixture.text))
    )
    expect(new Set(hashes).size).toBe(3)
  })

  it('omits positions for the Worker layout split', () => {
    const { graph, metadata } = createAdoptionFixture({
      nodeCount: 1000,
      density: 3,
      shape: 'clustered',
      positions: false
    })
    expect(metadata.positions).toBe('none')
    expect(graph.nodes.some((node) => node.position !== undefined)).toBe(false)
  })
})

describe('adoption benchmark statistics', () => {
  it('reports median, range and relative spread', () => {
    expect(summarizeValues([30, 10, 20])).toEqual({
      n: 3,
      median: 20,
      min: 10,
      max: 30,
      spreadRatio: 1,
      p95: null
    })
  })

  it('withholds p95 below the documented sample size', () => {
    const few = Array.from({ length: MIN_P95_SAMPLES - 1 }, (_, i) => i + 1)
    const enough = Array.from({ length: MIN_P95_SAMPLES }, (_, i) => i + 1)
    expect(summarizeValues(few)?.p95).toBeNull()
    expect(summarizeValues(enough)?.p95).toBe(
      Math.round(quantile(enough, 0.95) * 100) / 100
    )
  })

  it('ignores missing values per metric instead of inventing them', () => {
    const summary = summarizeSamples([
      { parseMs: 2, pickHitMs: 1 },
      { parseMs: 4 }
    ])
    expect(summary.parseMs).toMatchObject({ n: 2, median: 3 })
    expect(summary.pickHitMs).toMatchObject({ n: 1, median: 1 })
    expect(summarizeValues([])).toBeUndefined()
  })
})
