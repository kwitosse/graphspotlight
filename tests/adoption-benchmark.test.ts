import { describe, expect, it, vi } from 'vitest'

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
import { measureWorkerTransfer } from '../benchmarks/adoption/src/transfer'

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

describe('adoption Worker payload replay', () => {
  it.each([-500, 500])(
    'measures independent main-thread round trips with a Worker clock offset of %i ms',
    async (offset) => {
      const request = { snapshot: [1, 2, 3] }
      const response = { positions: [4, 5, 6] }
      const terminate = vi.fn()
      let elapsed = 0
      const origin = 1000

      class EchoWorker extends EventTarget {
        terminate = terminate
        private stored: unknown

        postMessage(message: { type: string; payload?: unknown }) {
          const reply = (delay: number, data: object) => {
            queueMicrotask(() => {
              elapsed += delay
              this.dispatchEvent(new MessageEvent('message', { data }))
            })
          }
          switch (message.type) {
            case 'ping':
              reply(100, { type: 'pong' })
              break
            case 'request':
              expect(message.payload).toEqual(request)
              elapsed += 2 // Synchronous postMessage cost.
              reply(5, {
                type: 'received',
                receivedAt: origin + elapsed + offset
              })
              break
            case 'store':
              this.stored = message.payload
              reply(90, { type: 'stored' })
              break
            case 'send':
              expect(this.stored).toEqual(response)
              reply(11, {
                type: 'result',
                payload: this.stored,
                sentAt: origin + elapsed + offset
              })
              break
            default:
              throw new Error(`Unexpected replay message ${message.type}`)
          }
        }
      }

      vi.stubGlobal('performance', { timeOrigin: origin, now: () => elapsed })
      vi.stubGlobal('Worker', EchoWorker)
      try {
        expect(await measureWorkerTransfer({ request, response })).toEqual({
          requestPostMessageMs: 2,
          requestReplayRoundTripMs: 7,
          resultReplayRoundTripMs: 11
        })
        expect(terminate).toHaveBeenCalledOnce()
      } finally {
        vi.unstubAllGlobals()
      }
    }
  )
})
