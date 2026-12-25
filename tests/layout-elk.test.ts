import { describe, expect, it, vi } from 'vitest'
import ELK from 'elkjs/lib/elk.bundled.js'

import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  ElkLayoutUnsupportedError,
  createElkLayout,
  createElkWorkerEngine,
  elkLayoutSupport,
  serveElkLayoutRequests,
  preflightElkLayout,
  type ElkJsonNode,
  type ElkLayoutDirection,
  type ElkLayoutEngine
} from '@graphspotlight/layout-elk'
import type {
  LayoutGeometrySnapshot,
  LayoutResult
} from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveEdgeGeometries,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const elk = new ELK() as unknown as ElkLayoutEngine

function pipelineGraph() {
  return createGraphStore({
    nodes: [
      { id: 'ingest' },
      { id: 'parse' },
      { id: 'validate' },
      { id: 'enrich' },
      { id: 'store' },
      { id: 42 }
    ],
    edges: [
      { id: 'ip', source: 'ingest', target: 'parse', directed: true },
      { id: 'pv', source: 'parse', target: 'validate', directed: true },
      { id: 'pe', source: 'parse', target: 'enrich', directed: true },
      { id: 'vs', source: 'validate', target: 'store', directed: true },
      { id: 'es', source: 'enrich', target: 'store', directed: true },
      { id: 'es-2', source: 'enrich', target: 'store', directed: true },
      { id: 'loop', source: 'store', target: 'store', directed: true },
      { id: 'n', source: 'store', target: 42, directed: true }
    ]
  }).snapshot()
}

function measured(
  snapshot: ReturnType<typeof pipelineGraph>,
  size = { width: 90, height: 36 }
): LayoutGeometrySnapshot {
  return {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 1
    },
    nodes: snapshot.nodes.map((node, index) => ({
      id: node.id,
      key: node.key,
      size: { width: size.width + index * 10, height: size.height },
      padding: { top: 4, right: 6, bottom: 4, left: 6 }
    })),
    labels: []
  }
}

function at(result: LayoutResult, id: string | number) {
  const item = result.positions.find((position) => position.id === id)
  expect(item).toBeDefined()
  return item!.position
}

function overlaps(
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot
): boolean {
  const boxes = geometry.nodes.map((node) => {
    const center = at(result, node.id)
    return {
      left: center.x - node.size.width / 2 - node.padding.left,
      right: center.x + node.size.width / 2 + node.padding.right,
      top: center.y - node.size.height / 2 - node.padding.top,
      bottom: center.y + node.size.height / 2 + node.padding.bottom
    }
  })
  return boxes.some((a, i) =>
    boxes.some(
      (b, j) =>
        i < j &&
        a.left < b.right - 1e-6 &&
        b.left < a.right - 1e-6 &&
        a.top < b.bottom - 1e-6 &&
        b.top < a.bottom - 1e-6
    )
  )
}

