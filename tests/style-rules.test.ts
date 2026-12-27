import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  GraphStyleEvaluationError,
  type GraphStyleRules
} from '@graphspotlight/engine'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  resolveNodeStyle,
  resolveEdgeStyle,
  resolveLabelStyle,
  type GraphRenderer,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

interface Data {
  weight: number
}
function harness(rules: GraphStyleRules<Data, Data> = {}) {
  let frame: RenderSnapshot<Data, Data> | undefined
  const render = vi.fn((snapshot: RenderSnapshot<Data, Data>) => {
    frame = snapshot
  })
  const pick = vi.fn((point: ScreenPoint) => {
    const node = frame?.nodes[0]
    return node
      ? {
          type: 'node' as const,
          nodeId: node.id,
          node,
          screenPoint: point,
          worldPoint: point
        }
      : null
  })
  const renderer: GraphRenderer<Data, Data> = {
    mount: vi.fn(),
    unmount: vi.fn(),
    resize: vi.fn(),
    render,
    pick
  }
  const engine = createGraphEngine<Data, Data>({
    renderer,
    styleRules: rules,
    graph: {
      nodes: [
        { id: 'a', label: 'API', data: { weight: 2 } },
        { id: 'b', label: 'Worker', data: { weight: 4 } }
      ],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          label: 'calls',
          data: { weight: 3 }
        }
      ]
    }
  })
  return {
    engine,
    render,
    pick,
    frame: () => {
      if (!frame) throw new Error('No frame')
      return frame
    }
  }
}

