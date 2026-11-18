import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphora/engine'
import { createViewport, type RenderSnapshot } from '@graphora/renderer'

function fixture() {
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
    const foreign = {
      ...engine.snapshot(),
      edges: engine.snapshot().edges.map((e) => ({ ...e, id: 'foreign' }))
    }
    await expect(
      repair.run(foreign, { geometry: engine.getLayoutGeometry()! })
    ).rejects.toThrow('identities')
    engine.destroy()
  })
})
