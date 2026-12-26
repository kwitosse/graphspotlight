import { createGraphEngine } from '@graphspotlight/engine'
import {
  createGridLayout,
  type CustomGraphLayout,
  type LayoutResult
} from '@graphspotlight/layouts'
import { describe, expect, it } from 'vitest'

const diagonal: CustomGraphLayout = {
  name: 'diagonal',
  run: (snapshot) => ({
    positions: snapshot.nodes
      .filter(({ id }) => id !== 'kept')
      .map(({ id }, index) => ({
        id,
        position: { x: index * 100, y: index * 50 }
      }))
  })
}
const graph = {
  nodes: [{ id: 7 }, { id: 'b' }, { id: 'kept', position: { x: -40, y: 90 } }]
}
const complete = {
  positions: [
    { id: 7, key: '7', position: { x: 0, y: 0 } },
    { id: 'b', key: 'b', position: { x: 100, y: 50 } }
  ],
  // The node that the layout left alone still has to fit the view.
  bounds: { minX: -40, minY: 0, maxX: 100, maxY: 90, width: 140, height: 90 }
}

describe('a custom layout without keys and bounds', () => {
  it('runs as the configured layout', async () => {
    const engine = createGraphEngine({ graph, layout: diagonal })
    const run = await engine.runLayout({ fitToView: true })
    expect(run?.bounds).toEqual(complete.bounds)
    expect(run?.result).toEqual(complete)
    expect(engine.store.getNode('b')?.position).toEqual({ x: 100, y: 50 })
    const { center } = engine.getViewport()
    expect(center.x).toBeCloseTo(30)
    expect(center.y).toBeCloseTo(45)
    engine.destroy()
  })

  it('runs as a job, as a preview and as an applied result', async () => {
    const engine = createGraphEngine({ graph })
    await engine.startLayout(diagonal).finished
    expect(engine.store.getNode(7)?.position).toEqual({ x: 0, y: 0 })
    const { result } = engine.applyLayoutResult({
      positions: [{ id: 'b', position: { x: 5, y: 5 } }]
    })
    expect(result.positions[0].key).toBe('b')

    const preview = engine.startLayoutPreview(diagonal)
    await Promise.resolve()
    await Promise.resolve()
    preview.apply()
    await preview.finished
    expect(engine.store.getNode('b')?.position).toEqual({ x: 100, y: 50 })
    engine.destroy()
  })

  it('includes node sizes in the bounds of a geometry-aware layout', async () => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }] }
    })
    engine.updateNodeMeasurements([{ id: 'a', width: 100, height: 40 }])
    const { bounds } = await engine.startLayout(
      {
        name: 'measured',
        capabilities: { nodeGeometry: 'required' },
        run: (_snapshot, context) => ({
          positions: [{ id: 'a', position: { x: 10, y: 0 } }],
          provenance: context!.geometry!.provenance
        })
      },
      { measureNodes: { padding: 5 } }
    ).finished
    expect(bounds).toMatchObject({ minX: -45, maxX: 65, minY: -25, maxY: 25 })
    engine.destroy()
  })

  it.each([
    ['an unknown node', { positions: [{ id: 'x', position: { x: 0, y: 0 } }] }],
    [
      'finite x and y',
      { positions: [{ id: 'b', position: { x: NaN, y: 0 } }] }
    ],
    ['"b" must contain', { positions: [{ id: 'b' }] }],
    ['must be an array', {}],
    ['must be an object', null]
  ])('still explains a wrong result: %s', async (message, result) => {
    const engine = createGraphEngine({ graph })
    await expect(
      engine.startLayout({ name: 'wrong', run: () => result as LayoutResult })
        .finished
    ).rejects.toThrow(message.replace('an unknown', 'unknown'))
    engine.destroy()
  })

  it('keeps a complete result as it is', () => {
    const engine = createGraphEngine({ graph })
    const result = createGridLayout().run(engine.snapshot())
    expect(engine.applyLayoutResult(result).result).toBe(result)
    engine.destroy()
  })
})
