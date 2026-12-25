import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  createGroupBackgroundLayer,
  type GraphEngineLayout
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveEdgeGeometries,
  type RenderSnapshot,
  type GraphRenderer
} from '@graphspotlight/renderer'

function fixture(layout?: GraphEngineLayout) {
  let frame: RenderSnapshot | undefined
  const renderer: GraphRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render(snapshot) {
      frame = snapshot
    },
    pick: () => null
  }
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'API', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 300, y: 100 } }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    },
    renderer,
    layout,
    viewport: createViewport({ width: 400, height: 300 })
  })
  const snapshot = () => {
    engine.render()
    return frame!
  }
  return { engine, snapshot }
}

describe('engine-owned measured rectangle bodies', () => {
  it('prevents style callbacks from mutating the runtime measurement pipeline', () => {
    const { engine } = fixture()
    engine.updateNodeMeasurements([{ id: 'a', width: 80, height: 40 }])
    expect(() =>
      engine.setStyleRules({
        nodes: [
          {
            id: 'impure',
            appearance() {
              engine.clearNodeMeasurements()
              return {}
            }
          }
        ]
      })
    ).toThrow('Style rule "impure" failed for node "a".')
    expect(engine.getNodeMeasurements()).toEqual([
      { id: 'a', width: 80, height: 40 }
    ])
    engine.destroy()
  })
  it('switches circle to rectangle even at identical dimensions and restores it without source writes', () => {
    const { engine, snapshot } = fixture()
    const canvas = new CanvasGraphRenderer()
    const before = engine.snapshot()
    const base = snapshot()
    expect(canvas.pick({ x: 215, y: 165 }, base).type).toBe('canvas')
    expect(
      engine.updateNodeMeasurements([{ id: 'a', width: 32, height: 32 }])
    ).toBe(true)
    const measured = snapshot()
    expect(measured.nodes[0]).toMatchObject({
      boundary: 'rectangle',
      size: { width: 32, height: 32 },
      style: { shape: 'circle' }
    })
    expect(Object.isFrozen(measured.nodes[0])).toBe(true)
    expect(canvas.pick({ x: 215, y: 165 }, measured)).toMatchObject({
      type: 'node',
      nodeId: 'a'
    })
    expect(engine.snapshot()).toEqual(before)
    expect(engine.snapshot().nodes).toBe(before.nodes)
    expect(engine.snapshot().edges).toBe(before.edges)
    expect(engine.clearNodeMeasurements(['a'])).toBe(1)
    expect(canvas.pick({ x: 215, y: 165 }, snapshot()).type).toBe('canvas')
    canvas.destroy()
    engine.destroy()
  })

  it('shares measured sizes across exact hit tests, edge attachment, layout obstacles and group bounds', () => {
    const { engine, snapshot } = fixture()
    engine.updateNodeMeasurements([{ id: 'a', width: 200, height: 80 }])
    engine.setViewGroups({ groups: [{ id: 'team', nodeIds: ['a'] }] })
    const frame = snapshot()
    const geometry = resolveEdgeGeometries(frame).get('ab')!
    expect(geometry.kind).toBe('line')
    if (geometry.kind !== 'line') throw new Error('Expected line')
    expect(geometry.source.x).toBeCloseTo(300)
    expect(geometry.source.y).toBeCloseTo(150 + 100 / 3)
    const canvas = new CanvasGraphRenderer()
    expect(canvas.pick({ x: 299, y: 189 }, frame)).toMatchObject({
      type: 'node',
      nodeId: 'a'
    })
    expect(canvas.pick({ x: 301, y: 189 }, frame).type).not.toBe('node')
    expect(engine.createLayoutGeometry().nodes[0].size).toEqual({
      width: 200,
      height: 80
    })
    const roundRect = vi.fn()
    const layer = createGroupBackgroundLayer({
      snapshot: () => engine.viewSnapshot(),
      padding: 0
    })
    layer.draw(
      {
        roundRect,
        beginPath() {},
        fill() {},
        stroke() {}
      } as unknown as CanvasRenderingContext2D,
      {
        snapshot: frame,
        viewport: frame.viewport,
        invalidate() {},
        worldToScreen: (point) => point,
        screenToWorld: (point) => point
      }
    )
    expect(roundRect).toHaveBeenCalledWith(-100, -40, 200, 80, 8)
    canvas.destroy()
    engine.destroy()
  })

  it('validates batches atomically and protects newer equal-sized app/layer ownership', () => {
    const { engine } = fixture()
    const old = {},
      next = {}
    engine.updateNodeMeasurements([{ id: 'a', width: 80, height: 40 }], {
      owner: old,
      claim: true
    })
    const revision = engine.createLayoutGeometry().provenance.metricsRevision
    expect(() =>
      engine.updateNodeMeasurements([
        { id: 'a', width: 100, height: 40 },
        { id: 'b', width: NaN, height: 40 }
      ])
    ).toThrow('positive and finite')
    expect(engine.getNodeMeasurements()[0].width).toBe(80)
    expect(() =>
      engine.updateNodeMeasurements([
        { id: 'a', width: 80, height: 40 },
        { id: 'a', width: 90, height: 40 }
      ])
    ).toThrow('duplicate')
    engine.updateNodeMeasurements([{ id: 'a', width: 80, height: 40 }], {
      owner: next,
      claim: true
    })
    expect(engine.createLayoutGeometry().provenance.metricsRevision).toBe(
      revision
    )
    expect(
      engine.updateNodeMeasurements([{ id: 'a', width: 90, height: 40 }], {
        owner: old
      })
    ).toBe(false)
    expect(engine.clearNodeMeasurements(['a'], { owner: old })).toBe(0)
    engine.updateNodeMeasurements([{ id: 'a', width: 80, height: 40 }])
    expect(engine.clearNodeMeasurements(['a'], { owner: next })).toBe(0)
    expect(
      engine.updateNodeMeasurements([{ id: 'a', width: 90, height: 40 }], {
        owner: next
      })
    ).toBe(false)
    expect(Object.isFrozen(engine.getNodeMeasurements())).toBe(true)
    engine.destroy()
  })

  it('guards source/view epochs, prunes deleted IDs, resets full loads and composes caller metric revisions', () => {
    const { engine } = fixture()
    const sourceVersion = engine.snapshot().version
    engine.updateNodeMeasurements([{ id: 'a', width: 80, height: 40 }])
    const first = engine.createLayoutGeometry({ metricsRevision: 'fonts-v1' })
    engine.updateNodeMeasurements([{ id: 'a', width: 90, height: 40 }])
    expect(
      engine.createLayoutGeometry({ metricsRevision: 'fonts-v1' }).provenance
        .metricsRevision
    ).not.toBe(first.provenance.metricsRevision)
    expect(() => engine.setLayoutGeometry(first)).toThrow('preserve measured')
    engine.setViewFilters([
      { id: 'hide', kind: 'node-filter', predicate: (node) => node.id !== 'a' }
    ])
    expect(
      engine.updateNodeMeasurements([{ id: 'a', width: 200, height: 40 }], {
        expectedSourceVersion: sourceVersion,
        expectedView: null
      })
    ).toBe(false)
    expect(engine.getNodeMeasurements()).toHaveLength(1)
    engine.store.removeNode('a')
    expect(engine.getNodeMeasurements()).toHaveLength(0)
    engine.store.addNode({ id: 'a' })
    expect(
      engine.updateNodeMeasurements([{ id: 'a', width: 200, height: 40 }], {
        expectedSourceVersion: sourceVersion
      })
    ).toBe(false)
    engine.setViewFilters([])
    engine.updateNodeMeasurements([{ id: 'a', width: 50, height: 30 }])
    engine.loadGraph({ nodes: [{ id: 'a' }] })
    expect(engine.getNodeMeasurements()).toHaveLength(0)
    engine.destroy()
    expect(engine.clearNodeMeasurements()).toBe(0)
  })

  it('automatically supplies measured geometry to capable layouts and stales pending jobs on resize', async () => {
    type Result = Awaited<ReturnType<GraphEngineLayout['run']>>
    let resolve!: (result: Result) => void
    const run = vi.fn<GraphEngineLayout['run']>(
      () =>
        new Promise<Result>((yes) => {
          resolve = yes
        })
    )
    const layout: GraphEngineLayout = {
      name: 'deferred',
      capabilities: { nodeGeometry: 'optional' },
      run
    }
    const { engine } = fixture(layout)
    engine.updateNodeMeasurements([{ id: 'a', width: 100, height: 50 }])
    const pending = engine.runLayout()
    const rejected = expect(pending).rejects.toThrow('geometry')
    expect(run.mock.calls[0][1]?.geometry?.nodes[0].size).toEqual({
      width: 100,
      height: 50
    })
    engine.updateNodeMeasurements([{ id: 'a', width: 120, height: 50 }])
    await rejected
    resolve({ positions: [], bounds: null })
    await Promise.resolve()
    engine.destroy()
  })
})

it('prefers the app rectangle across drawing and installed geometry and retains the DOM fallback', () => {
  const { engine, snapshot } = fixture()
  const dom = { id: 'a', width: 300, height: 80 }
  const size = { width: 200, height: 40 }
  engine.updateNodeMeasurements([dom])
  engine.store.updateNodeAttributes('a', { 'graphora:nodeSize': size })
  expect(snapshot().nodes[0]).toMatchObject({ boundary: 'rectangle', size })
  const geometry = engine.createLayoutGeometry()
  expect(geometry.nodes[0].size).toEqual(size)
  expect(() => engine.setLayoutGeometry(geometry)).not.toThrow()
  expect(engine.getNodeMeasurements()).toEqual([dom])
  engine.store.updateNodeAttributes('a', {
    'graphora:nodeSize': { width: -1, height: 40 }
  })
  expect(snapshot().nodes[0].size).toEqual({ width: 300, height: 80 })
  engine.destroy()
})
