import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createLayoutPipeline } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveRenderLabelLayouts,
  worldToScreen,
  type RenderSnapshot
} from '@graphspotlight/renderer'

function fixture(renderer?: CanvasGraphRenderer) {
  let rendered!: RenderSnapshot
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'A', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 300, y: 0 } },
        { id: 'c', position: { x: 0, y: 300 } },
        { id: 'd', position: { x: 300, y: 300 } }
      ],
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'cd', source: 'c', target: 'd' }
      ]
    },
    viewport: createViewport({ width: 800, height: 600 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(value) {
        rendered = value
        renderer?.render(value)
      }
    }
  })
  const repair = engine.createLocalArtifactRepair({
    labels: { maxPlacementMs: 1000 }
  })
  const measure = (revision = 0) =>
    engine.setLayoutGeometry(
      engine.createLayoutGeometry({
        metricsRevision: revision,
        measureLabels: () => ({ width: 20, height: 12 })
      })
    )
  const run = async () => {
    await engine.startLayout(repair, {
      output: { edgeRoutes: 'required', labelPlacements: 'required' }
    }).finished
    return engine.getLayoutArtifacts()
  }
  return { engine, repair, measure, run, rendered: () => rendered }
}

describe('local artifact repair integration', () => {
  it('rejects invalid routing limits when the repair is created', () => {
    const { engine } = fixture()
    expect(() =>
      engine.createLocalArtifactRepair({ routing: { clearance: -1 } })
    ).toThrow('clearance must be nonnegative and finite.')
    engine.destroy()
  })
  it('stops a first run that was superseded while the router loaded', async () => {
    const { engine, repair, measure } = fixture()
    measure()
    const context = { geometry: engine.getLayoutGeometry()! }
    const first = repair.run(engine.snapshot(), context)
    const second = repair.run(engine.snapshot(), context)
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    expect((await second).edgeRoutes?.mode).toBe('replace')
    engine.destroy()
  })
  it('repairs a nonincident inserted body and preserves validated routes and label centers', async () => {
    const { engine, repair, measure, run } = fixture()
    measure()
    const camera = engine.getViewport(),
      positions = engine.snapshot().nodes.map((n) => n.position)
    const first = await run()
    expect(first.edgeRoutes).toHaveLength(2)
    expect(first.labelPlacements).toHaveLength(1)
    const center = first.labelPlacements![0].center
    engine.store.addNode({ id: 'blocker', position: { x: 150, y: 0 } })
    measure()
    const second = await run()
    expect(repair.getDiagnostics()?.routing?.edges).toEqual([
      expect.objectContaining({ key: 'ab', status: 'routed' }),
      expect.objectContaining({ key: 'cd', status: 'reused' })
    ])
    expect(second.labelPlacements![0].center).toEqual(center)
    expect(repair.getDiagnostics()?.reusedLabelIds).toContain('node:a:label')
    expect(second.edgeRoutes!.find((r) => r.key === 'ab')!.points).not.toEqual(
      first.edgeRoutes![0].points
    )
    expect(
      engine
        .snapshot()
        .nodes.slice(0, 4)
        .map((n) => n.position)
    ).toEqual(positions)
    expect(engine.getViewport()).toEqual(camera)
    engine.destroy()
  })
  it('replaces a blocked previous center and publishes that center to render consumers', async () => {
    const { engine, repair, measure, run, rendered } = fixture()
    measure()
    const first = await run(),
      old = first.labelPlacements![0].center
    engine.store.addNode({ id: 'blocker', position: old })
    measure()
    const next = await run()
    expect(next.labelPlacements).toHaveLength(1)
    expect(next.labelPlacements![0].center).not.toEqual(old)
    expect(repair.getDiagnostics()?.reusedLabelIds).toEqual([])
    engine.render()
    expect(rendered().labels[0].layoutCenter).toEqual(
      next.labelPlacements![0].center
    )
    engine.destroy()
  })
  it('keeps reference placement independent of camera and invalidates font revision hints', async () => {
    const { engine, repair, measure, run } = fixture()
    measure()
    const first = await run()
    engine.setViewport({ zoom: 0.2, center: { x: 10000, y: -10000 } })
    measure()
    const second = await run()
    expect(second.labelPlacements).toEqual(first.labelPlacements)
    expect(repair.getDiagnostics()?.reusedLabelIds).toHaveLength(1)
    measure(1)
    await run()
    expect(repair.getDiagnostics()?.reusedLabelIds).toEqual([])
    engine.destroy()
  })
  it('projects same-version candidate positions instead of using live engine positions', async () => {
    const { engine, repair, measure } = fixture()
    measure()
    const input = engine.snapshot()
    const candidate = {
      ...input,
      nodes: input.nodes.map((n) =>
        n.key === 'a' ? { ...n, position: { x: -100, y: 0 } } : n
      )
    }
    const result = await repair.run(candidate, {
      geometry: engine.getLayoutGeometry()!
    })
    expect(result.edgeRoutes?.mode).toBe('replace')
    if (result.edgeRoutes?.mode !== 'replace') throw new Error('fixture')
    expect(result.edgeRoutes.items[0].points[0]).toEqual({ x: -100, y: 0 })
    expect(result.labelPlacements?.mode).toBe('replace')
    if (result.labelPlacements?.mode !== 'replace') throw new Error('fixture')
    expect(result.labelPlacements.items[0].center.x).toBe(-100)
    expect(engine.snapshot().nodes[0].position).toEqual({ x: 0, y: 0 })
    engine.destroy()
  })
  it('rejects measurement callback mutation without installing mixed-generation geometry', () => {
    const { engine } = fixture()
    expect(() =>
      engine.createLayoutGeometry({
        measureLabels: () => {
          engine.store.updateNodePosition('a', { x: 100, y: 0 })
          return { width: 20, height: 12 }
        }
      })
    ).toThrow('superseded reentrantly')
    expect(engine.getLayoutGeometry()).toBeNull()
    engine.destroy()
  })
  it('reports bounded route and label fallbacks without claiming suppression', async () => {
    const { engine, measure, rendered } = fixture()
    measure()
    const repair = engine.createLocalArtifactRepair({
      routing: { maxSegmentChecks: 1 },
      labels: { maxPlacementChecks: 1, maxPlacementMs: 1000 }
    })
    await engine.startLayout(repair, {
      output: { edgeRoutes: 'required', labelPlacements: 'required' }
    }).finished
    expect(repair.getDiagnostics()?.fallbackEdgeKeys).toEqual(['ab', 'cd'])
    expect(
      repair
        .getDiagnostics()
        ?.routing?.edges.every((e) => e.status === 'work-limit')
    ).toBe(true)
    expect(repair.getDiagnostics()?.labels.exhausted).toBe('checks')
    expect(repair.getDiagnostics()?.fallbackLabelIds).toEqual(['node:a:label'])
    expect(engine.getLayoutArtifacts().labelPlacements).toEqual([])
    engine.render()
    // Omission leaves a normal renderer fallback label, not suppression.
    expect(rendered().labels).toHaveLength(1)
    expect(rendered().labels[0].layoutCenter).toBeUndefined()
    engine.destroy()
  })

  it('does not publish stale repair after new position ownership', async () => {
    const { engine, repair, measure } = fixture()
    measure()
    const handle = engine.startLayout(repair)
    engine.store.updateNodePosition('a', { x: -50, y: 0 })
    await expect(handle.finished).rejects.toThrow()
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    expect(engine.getLayoutArtifacts().labelPlacements).toBeNull()
    expect(engine.snapshot().nodes[0].position).toEqual({ x: -50, y: 0 })
    engine.destroy()
  })

  it('honors ignored output and rejects foreign same-version identities', async () => {
    const { engine, repair, measure } = fixture()
    measure()
    const result = await repair.run(engine.snapshot(), {
      geometry: engine.getLayoutGeometry()!,
      output: { labelPlacements: 'ignore' }
    })
    expect(result.labelPlacements).toBeUndefined()
    const bodiesOnly = { ...engine.getLayoutGeometry()!, labels: [] }
    const routed = await repair.run(engine.snapshot(), {
      geometry: bodiesOnly,
      output: { edgeRoutes: 'required', labelPlacements: 'ignore' }
    })
    expect(routed.edgeRoutes?.mode).toBe('replace')
    expect(routed.labelPlacements).toBeUndefined()
    const foreign = {
      ...engine.snapshot(),
      edges: engine.snapshot().edges.map((e) => ({ ...e, id: 'foreign' }))
    }
    await expect(
      repair.run(foreign, { geometry: engine.getLayoutGeometry()! })
    ).rejects.toThrow('identities')
    engine.destroy()
  })
  it('uses the accepted world center in drawing, picking and viewport PNG/SVG', async () => {
    const paint: Array<{ text: string; x: number; y: number }> = []
    const metrics = (text: string) => ({
      width: text.length * 8,
      actualBoundingBoxAscent: 9,
      actualBoundingBoxDescent: 3
    })
    const container = {
      style: {},
      appendChild() {},
      removeChild() {},
      ownerDocument: {
        createElement: () => ({
          width: 0,
          height: 0,
          style: {},
          parentNode: null,
          setAttribute() {},
          toDataURL: () => 'data:image/png;base64,ZmFrZQ==',
          getContext: () =>
            new Proxy(
              {
                measureText: metrics,
                fillText: (text: string, x: number, y: number) =>
                  paint.push({ text, x, y })
              },
              {
                get(target, key) {
                  return key in target ? Reflect.get(target, key) : () => {}
                }
              }
            )
        })
      }
    }
    const renderer = new CanvasGraphRenderer({
      pixelRatio: () => 1,
      labels: { mode: 'placement', pickable: true, maxPlacementMs: 1000 }
    })
    renderer.mount(container as unknown as HTMLElement)
    renderer.resize({ width: 800, height: 600 })
    const { engine, measure, run, rendered } = fixture(renderer)
    measure()
    const artifacts = await run()
    const center = artifacts.labelPlacements![0].center
    engine.render()
    const point = worldToScreen(engine.getViewport(), center)
    expect(paint.at(-1)).toEqual({ text: 'A', ...point })
    expect(renderer.pickLabel(point)?.label.id).toBe('node:a:label')
    paint.length = 0
    const png = renderer.exportImage({
      scope: 'viewport',
      pixelRatio: 1,
      padding: 0
    })
    expect(png.type).toBe('image/png')
    expect(paint.at(-1)).toEqual({ text: 'A', ...point })
    const svg = renderer.exportSvg({ scope: 'viewport', padding: 0 })
    const layout = resolveRenderLabelLayouts(rendered(), metrics, {
      mode: 'all'
    }).labels[0]
    expect(layout.screenPoint).toEqual(point)
    expect(svg.svg).toContain(`<text x="${point.x}"`)
    expect(svg.svg).toContain(
      `<tspan x="${point.x}" y="${point.y + layout.textLayout.lines[0].baseline}">A</tspan>`
    )
    expect(engine.getLayoutArtifacts()).toEqual(artifacts)
    engine.destroy()
    renderer.destroy()
  })
  it('checks label-only repair against retained accepted detours', async () => {
    const { engine, repair, measure, run } = fixture()
    measure()
    const first = await run()
    expect(first.labelPlacements![0].center.y).toBeGreaterThan(0)
    const detour = first.edgeRoutes!.map((route) =>
      route.key === 'ab'
        ? {
            ...route,
            points: [
              { x: 0, y: 0 },
              { x: 0, y: 100 },
              { x: 300, y: 100 },
              { x: 300, y: 0 }
            ]
          }
        : route
    )
    engine.applyLayoutResult({
      positions: [],
      bounds: engine.snapshot().bounds,
      provenance: engine.getLayoutGeometry()!.provenance,
      edgeRoutes: { mode: 'replace', items: detour }
    })
    const retained = engine.getLayoutArtifacts().edgeRoutes
    await engine.startLayout(repair, {
      output: { edgeRoutes: 'ignore', labelPlacements: 'required' }
    }).finished
    expect(engine.getLayoutArtifacts().edgeRoutes).toEqual(retained)
    expect(
      engine.getLayoutArtifacts().labelPlacements![0].center.y
    ).toBeLessThan(0)
    expect(repair.getDiagnostics()?.reusedLabelIds).toEqual([])
    expect(repair.getDiagnostics()?.routing).toBeNull()
    engine.destroy()
  })

  it('preserves semantic selection priority while measuring base styles', async () => {
    const { engine, repair, measure, run } = fixture()
    measure()
    const before = engine.getLayoutGeometry()!
    await run()
    engine.setInteractionState({ selectedNodeIds: ['a'] })
    measure()
    expect(engine.getLayoutGeometry()!.nodes).toEqual(before.nodes)
    expect(engine.getLayoutGeometry()!.labels).toEqual(before.labels)
    await run()
    expect(repair.getDiagnostics()?.labels.placements[0].priority).toBe(4)
    expect(repair.getDiagnostics()?.reusedLabelIds).toContain('node:a:label')
    engine.destroy()
  })
  it('shares routing and labeling stages in the existing layout pipeline', async () => {
    const { engine, repair, measure } = fixture()
    measure()
    const pipeline = createLayoutPipeline({
      positions: {
        layout: {
          name: 'local-candidate',
          run: () => ({
            positions: [{ id: 'a', key: 'a', position: { x: -100, y: 0 } }],
            bounds: null
          })
        }
      },
      routing: repair,
      labels: repair
    })
    await engine.startLayout(pipeline, {
      output: { edgeRoutes: 'required', labelPlacements: 'required' }
    }).finished
    const artifacts = engine.getLayoutArtifacts()
    expect(engine.snapshot().nodes[0].position).toEqual({ x: -100, y: 0 })
    expect(artifacts.edgeRoutes![0].points[0]).toEqual({ x: -100, y: 0 })
    expect(artifacts.labelPlacements![0].center.x).toBe(-100)
    expect(artifacts.provenance?.graphVersion).toBe(engine.snapshot().version)
    engine.destroy()
  })
})
