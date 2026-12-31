import { describe, expect, it } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { createSankeyLayout } from '@graphspotlight/layouts'
import { createViewport, type RenderSnapshot } from '@graphspotlight/renderer'

interface Amount {
  tons: number
}

describe('names next to the bars on a phone', () => {
  const graph: RawGraph<unknown, Amount> = {
    nodes: [
      { id: 'a', label: 'Salary after taxes' },
      { id: 'b', label: 'Household' },
      { id: 'c', label: 'Eating out and trips' }
    ],
    edges: [
      { source: 'a', target: 'b', data: { tons: 5 } },
      { source: 'b', target: 'c', data: { tons: 5 } }
    ]
  }
  /** The width of the bars and bands on screen. */
  async function draw(width: number, placement: 'outside' | 'below') {
    let snapshot: RenderSnapshot<unknown, Amount> | undefined
    const engine = createGraphEngine<unknown, Amount>({
      graph,
      layout: createSankeyLayout<unknown, Amount>({ value: 'tons' }),
      theme: { label: { placement } },
      viewport: createViewport({ width, height: 400 }),
      resizeObserverFactory: null,
      renderer: {
        mount() {},
        unmount() {},
        destroy() {},
        resize() {},
        render: (next) => (snapshot = next as typeof snapshot),
        pick: () => null
      }
    })
    engine.mount({ clientWidth: width, clientHeight: 400 } as HTMLElement)
    await engine.runLayout({ fitToView: { padding: 20 } })
    engine.render()
    const read = () => {
      const places = snapshot!.nodes.map(({ position }) => position.x)
      return {
        share:
          ((Math.max(...places) - Math.min(...places)) *
            snapshot!.viewport.zoom) /
          snapshot!.viewport.width,
        limits: snapshot!.labels.map(({ style }) => style.maxWidth)
      }
    }
    return { engine, read }
  }

  it('breaks long names, so that the bands keep more than half of the width', async () => {
    const { engine, read } = await draw(350, 'outside')
    const { share, limits } = read()
    expect(share).toBeGreaterThan(0.5)
    for (const limit of limits) expect(limit).toBeLessThanOrEqual(77)
    // After turning the phone, they fit on one line again.
    engine.setViewport({ width: 700, height: 300 })
    engine.render()
    expect(read().limits).toEqual([undefined, undefined, undefined])
    engine.destroy()
  })

  it('leaves names on wide views and below the bars as they are', async () => {
    for (const [width, placement] of [
      [900, 'outside'],
      [350, 'below']
    ] as const) {
      const { engine, read } = await draw(width, placement)
      expect(read().limits).toEqual([undefined, undefined, undefined])
      engine.destroy()
    }
  })
})
