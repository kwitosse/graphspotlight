import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  type AdditionalLabel,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import {
  clickEventFromPick,
  contextMenuEventFromPick,
  tooltipEventFromPick,
  hoverTargetFromPick
} from '@graphspotlight/interactions'
import {
  createViewport,
  resolveRenderLabelLayouts,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { pickRenderLabel } from '@graphspotlight/renderer/internal'

const labels: readonly AdditionalLabel[] = [
  {
    id: 'weight',
    ownerType: 'edge',
    ownerId: 'e',
    text: 'Weight: 42',
    screenOffset: { x: 0, y: -30 }
  },
  {
    id: 'role',
    ownerType: 'edge',
    ownerId: 'e',
    text: 'Role: supplier\nFull details',
    screenOffset: { x: 0, y: 30 },
    style: { backgroundFill: '#fff' }
  }
]
const measure = (text: string) => ({ width: Array.from(text).length * 7 })
function harness(options: Partial<GraphEngineOptions> = {}) {
  let frame!: RenderSnapshot
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'A', position: { x: -60, y: 0 } },
        { id: 'b', position: { x: 60, y: 0 } }
      ],
      edges: [{ id: 'e', source: 'a', target: 'b', label: 'Primary' }]
    },
    viewport: createViewport({ width: 500, height: 400 }),
    additionalLabels: labels,
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render(value) {
        frame = value
      },
      pick(point, snapshot) {
        return snapshot
          ? pickRenderLabel(
              point,
              snapshot,
              resolveRenderLabelLayouts(snapshot, measure).labels
            )
          : null
      }
    },
    ...options
  })
  engine.render()
  return { engine, frame: () => frame }
}

