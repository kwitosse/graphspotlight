import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import {
  createCircularLayout,
  createConcentricLayout,
  createDendrogramLayout,
  createGridLayout,
  createRadialLayout,
  type GraphLayout
} from '@graphspotlight/layouts'
import {
  createViewport,
  resolveRenderLabelLayouts,
  type GraphRenderer,
  type PositionedRenderLabel,
  type RenderLabelLayoutOptions,
  type RenderSnapshot,
  type RenderThemeInput
} from '@graphspotlight/renderer'

const WIDTH = 900
const HEIGHT = 700
const measure = (text: string) => ({ width: text.length * 6.5 })
const outside: RenderThemeInput = { label: { placement: 'outside' } }

const ring = (count: number) => ({
  nodes: Array.from({ length: count }, (_, id) => ({
    id,
    label: `Station ${id}`
  })),
  edges: Array.from({ length: count }, (_, id) => ({
    id,
    source: id,
    target: (id * 7 + 3) % count
  }))
})
const tree = (count: number) => ({
  ...ring(count),
  edges: Array.from({ length: count - 1 }, (_, id) => ({
    id,
    source: Math.floor(id / 3),
    target: id + 1
  }))
})

async function draw(layout: GraphLayout, options: GraphEngineOptions = {}) {
  let latest: RenderSnapshot | undefined
  const renderer: GraphRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    pick: () => null,
    render: (snapshot) => {
      latest = snapshot
    }
  }
  const engine = createGraphEngine({
    graph: ring(40),
    theme: outside,
    viewport: createViewport({ width: WIDTH, height: HEIGHT }),
    ...options,
    layout,
    renderer
  })
  await engine.runLayout({ fitToView: { extent: 'rendered', padding: 10 } })
  return {
    engine,
    frame() {
      engine.render()
      return latest!
    }
  }
}

function namesIn(
  snapshot: RenderSnapshot,
  options?: RenderLabelLayoutOptions
): readonly PositionedRenderLabel[] {
  return resolveRenderLabelLayouts(snapshot, measure, options).labels
}

/** The way from the node to its name, and how the text is turned. */
function directions(
  snapshot: RenderSnapshot,
  labels: readonly PositionedRenderLabel[]
) {
  const { center, zoom } = snapshot.viewport
  return new Map(
    labels.map(({ ownerId, position, screenPoint, rotation }) => [
      ownerId,
      {
        way: Math.atan2(
          screenPoint.y - (position.y - center.y) * zoom - HEIGHT / 2,
          screenPoint.x - (position.x - center.x) * zoom - WIDTH / 2
        ),
        rotation
      }
    ])
  )
}

