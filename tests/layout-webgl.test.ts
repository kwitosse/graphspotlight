import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { createForceLayout } from '@graphspotlight/layouts'
import {
  createWebGLForceLayout,
  type WebGLForceReport
} from '@graphspotlight/layout-webgl'

function snapshot() {
  const store = createGraphStore({
    nodes: [
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
      { id: 'd', position: { x: 5, y: 7 } }
    ],
    edges: [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'ac', source: 'a', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' }
    ]
  })
  return store.snapshot()
}

describe('@graphspotlight/layout-webgl', () => {
  it('resolves its options like the CPU layout', () => {
    const options = { seed: 3, linkDistance: 50 }
    const layout = createWebGLForceLayout(options)
    expect(layout.options).toEqual(createForceLayout(options).options)
  })

  it('falls back to the CPU force layout without a document and reports why', async () => {
    const reports: WebGLForceReport[] = []
    const options = { seed: 9, iterations: 40 }
    const layout = createWebGLForceLayout({
      ...options,
      onReport: (report) => reports.push(report)
    })
    const input = snapshot()
    const result = await layout.run(input)
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({
      backend: 'cpu',
      fallbackReason: 'no-document',
      nodeCount: 4,
      iterations: 40
    })
    expect(result).toEqual(createForceLayout(options).run(input))
  })

  it('can refuse the fallback and honours abort signals', async () => {
    await expect(
      createWebGLForceLayout({ fallback: 'error' }).run(snapshot())
    ).rejects.toThrow('GPU force layout unavailable: no-document.')
    const controller = new AbortController()
    controller.abort(new Error('stop'))
    await expect(
      createWebGLForceLayout().run(snapshot(), { signal: controller.signal })
    ).rejects.toThrow('stop')
  })

  it('treats empty and single-node graphs as trivial CPU runs', async () => {
    const layout = createWebGLForceLayout()
    const result = await layout.run(
      createGraphStore({ nodes: [{ id: 'x' }] }).snapshot()
    )
    expect(result.positions).toHaveLength(1)
    expect(layout.getLastReport()?.fallbackReason).toBe('trivial-graph')
    expect(() => createWebGLForceLayout({ maxNodes: 1 })).toThrow(RangeError)
  })
})