describe('ELK layout adapter', () => {
  it('requires an application-owned ELK instance and validates options', () => {
    expect(() => createElkLayout({} as never)).toThrow(/elkjs instance/)
    expect(() =>
      createElkLayout({ elk, edgeRouting: 'splines' as never })
    ).toThrow(/splines/)
    expect(() => createElkLayout({ elk, rankSpacing: 0 })).toThrow(RangeError)
    expect(() => createElkLayout({ elk, direction: 'UP' as never })).toThrow(
      /direction/
    )
    expect(elkLayoutSupport.algorithm).toBe('layered')
  })

  it('returns an empty frozen result for an empty graph without calling ELK', async () => {
    const fake = { layout: vi.fn() }
    const result = await createElkLayout({ elk: fake }).run(
      createGraphStore({ nodes: [] }).snapshot()
    )
    expect(result).toEqual({ positions: [], bounds: null })
    expect(Object.isFrozen(result)).toBe(true)
    expect(fake.layout).not.toHaveBeenCalled()
  })

  it.each<ElkLayoutDirection>(['TB', 'BT', 'LR', 'RL'])(
    'keeps rank order for direction %s',
    async (direction) => {
      const snapshot = pipelineGraph()
      const result = await createElkLayout({ elk, direction }).run(snapshot)
      const source = at(result, 'ingest')
      const target = at(result, 'store')
      if (direction === 'TB') expect(source.y).toBeLessThan(target.y)
      if (direction === 'BT') expect(source.y).toBeGreaterThan(target.y)
      if (direction === 'LR') expect(source.x).toBeLessThan(target.x)
      if (direction === 'RL') expect(source.x).toBeGreaterThan(target.x)
    }
  )

  it('round-trips ids and keys deterministically and centers the result', async () => {
    const snapshot = pipelineGraph()
    const layout = createElkLayout({ elk, center: { x: 100, y: -50 } })
    const first = await layout.run(snapshot)
    const second = await layout.run(snapshot)
    expect(second).toEqual(first)
    expect(first.positions.map((item) => [item.id, item.key])).toEqual(
      snapshot.nodes.map((node) => [node.id, node.key])
    )
    expect((first.bounds!.minX + first.bounds!.maxX) / 2).toBeCloseTo(100)
    expect((first.bounds!.minY + first.bounds!.maxY) / 2).toBeCloseTo(-50)
    expect(snapshot.nodes.every((node) => node.position === null)).toBe(true)
  })

  it('maps measured boxes to ELK top-left boxes without overlap', async () => {
    const snapshot = pipelineGraph()
    const geometry = measured(snapshot)
    const layout = createElkLayout({ elk, direction: 'LR' })
    const request = layout.createElkGraph(
      snapshot,
      geometry.nodes.map((node) => ({
        width: node.size.width + node.padding.left + node.padding.right,
        height: node.size.height + node.padding.top + node.padding.bottom
      }))
    )
    expect(request.children?.[0]).toEqual({
      id: 'n0',
      width: 102,
      height: 44
    })
    const result = await layout.run(snapshot, { geometry })
    expect(result.provenance).toEqual(geometry.provenance)
    expect(overlaps(result, geometry)).toBe(false)
    expect(result.edgeRoutes).toBeUndefined()
  })

  it('translates ELK edge sections into center-anchored polyline routes', async () => {
    const snapshot = pipelineGraph()
    const geometry = measured(snapshot)
    const result = await createElkLayout({ elk }).run(snapshot, {
      geometry,
      output: { edgeRoutes: 'required' }
    })
    const routes = result.edgeRoutes
    expect(routes?.mode).toBe('replace')
    if (routes?.mode !== 'replace') return
    expect(routes.items.map((route) => route.id)).toEqual(
      snapshot.edges.map((edge) => edge.id)
    )
    for (const route of routes.items) {
      const edge = snapshot.edges.find((item) => item.key === route.key)!
      expect(route.points[0]).toEqual(at(result, edge.source))
      expect(route.points.at(-1)).toEqual(at(result, edge.target))
      expect(route.points.length).toBeGreaterThanOrEqual(2)
    }
    const loop = routes.items.find((route) => route.id === 'loop')!
    expect(loop.points.length).toBeGreaterThan(2)
    const orthogonal = routes.items.find((route) => route.id === 'pv')!
    for (let i = 2; i < orthogonal.points.length - 1; i += 1) {
      const a = orthogonal.points[i - 1]
      const b = orthogonal.points[i]
      expect(a.x === b.x || a.y === b.y).toBe(true)
    }
  })

  it.each<ElkLayoutDirection>(['TB', 'BT', 'LR', 'RL'])(
    'keeps measured card routes orthogonal through clipping in %s',
    async (direction) => {
      const graph = pipelineGraph()
      let frame: RenderSnapshot | undefined
      const engine = createGraphEngine({
        graph: {
          nodes: graph.nodes.map(({ id }) => ({ id })),
          edges: graph.edges.map(({ id, source, target }) => ({
            id,
            source,
            target,
            directed: true
          }))
        },
        viewport: createViewport({ width: 600, height: 400, zoom: 1.25 }),
        theme: { edge: { cornerRadius: 0 } },
        renderer: {
          mount() {},
          unmount() {},
          resize() {},
          pick: () => null,
          render(snapshot) {
            frame = snapshot
          }
        }
      })
      try {
        engine.updateNodeMeasurements(
          graph.nodes.map(({ id }, i) => ({
            id,
            width: 65 + 10 * i,
            height: 31 + i
          }))
        )
        for (const padding of [0, 9]) {
          await engine.startLayout(createElkLayout({ elk, direction }), {
            measureNodes: { padding },
            output: { edgeRoutes: 'required' }
          }).finished
          engine.render()
          const visible = resolveEdgeGeometries(frame!)
          expect(visible.size).toBe(graph.edges.length)
          for (const route of visible.values()) {
            if (route.kind !== 'polyline')
              throw new Error('Expected an ELK polyline')
            for (let i = 1; i < route.points.length; i++) {
              const a = route.points[i - 1],
                b = route.points[i]
              expect(
                Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
              ).toBeLessThan(1e-8)
            }
          }
        }
      } finally {
        engine.destroy()
      }
    }
  )

  it.each<ElkLayoutDirection>(['TB', 'LR'])(
    'lets every edge reach its side of a padded card in %s',
    async (direction) => {
      const snapshot = pipelineGraph()
      const base = measured(snapshot)
      const sides = direction === 'TB' ? 'y' : 'x'
      for (const padding of [
        { top: 20, right: 20, bottom: 20, left: 20 },
        { top: 2, right: 30, bottom: 24, left: 6 }
      ]) {
        const geometry = {
          ...base,
          nodes: base.nodes.map((node) => ({ ...node, padding }))
        }
        const result = await createElkLayout({ elk, direction }).run(snapshot, {
          geometry,
          output: { edgeRoutes: 'required' }
        })
        expect(overlaps(result, geometry)).toBe(false)
        if (result.edgeRoutes?.mode !== 'replace') throw new Error('No routes')
        for (const route of result.edgeRoutes.items) {
          const edge = snapshot.edges.find(({ key }) => key === route.key)!
          if (edge.source === edge.target) continue
          for (const [id, points] of [
            [edge.source, route.points],
            [edge.target, [...route.points].reverse()]
          ] as const) {
            const center = at(result, id)
            const { size } = geometry.nodes.find((node) => node.id === id)!
            const out = points
              .map(({ x, y }) => ({
                x: Math.abs(x - center.x) - size.width / 2,
                y: Math.abs(y - center.y) - size.height / 2
              }))
              .find(({ x, y }) => x > 1e-6 || y > 1e-6)!
            // It leaves between the corners and not along another side.
            expect(out[sides]).toBeGreaterThan(0)
            expect(out[sides === 'x' ? 'y' : 'x']).toBeLessThan(-1)
          }
        }
      }
    }
  )

  it('draws its routes without an output request and without node sizes', async () => {
    const graph = pipelineGraph()
    const engine = createGraphEngine({
      graph: {
        nodes: graph.nodes.map(({ id }) => ({ id })),
        edges: graph.edges.map(({ id, source, target }) => ({
          id,
          source,
          target
        }))
      },
      layout: createElkLayout({ elk })
    })
    try {
      await engine.runLayout()
      const { edgeRoutes } = engine.getLayoutArtifacts()
      expect(edgeRoutes).toHaveLength(graph.edges.length)
      const nodes = engine.snapshot().nodes
      for (const { points } of edgeRoutes!)
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1],
            b = points[i]
          expect(a.x === b.x || a.y === b.y).toBe(true)
          for (const { position } of nodes) {
            const ends = [points[0], points.at(-1)!]
            if (ends.some((p) => p.x === position!.x && p.y === position!.y))
              continue
            // No line runs behind a default circle.
            const x = Math.max(
              Math.min(a.x, b.x),
              Math.min(position!.x, Math.max(a.x, b.x))
            )
            const y = Math.max(
              Math.min(a.y, b.y),
              Math.min(position!.y, Math.max(a.y, b.y))
            )
            expect(
              Math.hypot(x - position!.x, y - position!.y)
            ).toBeGreaterThan(16)
          }
        }
      await engine.runLayout({ output: { edgeRoutes: 'ignore' } })
      expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    } finally {
      engine.destroy()
    }
  })

  it('passes the model-order hint without claiming exact pins', async () => {
    const snapshot = pipelineGraph()
    const layout = createElkLayout({ elk, modelOrder: 'nodes-and-edges' })
    const request = layout.createElkGraph(
      snapshot,
      snapshot.nodes.map(() => ({ width: 1, height: 1 }))
    )
    expect(request.layoutOptions).toMatchObject({
      'elk.algorithm': 'layered',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES'
    })
    expect(
      preflightElkLayout(snapshot, { fixedNodeKeys: ['ingest'] })
    ).toMatchObject({
      status: 'unsupported',
      issues: [{ code: 'fixed-nodes' }]
    })
  })

  it('explains unsupported pins, ports and compound nodes before calling ELK', async () => {
    const snapshot = pipelineGraph()
    const fake = { layout: vi.fn() }
    expect(preflightElkLayout(snapshot)).toEqual({
      status: 'supported',
      issues: []
    })
    const preflight = preflightElkLayout(snapshot, {
      fixedNodeKeys: ['missing'],
      ports: true,
      compound: true
    })
    expect(preflight.issues.map((issue) => issue.code)).toEqual([
      'unknown-fixed-node',
      'ports',
      'compound'
    ])
    await expect(
      createElkLayout({ elk: fake, ports: true }).run(snapshot)
    ).rejects.toBeInstanceOf(ElkLayoutUnsupportedError)
    expect(fake.layout).not.toHaveBeenCalled()
  })

  it('rejects malformed ELK responses instead of inventing positions', async () => {
    const snapshot = pipelineGraph()
    const broken: ElkLayoutEngine = {
      layout: async (graph: ElkJsonNode) => ({
        ...graph,
        children: graph.children!.slice(1)
      })
    }
    await expect(
      createElkLayout({ elk: broken }).run(snapshot)
    ).rejects.toThrow(/every node/)
  })

  it('discards results after abort', async () => {
    const snapshot = pipelineGraph()
    let release!: (value: ElkJsonNode) => void
    const slow: ElkLayoutEngine = {
      layout: () => new Promise((resolve) => (release = resolve))
    }
    const controller = new AbortController()
    const run = createElkLayout({ elk: slow }).run(snapshot, {
      signal: controller.signal
    })
    controller.abort()
    release({ id: 'graphora-root' })
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('commits positions and routes through the public engine contract', async () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
        edges: [
          { id: 'ab', source: 'a', target: 'b', directed: true },
          { id: 'ac', source: 'a', target: 'c', directed: true },
          { id: 'bd', source: 'b', target: 'd', directed: true },
          { id: 'cd', source: 'c', target: 'd', directed: true },
          { id: 'ad', source: 'a', target: 'd', directed: true }
        ]
      },
      layout: createElkLayout({ elk, direction: 'LR' }),
      renderer: new CanvasGraphRenderer(),
      viewport: createViewport({ width: 600, height: 400 })
    })
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
    await engine.runLayout({ output: { edgeRoutes: 'required' } })
    const snapshot = engine.snapshot()
    expect(snapshot.nodes.every((node) => node.position !== null)).toBe(true)
    const a = snapshot.nodes.find((node) => node.id === 'a')!.position!
    const d = snapshot.nodes.find((node) => node.id === 'd')!.position!
    expect(a.x).toBeLessThan(d.x)
    expect(engine.getLayoutArtifacts().edgeRoutes).toHaveLength(5)
    engine.destroy()
  })

  it('runs the same request over the structured-clone worker protocol', async () => {
    const channel = new MessageChannel()
    const port = (p: MessagePort) => ({
      postMessage: (message: unknown) => p.postMessage(message),
      addEventListener: (
        type: 'message',
        listener: (event: { readonly data: unknown }) => void
      ) => p.addEventListener(type, listener as never),
      removeEventListener: (
        type: 'message',
        listener: (event: { readonly data: unknown }) => void
      ) => p.removeEventListener(type, listener as never)
    })
    channel.port1.start()
    channel.port2.start()
    const stop = serveElkLayoutRequests(port(channel.port2), elk)
    const remote = createElkWorkerEngine(port(channel.port1))
    const snapshot = pipelineGraph()
    const geometry = measured(snapshot)
    const context = { geometry, output: { edgeRoutes: 'required' as const } }
    const local = await createElkLayout({ elk }).run(snapshot, context)
    const viaWorker = await createElkLayout({ elk: remote }).run(
      snapshot,
      context
    )
    expect(viaWorker).toEqual(local)
    remote.dispose()
    await expect(remote.layout({ id: 'x' })).rejects.toThrow(/disposed/)
    stop()
    channel.port1.close()
    channel.port2.close()
  })

  it('rejects pending and later requests when the worker cannot start', async () => {
    const worker = Object.assign(new EventTarget(), { postMessage: () => {} })
    const engine = createElkWorkerEngine(worker as never)
    const pending = engine.layout({ id: 'root' })
    worker.dispatchEvent(
      Object.assign(new Event('error'), { message: 'Script not found' })
    )
    await expect(pending).rejects.toThrow(
      'ELK worker failed to start: Script not found'
    )
    await expect(engine.layout({ id: 'root' })).rejects.toThrow(
      'failed to start'
    )
    engine.dispose()
  })
})