describe('names outside', () => {
  it('shows all 40 names of a circle, along the ray and never upside down', async () => {
    const { frame } = await draw(createCircularLayout())
    const snapshot = frame()
    const names = namesIn(snapshot)
    expect(names).toHaveLength(40)
    for (const [id, { way, rotation }] of directions(snapshot, names)) {
      const node = snapshot.nodes.find((candidate) => candidate.id === id)!
      const ray = Math.atan2(node.position.y, node.position.x)
      const { outward } = snapshot.labels.find(({ ownerId }) => ownerId === id)!
      expect(outward).toBeCloseTo(ray, 6)
      expect(Math.cos(way - ray)).toBeCloseTo(1, 6)
      // The text runs along the ray in one of the two directions.
      expect(Math.abs(Math.cos(rotation! - ray))).toBeCloseTo(1, 6)
      expect(Math.cos(rotation!)).toBeGreaterThanOrEqual(-1e-9)
    }
    const below = await draw(createCircularLayout(), { theme: {} })
    expect(namesIn(below.frame()).length).toBeLessThan(40)
  })

  it('leaves room for them when the view fits the layout', async () => {
    for (const layout of [
      createCircularLayout(),
      createRadialLayout(),
      createDendrogramLayout({ shape: 'radial' }),
      createDendrogramLayout({ direction: 'TB' }),
      createDendrogramLayout({ direction: 'RL' })
    ]) {
      const { frame } = await draw(layout, { graph: tree(40) })
      const names = namesIn(frame(), { mode: 'all' })
      expect(names).toHaveLength(40)
      for (const { screenPoint, screenExtent, textLayout } of names) {
        const { width, height } = screenExtent ?? textLayout
        expect(screenPoint.x - width / 2).toBeGreaterThanOrEqual(0)
        expect(screenPoint.x + width / 2).toBeLessThanOrEqual(WIDTH)
        expect(screenPoint.y - height / 2).toBeGreaterThanOrEqual(0)
        expect(screenPoint.y + height / 2).toBeLessThanOrEqual(HEIGHT)
      }
    }
  })

  it('turns only the nodes at the border of a tree', async () => {
    for (const layout of [
      createRadialLayout(),
      createDendrogramLayout({ shape: 'radial' })
    ]) {
      const { frame } = await draw(layout, { graph: tree(13) })
      const turned = namesIn(frame(), { mode: 'all' })
        .filter(({ rotation }) => rotation !== undefined)
        .map(({ ownerId }) => Number(ownerId))
      expect(turned.sort((a, b) => a - b)).toEqual([
        4, 5, 6, 7, 8, 9, 10, 11, 12
      ])
    }
    const { frame } = await draw(createDendrogramLayout({ direction: 'TB' }), {
      graph: tree(13)
    })
    for (const [id, { way, rotation }] of directions(
      frame(),
      namesIn(frame(), { mode: 'all' })
    )) {
      expect(way).toBeCloseTo(Math.PI / 2)
      expect(rotation).toBe(Number(id) < 4 ? undefined : Math.PI / 2)
    }
  })

  it('keeps names below without a layout that knows where outside is', async () => {
    const { engine, frame } = await draw(createGridLayout())
    expect(namesIn(frame(), { mode: 'all' })[0]!.rotation).toBeUndefined()
    engine.setLayout(createCircularLayout())
    await engine.runLayout()
    expect(namesIn(frame(), { mode: 'all' })[1]!.rotation).toBeDefined()
    engine.setLayout(createGridLayout())
    await engine.runLayout()
    expect(namesIn(frame(), { mode: 'all' })[1]!.rotation).toBeUndefined()
  })

  it('keeps the direction when a node moves, changes or is selected', async () => {
    const { engine, frame } = await draw(createCircularLayout())
    const angle = () => directions(frame(), namesIn(frame())).get(5)?.rotation
    const before = angle()
    expect(before).toBeDefined()
    engine.updateNodePosition(5, { x: 0, y: 0 })
    expect(angle()).toBe(before)
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: [5]
    })
    expect(angle()).toBe(before)
  })

  it('takes another place around the node in placement mode if it must', async () => {
    const { frame } = await draw(createCircularLayout())
    const snapshot = frame()
    // The default time limit leaves names out on a slow machine.
    const options = {
      mode: 'placement',
      minZoom: 0,
      maxPlacementMs: 10_000
    } as const
    const all = resolveRenderLabelLayouts(snapshot, measure, options)
    const turned = all.placementReport!.placements.filter(
      ({ rotation }) => rotation !== undefined
    )
    expect(turned.length).toBeGreaterThan(20)
    const [first] = turned
    const blocked = resolveRenderLabelLayouts(
      snapshot,
      measure,
      options,
      undefined,
      { obstacles: [first!.bounds!] }
    ).labels.find(({ id }) => id === first!.id)
    expect(blocked?.rotation).toBeUndefined()
  })

  it('reports the outer ring of a concentric layout and rejects broken angles', async () => {
    const layout = createConcentricLayout<{ level: number }>({
      metric: ({ data }) => data!.level
    })
    const { engine } = await draw(layout as GraphLayout, {
      graph: {
        nodes: [2, 1, 1, 0, 0, 0].map((level, id) => ({ id, data: { level } }))
      }
    })
    const { positions } = layout.run(engine.snapshot() as never)
    // Without edges, each node is a part of its own.
    expect(positions.every(({ outward }) => outward === undefined)).toBe(true)
    expect(() =>
      engine.applyLayoutResult({
        positions: [
          { id: 0, key: '0', position: { x: 0, y: 0 }, outward: Number.NaN }
        ],
        bounds: null
      })
    ).toThrow('outward')
  })
})

describe('the radial layout of a tree', () => {
  it('keeps branches together by itself, and linked nodes in other graphs', () => {
    const run = (
      graph: ReturnType<typeof ring>,
      options?: Parameters<typeof createRadialLayout>[0]
    ) => {
      const engine = createGraphEngine({ graph })
      return createRadialLayout(options).run(engine.snapshot())
    }
    expect(run(tree(60))).toEqual(run(tree(60), { placement: 'subtree' }))
    expect(run(tree(60))).not.toEqual(run(tree(60), { placement: 'even' }))
    expect(run(ring(20))).toEqual(run(ring(20), { placement: 'links' }))
    expect(run(ring(20), { siblingOrder: 'id' })).toEqual(
      run(ring(20), { placement: 'even', siblingOrder: 'id' })
    )
  })
})
