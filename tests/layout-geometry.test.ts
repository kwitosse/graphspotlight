import { describe, expect, it, vi } from 'vitest'

import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngineLayout
} from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  type LayoutResult
} from '@graphspotlight/layouts'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

function deferred<T>(): {
  readonly promise: Promise<T>
  resolve(value: T): void
  reject(error: unknown): void
} {
  let resolvePromise: (value: T) => void = () => {}
  let rejectPromise: (error: unknown) => void = () => {}
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve
    rejectPromise = reject
  })
  return { promise, resolve: resolvePromise, reject: rejectPromise }
}

function resultFor(snapshot: GraphSnapshot): LayoutResult {
  return {
    positions: snapshot.nodes.map((node, index) => ({
      id: node.id,
      key: node.key,
      position: { x: index * 50, y: index * 20 }
    })),
    bounds:
      snapshot.nodes.length === 0
        ? null
        : { minX: 0, minY: 0, maxX: 50, maxY: 20, width: 50, height: 20 }
  }
}

describe('layout geometry runtime', () => {
  it('accepts Core empty node/owner keys with measurements while retaining strict identity validation', () => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: '', label: 'Empty ID' }] }
    })
    engine.updateNodeMeasurements([{ id: '', width: 100, height: 40 }])
    const base = engine.createLayoutGeometry(),
      node = base.nodes[0]
    const geometry = {
      ...base,
      labels: [
        {
          id: 'node::label',
          ownerType: 'node' as const,
          ownerId: '',
          ownerKey: '',
          size: { width: 60, height: 15 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 }
        }
      ]
    }
    engine.setLayoutGeometry(geometry)
    expect(engine.getLayoutGeometry()?.nodes[0]).toMatchObject({
      id: '',
      key: '',
      size: { width: 100, height: 40 }
    })
    expect(engine.getLayoutGeometry()?.labels[0].ownerKey).toBe('')
    expect(() =>
      engine.setLayoutGeometry({ ...base, nodes: [node, node] })
    ).toThrow(/duplicate/)
    expect(() =>
      engine.setLayoutGeometry({
        ...base,
        nodes: [{ ...node, key: 7 as unknown as string }]
      })
    ).toThrow(/key/)
    expect(() =>
      engine.setLayoutGeometry({ ...base, nodes: [{ ...node, key: 'other' }] })
    ).toThrow(/unknown node/)
    expect(() =>
      engine.setLayoutGeometry({
        ...geometry,
        labels: [{ ...geometry.labels[0], id: '' }]
      })
    ).toThrow()
    expect(() =>
      engine.setLayoutGeometry({
        ...base,
        provenance: { ...base.provenance, view: { id: '', version: 0 } }
      })
    ).toThrow(/view id/)
    engine.destroy()
  })
  it('creates stable rendered body sizes without interaction emphasis', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          {
            id: 'api',
            attributes: {
              [GRAPHORA_STYLE_ATTRIBUTE]: { shape: 'diamond', radius: 24 }
            }
          },
          { id: 'default' }
        ]
      },
      interaction: { hoveredNodeId: 'api' },
      interactionStyles: { hover: { node: { radius: 90 } } }
    })

    const geometry = engine.createLayoutGeometry({
      styleRevision: 'theme-2',
      metricsRevision: 3,
      padding: 6
    })

    expect(geometry).toMatchObject({
      units: 'world',
      provenance: {
        graphVersion: 1,
        styleRevision: 'theme-2',
        metricsRevision: 3
      },
      nodes: [
        {
          id: 'api',
          size: { width: 48, height: 48 },
          padding: { top: 6, right: 6, bottom: 6, left: 6 }
        },
        { id: 'default', size: { width: 32, height: 32 } }
      ],
      labels: []
    })
    expect(Object.isFrozen(geometry)).toBe(true)
    expect(Object.isFrozen(geometry.nodes[0].size)).toBe(true)
  })

  it('installs an isolated frozen copy and clears it on graph changes', () => {
    const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    const geometry = engine.createLayoutGeometry()
    engine.setLayoutGeometry(geometry)

    expect(engine.getLayoutGeometry()).toEqual(geometry)
    expect(engine.getLayoutGeometry()).not.toBe(geometry)
    expect(() =>
      engine.setLayoutGeometry({
        ...geometry,
        provenance: { ...geometry.provenance, graphVersion: 99 }
      })
    ).toThrow('does not match current graph version')

    engine.store.addNode({ id: 'b' })
    expect(engine.getLayoutGeometry()).toBeNull()
  })

  it('passes measured geometry to Dagre and keeps padded boxes separated', async () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          {
            id: 'large',
            attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { radius: 48 } }
          },
          {
            id: 'small',
            attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { radius: 16 } }
          }
        ],
        edges: [{ source: 'large', target: 'small', directed: true }]
      },
      layout: createHierarchicalLayout({ rankSpacing: 30 })
    })
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))

    const application = await engine.runLayout()
    const [large, small] = engine.snapshot().nodes
    const largeBottom = large.position!.y + 48 + 8
    const smallTop = small.position!.y - 16 - 8

    expect(smallTop - largeBottom).toBeCloseTo(30)
    expect(application?.bounds?.height).toBeCloseTo(96 + 16 + 30 + 32 + 16)
    expect(engine.getLayoutGeometry()?.provenance.graphVersion).toBe(
      application?.appliedVersion
    )
  })

  it('promptly marks pending work stale when geometry is replaced', async () => {
    const pending = deferred<LayoutResult>()
    const events: unknown[] = []
    const layout: GraphEngineLayout = {
      name: 'measured-async',
      capabilities: { nodeGeometry: 'optional' },
      run: vi.fn(() => pending.promise)
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout
    })
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    engine.onAnyLifecycle((event) => events.push(event))

    const run = engine.runLayout()
    engine.setLayoutGeometry(
      engine.createLayoutGeometry({ metricsRevision: 'remeasured' })
    )

    await expect(run).rejects.toThrow('layout geometry change')
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'layout:stale',
          reason: 'geometry-changed'
        })
      ])
    )
    pending.resolve(resultFor(engine.snapshot()))
    await Promise.resolve()
    expect(engine.snapshot().nodes[0].position).toBeNull()
  })

  it('does not revive old geometry after a reentrant observer installs a new copy', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const engine = createGraphEngine({ store })
    const oldGeometry = engine.createLayoutGeometry({ metricsRevision: 'old' })
    engine.setLayoutGeometry(oldGeometry)
    const node = store.snapshot().nodes[0]
    store.on('node:positions-updated', (event) => {
      const current = engine.createLayoutGeometry({ metricsRevision: 'new' })
      expect(current.provenance.graphVersion).toBe(event.version)
      engine.setLayoutGeometry(current)
    })

    engine.applyLayoutResult({
      positions: [{ id: node.id, key: node.key, position: { x: 10, y: 20 } }],
      bounds: { minX: -6, minY: 4, maxX: 26, maxY: 36, width: 32, height: 32 },
      provenance: oldGeometry.provenance
    })

    expect(engine.getLayoutGeometry()?.provenance).toMatchObject({
      graphVersion: 2,
      metricsRevision: 'new'
    })
  })

  it('does not revive geometry after a reentrant graph mutation', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const engine = createGraphEngine({ store })
    const geometry = engine.createLayoutGeometry()
    engine.setLayoutGeometry(geometry)
    const node = store.snapshot().nodes[0]
    store.on('node:positions-updated', () => {
      if (store.getNode('b') === undefined) store.addNode({ id: 'b' })
    })

    engine.applyLayoutResult({
      positions: [{ id: node.id, key: node.key, position: { x: 1, y: 2 } }],
      bounds: {
        minX: -15,
        minY: -14,
        maxX: 17,
        maxY: 18,
        width: 32,
        height: 32
      },
      provenance: geometry.provenance
    })

    expect(engine.snapshot().version).toBe(3)
    expect(engine.getLayoutGeometry()).toBeNull()
  })

  it('keeps legacy one-argument layouts and rejects unsupported artifacts atomically', async () => {
    const calls: number[] = []
    const layout: GraphEngineLayout = {
      name: 'legacy',
      run(snapshot) {
        calls.push(snapshot.version)
        return resultFor(snapshot)
      }
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout
    })

    await expect(engine.runLayout()).resolves.toMatchObject({
      appliedNodeCount: 1
    })
    expect(calls).toEqual([1])
    await expect(
      engine.runLayout({ output: { edgeRoutes: 'required' } })
    ).rejects.toThrow('does not support required edge routes')

    const before = engine.snapshot()
    expect(() =>
      engine.applyLayoutResult({
        positions: [],
        bounds: before.bounds,
        edgeRoutes: { mode: 'clear' }
      })
    ).toThrow('Layout artifacts require current geometry provenance.')
    expect(engine.snapshot()).toEqual(before)
  })
})