describe('additional presentation labels', () => {
  it('renders two independent labels on one edge while preserving primary label/source', () => {
    const { engine, frame } = harness()
    expect(frame().labels.map((label) => label.id)).toEqual([
      'node:a:label',
      'edge:e:label',
      'weight',
      'role'
    ])
    expect(
      frame()
        .labels.slice(-2)
        .every((label) => label.ownerType === 'edge' && label.ownerId === 'e')
    ).toBe(true)
    const source = engine.snapshot()
    const version = source.version
    engine.setAdditionalLabels([{ ...labels[0], text: 'Updated presentation' }])
    engine.render()
    expect(frame().labels.at(-1)?.text).toBe('Updated presentation')
    expect(engine.snapshot()).toEqual(source)
    expect(engine.snapshot().version).toBe(version)
    expect(engine.store.getEdge('e')?.label).toBe('Primary')
    engine.destroy()
  })

  it('keeps supplemental edge labels visible when a style rule hides the primary label', () => {
    const { engine, frame } = harness({
      styleRules: {
        edges: [
          {
            id: 'hide-primary',
            appearance: { label: { visible: false, fill: '#ff0000' } }
          }
        ]
      }
    })
    const edgeLabels = () =>
      frame().labels.filter((label) => label.ownerType === 'edge')
    expect(edgeLabels().map((label) => label.id)).toEqual(['weight', 'role'])
    expect(edgeLabels()[0].style.fill).toBe('#ff0000')
    engine.setAdditionalLabels([
      { ...labels[0], style: { visible: false } },
      labels[1]
    ])
    engine.render()
    expect(edgeLabels().map((label) => label.id)).toEqual(['role'])
    engine.destroy()
  })
  it('copies/freezes configuration without freezing application inputs', () => {
    const offset = { x: 4, y: 8 }
    const style = { maxWidth: 90, fontWeight: '700' }
    const input: AdditionalLabel[] = [
      { ...labels[0], screenOffset: offset, style }
    ]
    const { engine, frame } = harness({ additionalLabels: input })
    input.length = 0
    offset.x = 500
    style.maxWidth = 10
    const saved = engine.getAdditionalLabels()
    expect(saved[0].screenOffset?.x).toBe(4)
    expect(saved[0].style?.maxWidth).toBe(90)
    expect(Object.isFrozen(saved)).toBe(true)
    expect(Object.isFrozen(saved[0].screenOffset)).toBe(true)
    expect(Object.isFrozen(saved[0].style)).toBe(true)
    expect(frame().labels.at(-1)?.screenOffset?.x).toBe(4)
    engine.destroy()
  })
  it.each([
    [{ ...labels[0], id: '' }],
    [{ ...labels[0], id: 'node:future:label' }],
    [labels[0], labels[0]],
    [{ ...labels[0], screenOffset: { x: Infinity, y: 0 } }],
    [{ ...labels[0], style: { maxLines: 0 } }],
    [{ ...labels[0], ownerType: 'other' }],
    [{ ...labels[0], style: { fontSize: 0 } }],
    [{ ...labels[0], ownerId: NaN }],
    Array(1),
    Array(10001)
  ])('rejects malformed replacement atomically %#', (input) => {
    const { engine } = harness()
    const previous = engine.getAdditionalLabels()
    const data = engine.snapshot()
    expect(() =>
      engine.setAdditionalLabels(input as readonly AdditionalLabel[])
    ).toThrow(TypeError)
    expect(engine.getAdditionalLabels()).toBe(previous)
    expect(engine.snapshot()).toEqual(data)
    engine.destroy()
  })
  it('rejects accessor configuration before invoking it', () => {
    const getter = vi.fn(() => 'unsafe')
    const value = { ...labels[0] }
    Object.defineProperty(value, 'id', { get: getter, enumerable: true })
    const { engine } = harness()
    expect(() => engine.setAdditionalLabels([value])).toThrow(TypeError)
    expect(getter).not.toHaveBeenCalled()
    engine.destroy()
  })
  it('reports missing/filtered owners and restores labels when the owner returns', () => {
    const extra: AdditionalLabel = {
      id: 'node-detail',
      ownerType: 'node',
      ownerId: 'a',
      text: 'Details'
    }
    const { engine, frame } = harness({
      additionalLabels: [
        ...labels,
        extra,
        { ...extra, id: 'missing', ownerId: 'unknown' }
      ]
    })
    expect(engine.getAdditionalLabelReport().at(-1)?.status).toBe(
      'owner-missing'
    )
    engine.setViewFilters([
      {
        id: 'only-b',
        kind: 'node-filter',
        predicate: (node) => node.id === 'b'
      }
    ])
    engine.render()
    expect(
      engine
        .getAdditionalLabelReport()
        .find((entry) => entry.id === 'node-detail')?.status
    ).toBe('owner-filtered')
    expect(frame().labels).toEqual([])
    engine.setViewFilters([])
    engine.render()
    expect(frame().labels.some((label) => label.id === 'node-detail')).toBe(
      true
    )
    engine.store.removeNode('a')
    expect(
      engine
        .getAdditionalLabelReport()
        .find((entry) => entry.id === 'node-detail')?.status
    ).toBe('owner-missing')
    engine.destroy()
  })
  it('matches exact numeric/string owner identity', () => {
    const { engine, frame } = harness({
      graph: { nodes: [{ id: 1 }] },
      additionalLabels: [
        { id: 'numeric', ownerType: 'node', ownerId: 1, text: 'Numeric' },
        { id: 'string', ownerType: 'node', ownerId: '1', text: 'String' }
      ]
    })
    expect(frame().labels.map((label) => label.id)).toEqual(['numeric'])
    expect(
      engine.getAdditionalLabelReport().map((entry) => entry.status)
    ).toEqual(['visible', 'owner-missing'])
    engine.destroy()
  })
  it('accepts registered label measurements with exact owner/source provenance and clears them on replacement', () => {
    const { engine } = harness()
    const base = engine.createLayoutGeometry()
    const geometry = {
      ...base,
      labels: [
        {
          id: 'weight',
          ownerType: 'edge' as const,
          ownerId: 'e',
          ownerKey: 'e',
          size: { width: 60, height: 20 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 }
        }
      ]
    }
    engine.setLayoutGeometry(geometry)
    expect(engine.getLayoutGeometry()?.labels[0].id).toBe('weight')
    expect(() =>
      engine.setLayoutGeometry({
        ...geometry,
        labels: [{ ...geometry.labels[0], ownerId: 'wrong' }]
      })
    ).toThrow('unknown or mismatched label')
    engine.setAdditionalLabels([])
    expect(engine.getLayoutGeometry()).toBeNull()
    expect(() => engine.setLayoutGeometry(geometry)).toThrow(
      'unknown or mismatched label'
    )
    engine.store.updateNodePosition('a', { x: -70, y: 0 })
    expect(() => engine.setLayoutGeometry(geometry)).toThrow('graph version')
    engine.destroy()
  })
  it('invalidates pending geometry-dependent layout even without installed geometry', async () => {
    let complete!: (value: { positions: readonly []; bounds: null }) => void
    const layout = {
      name: 'pending',
      capabilities: { nodeGeometry: 'optional' as const },
      run: () =>
        new Promise<{ positions: readonly []; bounds: null }>((resolve) => {
          complete = resolve
        })
    }
    const { engine } = harness({ layout })
    const run = engine.runLayout()
    engine.setAdditionalLabels([])
    complete({ positions: [], bounds: null })
    await expect(run).rejects.toThrow('layout geometry change')
    engine.destroy()
  })
})