describe('data-driven style rules', () => {
  it('publishes formatted labels, retains paint-only geometry and invalidates wrapping changes', () => {
    const label = {
      maxWidth: 80,
      maxLines: 2,
      lineHeight: 18,
      ellipsis: '',
      direction: 'rtl' as const,
      backgroundPadding: 4,
      backgroundFill: '#fff'
    }
    const { engine, frame } = harness({
      nodes: [{ id: 'labels', appearance: { label } }]
    })
    engine.render()
    expect(frame().labels[0].style).toMatchObject(label)
    const data = engine.snapshot()
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    const geometry = engine.getLayoutGeometry()
    engine.setStyleRules({
      nodes: [
        {
          id: 'labels',
          appearance: { label: { ...label, backgroundFill: '#ddd' } }
        }
      ]
    })
    expect(engine.getLayoutGeometry()).toBe(geometry)
    expect(engine.snapshot()).toEqual(data)
    engine.setStyleRules({
      nodes: [
        { id: 'labels', appearance: { label: { ...label, maxWidth: 90 } } }
      ]
    })
    expect(engine.getLayoutGeometry()).toBeNull()
    expect(engine.snapshot()).toEqual(data)
    engine.destroy()
  })

  it.each([
    { maxLines: 0 },
    { maxLines: 300 },
    { lineHeight: -2 },
    { maxWidth: Infinity },
    { direction: 'auto' },
    { backgroundFill: '' },
    { backgroundPadding: -1 }
  ])('rejects invalid formatted-label rules %j before publication', (label) => {
    const { engine } = harness()
    expect(() =>
      engine.setStyleRules({
        nodes: [{ id: 'labels', appearance: { label } }]
      } as unknown as GraphStyleRules<Data, Data>)
    ).toThrow(TypeError)
    expect(engine.getStyleRules().nodes).toEqual([])
    engine.destroy()
  })
  it('composes ordered node, edge and label rules without source mutation', () => {
    const { engine, frame } = harness({
      nodes: [
        {
          id: 'all',
          appearance: {
            node: { fill: '#ff0000', radius: 8 },
            label: { fill: '#444444' }
          }
        },
        {
          id: 'weighted',
          when: (node) => node.data!.weight > 2,
          appearance: (node) => ({ node: { radius: node.data!.weight * 5 } })
        }
      ],
      edges: [
        {
          id: 'arrow-size',
          appearance: { edge: { shape: 'curve', arrow: { size: 14 } } }
        },
        {
          id: 'line',
          appearance: {
            edge: { curved: false, arrow: { end: false } },
            label: { fontWeight: '700' }
          }
        }
      ]
    })
    const version = engine.store.getVersion()
    engine.render()
    expect(frame().nodes.map((node) => [node.style.fill, node.radius])).toEqual(
      [
        ['#ff0000', 8],
        ['#ff0000', 20]
      ]
    )
    expect(frame().edges[0].style).toMatchObject({
      shape: 'line',
      curved: false,
      arrow: { size: 14, end: false }
    })
    expect(
      frame().labels.find((label) => label.ownerType === 'edge')?.style
        .fontWeight
    ).toBe('700')
    expect(engine.store.getVersion()).toBe(version)
    expect(engine.store.getNode('a')?.attributes).toEqual({})
    engine.destroy()
  })

  it('keeps attributes and interaction overlays above rules and explicit resolver styles above attributes', () => {
    const { engine, frame } = harness({
      nodes: [
        {
          id: 'red',
          appearance: {
            node: { fill: '#ff0000', stroke: '#111111' },
            label: { fill: '#ff0000' }
          }
        }
      ]
    })
    engine.store.updateNodeAttributes('a', {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        fill: '#00ff00',
        label: { fill: '#00ff00' }
      }
    })
    engine.setInteractionState({ selectedNodeIds: ['a'] })
    engine.render()
    expect(frame().nodes[0].style).toMatchObject({
      fill: '#00ff00',
      stroke: '#6d28d9'
    })
    expect(frame().labels[0].style.fill).toBe('#00ff00')
    expect(
      resolveNodeStyle({
        id: 'a',
        baseStyle: { radius: 2 },
        attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { radius: 4 } },
        style: { radius: 6 }
      }).radius
    ).toBe(6)
    expect(
      resolveEdgeStyle({
        id: 'ab',
        baseStyle: { strokeWidth: 2 },
        attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { strokeWidth: 4 } },
        style: { strokeWidth: 6 }
      }).strokeWidth
    ).toBe(6)
    expect(
      resolveLabelStyle({
        ownerType: 'node',
        ownerId: 'a',
        baseStyle: { fontSize: 2 },
        attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { label: { fontSize: 4 } } },
        style: { fontSize: 6 }
      }).fontSize
    ).toBe(6)
    engine.destroy()
  })

  it('reuses callbacks for camera, picking and interaction, but refreshes on data/view changes', () => {
    let multiplier = 5
    const appearance = vi.fn((node: { data?: Data }) => ({
      node: { radius: node.data!.weight * multiplier }
    }))
    const { engine, frame } = harness({ nodes: [{ id: 'size', appearance }] })
    engine.render()
    expect(appearance).toHaveBeenCalledTimes(2)
    engine.setViewport({ zoom: 2 })
    engine.render()
    engine.setInteractionState({ hoveredNodeId: 'a', selectedNodeIds: ['b'] })
    engine.render()
    engine.pick({ x: 0, y: 0 })
    engine.createLayoutGeometry()
    expect(appearance).toHaveBeenCalledTimes(2)
    multiplier = 10
    engine.refreshStyles()
    engine.render()
    expect(appearance).toHaveBeenCalledTimes(4)
    expect(frame().nodes[0].radius).toBe(20)
    engine.store.updateNodeData('a', { weight: 3 })
    engine.render()
    expect(appearance).toHaveBeenCalledTimes(6)
    expect(frame().nodes[0].radius).toBe(30)
    engine.setViewFilters([
      {
        id: 'only-a',
        kind: 'node-filter',
        predicate: (node) => node.id === 'a'
      }
    ])
    engine.render()
    expect(frame().nodes).toHaveLength(1)
    expect(appearance).toHaveBeenCalledTimes(7)
    engine.destroy()
  })

  it('checks a result again when it is no longer plain data', async () => {
    await loadLargeGraphTools()
    class Paint {
      fill = '#00ff00'
    }
    let node: object = { fill: '#00ff00' }
    const { engine, frame } = harness({
      nodes: [{ id: 'paint', appearance: () => ({ node }) }]
    })
    // Large enough to remember what the rules returned.
    engine.store.applyBatch(
      Array.from({ length: 300 }, (_, index) => ({
        type: 'add-node' as const,
        node: { id: `more${index}`, data: { weight: 1 } }
      }))
    )
    engine.render()
    expect(frame().nodes[0].style.fill).toBe('#00ff00')
    node = new Paint()
    engine.store.updateNodeData('a', { weight: 3 })
    expect(() => engine.render()).toThrow('Style rule "paint" failed')
    node = { fill: 7 }
    engine.store.updateNodeData('a', { weight: 4 })
    expect(() => engine.render()).toThrow('Style rule "paint" failed')
    node = { fill: '7' }
    engine.store.updateNodeData('a', { weight: 5 })
    engine.render()
    expect(frame().nodes[0].style.fill).toBe('7')
    engine.destroy()
  })

  it('copies constants and callback results while preserving function identity', () => {
    const node = { fill: '#ff0000' }
    const callbackValue = { edge: { arrow: { size: 17 } } }
    const callback = () => callbackValue
    const rules = {
      nodes: [{ id: 'red', appearance: { node } }],
      edges: [{ id: 'arrow', appearance: callback }]
    }
    const { engine, frame } = harness(rules)
    node.fill = '#000000'
    rules.nodes.length = 0
    engine.render()
    callbackValue.edge.arrow.size = 40
    engine.setInteractionState({ hoveredNodeId: 'a' })
    engine.render()
    expect(frame().nodes[0].style.fill).toBe('#ff0000')
    expect(frame().edges[0].style.arrow.size).toBe(17)
    const config = engine.getStyleRules()
    expect(config.edges[0].appearance).toBe(callback)
    expect(Object.isFrozen(config.nodes)).toBe(true)
    expect(Object.isFrozen(config.nodes[0].appearance)).toBe(true)
    engine.destroy()
    expect(() => engine.getStyleRules()).toThrow()
  })

  it('shares base sizes with geometry, retains paint-only geometry and invalidates size/font changes', () => {
    const { engine, frame } = harness({
      nodes: [{ id: 'size', appearance: { node: { radius: 25 } } }]
    })
    const geometry = engine.createLayoutGeometry()
    engine.setLayoutGeometry(geometry)
    const installed = engine.getLayoutGeometry()
    engine.setStyleRules({
      nodes: [
        { id: 'size', appearance: { node: { radius: 25, fill: '#ff0000' } } }
      ]
    })
    expect(engine.getLayoutGeometry()).toBe(installed)
    expect(engine.getLayoutGeometry()?.provenance).toEqual(geometry.provenance)
    engine.render()
    expect(frame().nodes[0].size).toEqual(geometry.nodes[0].size)
    engine.setStyleRules({
      nodes: [{ id: 'size', appearance: { node: { radius: 35 } } }]
    })
    expect(engine.getLayoutGeometry()).toBeNull()
    const larger = engine.createLayoutGeometry()
    expect(larger.nodes[0].size.width).toBe(70)
    expect(larger.provenance.styleRevision).toBe(1)
    engine.setLayoutGeometry(larger)
    engine.setStyleRules({
      nodes: [
        {
          id: 'size',
          appearance: { node: { radius: 35 }, label: { fontSize: 24 } }
        }
      ]
    })
    expect(engine.getLayoutGeometry()).toBeNull()
    engine.destroy()
  })

  it('retains a previous valid configuration on failed preflight and identifies the failing rule/item', () => {
    const { engine, frame } = harness()
    engine.render()
    const before = frame()
    const config = engine.getStyleRules()
    let failure: unknown
    try {
      engine.setStyleRules({
        nodes: [
          {
            id: 'broken',
            appearance: () => {
              throw new Error('fixture failure')
            }
          }
        ]
      })
    } catch (error) {
      failure = error
    }
    expect(failure).toMatchObject({
      name: 'GraphStyleEvaluationError',
      ruleId: 'broken',
      itemId: 'a',
      itemType: 'node'
    })
    expect(engine.getStyleRules()).toBe(config)
    engine.render()
    expect(frame()).toEqual(before)
    engine.destroy()
  })

  it('fails closed after a data-triggered error, caches failure and recovers with valid rules', () => {
    const appearance = vi.fn((node: { data?: Data }) => {
      if (node.data!.weight < 0) throw new Error('negative')
      return { node: { radius: node.data!.weight } }
    })
    const { engine, render, pick } = harness({
      nodes: [{ id: 'size', appearance }]
    })
    const errors: unknown[] = []
    engine.onLifecycle('render:error', (event) => errors.push(event.error))
    engine.render()
    engine.store.updateNodeData('a', { weight: -1 })
    expect(() => engine.render()).toThrow(GraphStyleEvaluationError)
    expect(render).toHaveBeenCalledTimes(1)
    expect(errors).toHaveLength(1)
    expect(engine.pick({ x: 0, y: 0 })).toBeNull()
    expect(engine.pick({ x: 0, y: 0 })).toBeNull()
    expect(pick).not.toHaveBeenCalled()
    expect(() => engine.createLayoutGeometry()).toThrow(
      GraphStyleEvaluationError
    )
    expect(appearance).toHaveBeenCalledTimes(3)
    engine.setStyleRules({})
    engine.render()
    expect(render).toHaveBeenCalledTimes(2)
    engine.destroy()
  })

  it.each([
    null,
    { nodes: null },
    { nodes: {} },
    { other: [] },
    { nodes: [{ id: 'x', appearance: { node: { radius: NaN } } }] },
    { nodes: [{ id: 'x', appearance: { node: { opacity: 2 } } }] },
    { nodes: [{ id: 'x', appearance: { node: { shape: 'star' } } }] },
    { nodes: [{ id: 'x', appearance: { node: { typo: 2 } } }] },
    {
      nodes: [
        { id: 'x', appearance: {} },
        { id: 'x', appearance: {} }
      ]
    }
  ])('rejects invalid configuration %j', (rules) => {
    const { engine } = harness()
    expect(() =>
      engine.setStyleRules(rules as unknown as GraphStyleRules<Data, Data>)
    ).toThrow(TypeError)
    engine.destroy()
  })

  it.each([
    () => Promise.resolve({ node: { radius: 4 } }),
    () => ({ node: { radius: -1 } }),
    () => ({ label: { fontSize: Infinity } })
  ])(
    'rejects invalid callback output without publishing a partial configuration',
    (appearance) => {
      const { engine } = harness()
      expect(() =>
        engine.setStyleRules({
          nodes: [{ id: 'invalid', appearance }]
        } as unknown as GraphStyleRules<Data, Data>)
      ).toThrow(GraphStyleEvaluationError)
      expect(engine.getStyleRules().nodes).toEqual([])
      engine.destroy()
    }
  )

  it('supports null/undefined callback no-ops and rejects asynchronous predicates', () => {
    const { engine, frame } = harness({
      nodes: [
        { id: 'skip', appearance: () => null },
        { id: 'also-skip', appearance: () => undefined }
      ]
    })
    engine.render()
    expect(frame().nodes).toHaveLength(2)
    expect(() =>
      engine.setStyleRules({
        nodes: [
          { id: 'async', when: () => Promise.resolve(true), appearance: {} }
        ]
      } as unknown as GraphStyleRules<Data, Data>)
    ).toThrow(GraphStyleEvaluationError)
    engine.destroy()
  })

  it('detects reentrant style reads even with an already-cached render frame', () => {
    const { engine } = harness()
    engine.render()
    expect(() =>
      engine.setStyleRules({
        nodes: [
          {
            id: 'recursive',
            appearance: () => {
              engine.pick({ x: 0, y: 0 })
              return {}
            }
          }
        ]
      })
    ).toThrow(GraphStyleEvaluationError)
    engine.destroy()
  })

  it('detects source mutation inside a callback without claiming to undo external side effects', () => {
    const { engine } = harness()
    expect(() =>
      engine.setStyleRules({
        nodes: [
          {
            id: 'impure',
            appearance: () => {
              engine.store.updateNodeData('a', { weight: 50 })
              return {}
            }
          }
        ]
      })
    ).toThrow(GraphStyleEvaluationError)
    expect(engine.store.getNode('a')?.data?.weight).toBe(50)
    expect(engine.getStyleRules().nodes).toEqual([])
    engine.destroy()
  })
  it('preserves route artifacts for paint changes and clears them when measured radii change', () => {
    const { engine } = harness()
    engine.store.updateNodePosition('a', { x: 0, y: 0 })
    engine.store.updateNodePosition('b', { x: 50, y: 50 })
    const geometry = engine.createLayoutGeometry()
    engine.setLayoutGeometry(geometry)
    engine.applyLayoutResult({
      positions: [],
      bounds: engine.snapshot().bounds,
      provenance: geometry.provenance,
      edgeRoutes: {
        mode: 'replace',
        items: [
          {
            id: 'ab',
            key: 'ab',
            kind: 'polyline',
            points: [
              { x: 0, y: 0 },
              { x: 50, y: 50 }
            ]
          }
        ]
      }
    })
    const artifacts = engine.getLayoutArtifacts()
    engine.setStyleRules({
      nodes: [{ id: 'paint', appearance: { node: { fill: '#ff0000' } } }]
    })
    expect(engine.getLayoutArtifacts()).toBe(artifacts)
    engine.setStyleRules({
      nodes: [{ id: 'size', appearance: { node: { radius: 40 } } }]
    })
    expect(engine.getLayoutArtifacts().edgeRoutes).toBeNull()
    engine.destroy()
  })

  it('stales pending geometry-dependent layout work after a size-rule change', async () => {
    let resolve!: (
      value: import('@graphspotlight/layouts').LayoutResult
    ) => void
    const pending = new Promise<import('@graphspotlight/layouts').LayoutResult>(
      (done) => {
        resolve = done
      }
    )
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout: {
        name: 'waiting',
        capabilities: { nodeGeometry: 'optional' },
        run: () => pending
      }
    })
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    const run = engine.runLayout()
    engine.setStyleRules({
      nodes: [{ id: 'size', appearance: { node: { radius: 40 } } }]
    })
    await expect(run).rejects.toThrow('layout geometry change')
    resolve({
      positions: [{ id: 'a', key: 'a', position: { x: 90, y: 90 } }],
      bounds: null
    })
    await Promise.resolve()
    expect(engine.store.getNode('a')?.position).toBeNull()
    engine.destroy()
  })

  it('detects view changes and disposal from callbacks', () => {
    const { engine } = harness()
    expect(() =>
      engine.setStyleRules({
        nodes: [
          {
            id: 'change-view',
            appearance: () => {
              engine.setViewFilters([
                { id: 'filter', kind: 'node-filter', predicate: () => true }
              ])
              return {}
            }
          }
        ]
      })
    ).toThrow(GraphStyleEvaluationError)
    expect(() =>
      engine.setStyleRules({
        nodes: [
          {
            id: 'dispose',
            appearance: () => {
              engine.destroy()
              return {}
            }
          }
        ]
      })
    ).toThrow(GraphStyleEvaluationError)
    expect(() => engine.render()).toThrow()
  })
  it('does not repeat an impure accepted callback against the view its mutation created', () => {
    let mutate = false
    const callback = vi.fn(() => {
      if (mutate) engine.store.updateNodeData('a', { weight: 20 })
      return { node: { fill: '#2563eb' } }
    })
    const { engine } = harness({
      nodes: [{ id: 'bad-after-change', appearance: callback }]
    })
    engine.render()
    mutate = true
    engine.store.updateNodeData('a', { weight: 10 })
    expect(() => engine.render()).toThrow(GraphStyleEvaluationError)
    const calls = callback.mock.calls.length
    expect(() => engine.render()).toThrow(GraphStyleEvaluationError)
    expect(engine.pick({ x: 0, y: 0 })).toBeNull()
    expect(callback).toHaveBeenCalledTimes(calls)
    mutate = false
    engine.refreshStyles()
    engine.render()
    engine.destroy()
  })
})