describe('shared label offsets and owner picking', () => {
  it('keeps offsets in CSS pixels across zoom and lets explicit artifacts override them', () => {
    const { engine, frame } = harness()
    const input = frame()
    const a = resolveRenderLabelLayouts(input, measure).labels.find(
      (label) => label.id === 'weight'
    )!
    const b = resolveRenderLabelLayouts(
      { ...input, viewport: { ...input.viewport, zoom: 2 } },
      measure
    ).labels.find((label) => label.id === 'weight')!
    expect(a.screenPoint).toEqual(b.screenPoint)
    const override = {
      ...input,
      labels: input.labels.map((label) =>
        label.id === 'weight'
          ? { ...label, layoutCenter: { x: 100, y: 50 } }
          : label
      )
    }
    expect(
      resolveRenderLabelLayouts(override, measure).labels.find(
        (label) => label.id === 'weight'
      )?.screenPoint
    ).toEqual({ x: 350, y: 250 })
    engine.destroy()
  })
  it('uses fixed offset centers in placement mode and suppresses conflicts', () => {
    const { engine, frame } = harness({
      additionalLabels: [
        { ...labels[0], screenOffset: { x: 0, y: -60 } },
        {
          ...labels[0],
          id: 'duplicate-position',
          screenOffset: { x: 0, y: -60 }
        }
      ]
    })
    const input = {
      ...frame(),
      labels: frame().labels.filter((label) => label.screenOffset !== undefined)
    }
    const result = resolveRenderLabelLayouts(input, measure, {
      mode: 'placement',
      maxPlacementMs: 1000
    })
    expect(
      result.placementReport!.placements.map((item) => item.status)
    ).toEqual(['placed', 'conflict'])
    expect(result.labels[0].screenPoint).toEqual({ x: 250, y: 140 })
    engine.destroy()
  })
  it('returns separate identities on the same owner, forwards metadata and preserves owner gestures', () => {
    const { engine, frame } = harness()
    const resolved = resolveRenderLabelLayouts(frame(), measure)
    const picks = resolved.labels
      .filter((label) => label.id === 'weight' || label.id === 'role')
      .map((label) => engine.pick(label.screenPoint)!)
    expect(
      picks.map((pick) => (pick.type === 'edge' ? pick.label?.id : null))
    ).toEqual(['weight', 'role'])
    for (const pick of picks) {
      expect(hoverTargetFromPick(pick)).toMatchObject({
        type: 'edge',
        edgeId: 'e',
        label: { id: pick.type === 'edge' ? pick.label?.id : null }
      })
      expect(clickEventFromPick(pick, frame().viewport)).toMatchObject({
        type: 'edge:clicked',
        edgeId: 'e',
        label: { id: pick.type === 'edge' ? pick.label?.id : null }
      })
      expect(contextMenuEventFromPick(pick, frame().viewport)?.label).toBe(
        pick.type === 'edge' ? pick.label : undefined
      )
      expect(tooltipEventFromPick(pick, frame().viewport)?.label).toBe(
        pick.type === 'edge' ? pick.label : undefined
      )
    }
    engine.destroy()
  })
  it('uses reverse draw order, measured multiline bounds and viewport clipping', () => {
    const { engine, frame } = harness({
      additionalLabels: [
        { ...labels[0], id: 'first' },
        { ...labels[0], id: 'last', text: 'Full\ntext' }
      ]
    })
    const input = frame()
    const resolved = resolveRenderLabelLayouts(input, measure)
    const label = resolved.labels.at(-1)!
    const pick = pickRenderLabel(label.screenPoint, input, resolved.labels)!
    expect(pick.label.id).toBe('last')
    expect(pick.label.text).toBe('Full\ntext')
    expect(pick.label.bounds.bottom - pick.label.bounds.top).toBeCloseTo(
      label.textLayout.height
    )
    expect(Object.isFrozen(pick.label.bounds)).toBe(true)
    expect(pickRenderLabel({ x: -1, y: 10 }, input, resolved.labels)).toBeNull()
    engine.destroy()
  })
  it('skips stale owners and non-finite bounds before returning the top valid label', () => {
    const { engine, frame } = harness()
    const input = frame()
    const layout = resolveRenderLabelLayouts(input, measure).labels.at(-1)!
    const displayed = [
      layout,
      { ...layout, id: 'wrong-owner', ownerId: 'missing' },
      {
        ...layout,
        id: 'non-finite',
        textLayout: { ...layout.textLayout, width: Infinity }
      }
    ]
    const { x, y } = layout.screenPoint
    const right = x + layout.textLayout.width / 2
    const pick = pickRenderLabel({ x: right, y }, input, displayed)
    expect(pick).toMatchObject({
      type: 'edge',
      edgeId: layout.ownerId,
      distance: 0,
      label: { id: layout.id, bounds: { right } }
    })
    expect(pickRenderLabel({ x: right + 0.01, y }, input, displayed)).toBeNull()
    expect(pickRenderLabel({ x: NaN, y }, input, displayed)).toBeNull()
    expect(
      pickRenderLabel({ x, y }, { ...input, edges: [] }, displayed)
    ).toBeNull()
    const invisible = {
      ...input,
      edges: input.edges.map((edge) => ({
        ...edge,
        style: { ...edge.style, opacity: 0 }
      }))
    }
    expect(pickRenderLabel({ x, y }, invisible, displayed)).toBeNull()
    engine.destroy()
  })
  it('does not pick labels suppressed by zoom, visibility, collision or LOD', () => {
    const { engine, frame } = harness()
    const input = frame()
    const hidden = resolveRenderLabelLayouts(input, measure, {
      mode: 'automatic',
      minZoom: 2,
      edgeMinZoom: 2
    })
    expect(hidden.labels).toEqual([])
    expect(pickRenderLabel({ x: 250, y: 170 }, input, hidden.labels)).toBeNull()
    engine.setAdditionalLabels([{ ...labels[0], style: { visible: false } }])
    engine.render()
    expect(frame().labels.some((label) => label.id === 'weight')).toBe(false)
    engine.setAdditionalLabels(labels)
    engine.setDisplayDetail({ mode: 'structure-only' })
    engine.render()
    const minimal = resolveRenderLabelLayouts(frame(), measure)
    expect(minimal.labels).toEqual([])
    expect(
      pickRenderLabel({ x: 250, y: 170 }, frame(), minimal.labels)
    ).toBeNull()
    engine.destroy()
  })
})
