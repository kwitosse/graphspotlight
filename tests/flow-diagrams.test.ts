import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import {
  createFlowVisuals,
  createGraphEngine,
  type FlowVisualOptions,
  type FlowVisuals
} from '@graphspotlight/engine'
import {
  createChordLayout,
  createGridLayout,
  createSankeyLayout,
  isSameLayoutConfiguration,
  type ChordLayoutOptions,
  type FlowArc,
  type FlowBand,
  type FlowLayout,
  type FlowRibbon,
  type GraphLayout,
  type LayoutResult,
  type SankeyLayoutOptions
} from '@graphspotlight/layouts'
import {
  createViewport,
  type CanvasVisualsOptions,
  type RenderSnapshot
} from '@graphspotlight/renderer'

interface Part {
  stage?: string
}
interface Amount {
  tons: number
}

/** A graph from lines such as `a>b 5`. */
function amounts(
  text: string,
  data: Record<string, Part> = {}
): RawGraph<Part, Amount> {
  const lines = text.split(', ').map((line) => line.split(/[> ]/))
  return {
    nodes: [
      ...new Set([...Object.keys(data), ...lines.flatMap(([a, b]) => [a!, b!])])
    ].map((id) => ({ id, data: data[id] ?? {} })),
    edges: lines.map(([source, target, tons]) => ({
      id: `${source}>${target}`,
      source: source!,
      target: target!,
      data: { tons: Number(tons) }
    }))
  }
}
const snapshotOf = (graph: RawGraph<Part, Amount>) =>
  createGraphStore<Part, Amount>(graph).snapshot()
const sankey = (options: Partial<SankeyLayoutOptions<Part, Amount>> = {}) =>
  createSankeyLayout<Part, Amount>({ value: 'tons', ...options })
const chord = (options: Partial<ChordLayoutOptions<Part, Amount>> = {}) =>
  createChordLayout<Part, Amount>({ value: 'tons', ...options })

function boxesOf(result: LayoutResult) {
  return new Map(
    result.positions.map(({ id, position: { x, y }, nodeSize }) => {
      const { width, height } = nodeSize!
      return [
        String(id),
        {
          left: x - width / 2,
          right: x + width / 2,
          top: y - height / 2,
          bottom: y + height / 2,
          height,
          width
        }
      ]
    })
  )
}
const bandsOf = (layout: FlowLayout<Part, Amount>) =>
  new Map(
    layout.getFlows().map((flow) => {
      if (flow.kind !== 'band') throw new Error('Expected a band.')
      return [String(flow.id), flow as FlowBand]
    })
  )
const ribbonsOf = (layout: FlowLayout<Part, Amount>) =>
  new Map(
    layout.getFlows().map((flow) => {
      if (flow.kind !== 'ribbon') throw new Error('Expected a ribbon.')
      return [String(flow.id), flow as FlowRibbon]
    })
  )
const arcsOf = (layout: FlowLayout<Part, Amount>) =>
  new Map(layout.getArcs().map((arc: FlowArc) => [String(arc.id), arc]))

function random(seed: number) {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}
function network(seed: number, cycles: boolean): RawGraph<Part, Amount> {
  const next = random(seed)
  const pick = (limit: number) => Math.floor(next() * limit)
  return {
    nodes: Array.from({ length: 24 }, (_, id) => ({ id, data: {} })),
    edges: Array.from({ length: 45 }, () => {
      const [a, b] = [pick(24), pick(24)]
      return {
        source: cycles ? a : Math.min(a, b),
        target: cycles ? b : Math.max(a, b),
        data: { tons: pick(30) }
      }
    })
  }
}

const income = 'job>all 30, rent>all 10, all>home 25, all>food 15'

describe('Sankey layout', () => {
  it('makes bars and bands as thick as their amounts', () => {
    const layout = sankey({ breadth: 400, barWidth: 10 })
    const boxes = boxesOf(layout.run(snapshotOf(amounts(income))))
    expect(boxes.get('all')).toMatchObject({ width: 10 })
    expect(boxes.get('all')!.height).toBeCloseTo(400)
    expect(boxes.get('food')!.height).toBeCloseTo(150)
    const bands = bandsOf(layout)
    expect(bands.get('job>all')).toMatchObject({ value: 30, vertical: false })
    expect(bands.get('job>all')!.width).toBeCloseTo(300)
    // The bands fill the bar from its top to its bottom, one after the other.
    const all = boxes.get('all')!
    for (const [first, second, end] of [
      ['job>all', 'rent>all', -1],
      ['all>home', 'all>food', 0]
    ] as const) {
      const ends = [first, second]
        .map((id) => ({ at: bands.get(id)!.points.at(end)!.y, id }))
        .sort((a, b) => a.at - b.at)
      let top = all.top
      for (const { at, id } of ends) {
        const { width } = bands.get(id)!
        expect(at - width / 2).toBeCloseTo(top)
        top += width
      }
      expect(top).toBeCloseTo(all.bottom)
    }
  })

  it.each([
    [1, false],
    [2, false],
    [3, true],
    [4, true]
  ])('keeps bars apart and bands beside them: graph %i', (seed, cycles) => {
    const layout = sankey({ nodeGap: 20 })
    const snapshot = snapshotOf(network(seed, cycles))
    const result = layout.run(snapshot)
    const boxes = [...boxesOf(result)]
    for (const [index, [, a]] of boxes.entries())
      for (const [, b] of boxes.slice(0, index))
        if (a.left < b.right && b.left < a.right)
          expect(
            Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom)
          ).toBeGreaterThan(19.99)
    const { minX, minY, maxX, maxY } = result.bounds!
    for (const { points, width } of bandsOf(layout).values()) {
      points.forEach(({ x, y }, index) => {
        expect(x).toBeGreaterThanOrEqual(minX - 1e-6)
        expect(x).toBeLessThanOrEqual(maxX + 1e-6)
        expect(y - width / 2).toBeGreaterThanOrEqual(minY - 1e-6)
        expect(y + width / 2).toBeLessThanOrEqual(maxY + 1e-6)
        if (index === 0 || index === points.length - 1) return
        for (const [, box] of boxes)
          if (x > box.left - 1 && x < box.right + 1)
            expect(
              y + width / 2 < box.top + 1e-6 ||
                y - width / 2 > box.bottom - 1e-6
            ).toBe(true)
      })
    }
    expect(layout.run(snapshot)).toEqual(result)
  })

  it('leads the smallest amount of a cycle back below the picture', () => {
    const layout = sankey()
    const boxes = boxesOf(
      layout.run(snapshotOf(amounts('c>a 2, a>b 9, b>c 8, a>a 50')))
    )
    expect(boxes.get('a')!.left).toBeLessThan(boxes.get('b')!.left)
    expect(boxes.get('b')!.left).toBeLessThan(boxes.get('c')!.left)
    // The loop of a node does not count.
    expect(boxes.get('a')!.height).toBeCloseTo(boxes.get('b')!.height)
    const bands = bandsOf(layout)
    expect(bands.has('a>a')).toBe(false)
    const { points, turnRadius, width } = bands.get('c>a')!
    expect(points).toHaveLength(6)
    expect(points[1]!.x).toBe(points[2]!.x)
    expect(points[2]!.y).toBe(points[3]!.y)
    expect(points[2]!.y - width / 2).toBeGreaterThan(
      Math.max(...[...boxes.values()].map(({ bottom }) => bottom))
    )
    expect(turnRadius).toBeGreaterThan(width / 2)
  })

  it('aligns nodes that fit into several columns', () => {
    const graph = snapshotOf(amounts('a>b 1, b>c 1, a>end 1, start>c 1'))
    const at = (options: Partial<SankeyLayoutOptions<Part, Amount>>) => {
      const boxes = boxesOf(sankey(options).run(graph))
      return (id: string) => Math.round(boxes.get(id)!.left)
    }
    const justify = at({})
    expect(justify('end')).toBe(justify('c'))
    expect(justify('start')).toBe(justify('a'))
    const start = at({ align: 'start' })
    expect(start('end')).toBe(start('b'))
    const end = at({ align: 'end' })
    expect(end('start')).toBe(end('b'))
    expect(end('end')).toBe(end('c'))
  })

  it('takes columns from the data', () => {
    const graph = snapshotOf(
      amounts('a>b 1, b>c 1', {
        a: { stage: 'two' },
        b: { stage: 'one' },
        c: { stage: 'two' }
      })
    )
    const layout = sankey({
      column: 'stage',
      columnOrder: ['one', 'two'],
      columnGap: 90
    })
    const boxes = boxesOf(layout.run(graph))
    expect(boxes.get('a')!.left).toBe(boxes.get('c')!.left)
    expect(boxes.get('b')!.left).toBeLessThan(boxes.get('a')!.left)
    expect(bandsOf(layout).get('b>c')!.points).toHaveLength(2)
    expect(bandsOf(layout).get('a>b')!.points).toHaveLength(6)
  })

  it.each([
    ['LR', 'x', 1],
    ['RL', 'x', -1],
    ['TB', 'y', 1],
    ['BT', 'y', -1]
  ] as const)('reads in the direction %s', (direction, axis, sign) => {
    const layout = sankey({ direction })
    const result = layout.run(snapshotOf(amounts('a>b 3, b>c 2')))
    const at = new Map(
      result.positions.map(({ id, position }) => [id, position[axis] * sign])
    )
    expect(at.get('a')).toBeLessThan(at.get('b')!)
    expect(at.get('b')).toBeLessThan(at.get('c')!)
    const { points, vertical } = bandsOf(layout).get('a>b')!
    expect(vertical).toBe(axis === 'y')
    expect(points[0]![axis] * sign).toBeLessThan(points[1]![axis] * sign)
    // Names stand outside at the start and after the bars elsewhere.
    expect(result.positions.map(({ outward }) => outward)).toEqual(
      axis === 'y'
        ? [undefined, undefined, undefined]
        : sign === 1
          ? [Math.PI, 0, 0]
          : [0, Math.PI, Math.PI]
    )
  })

  it('keeps a fixed scale and shows nodes without an amount', () => {
    const layout = sankey({ scale: 5 })
    const boxes = boxesOf(layout.run(snapshotOf(amounts('a>b 3, b>c 0'))))
    expect(boxes.get('a')!.height).toBeCloseTo(15)
    expect(boxes.get('c')!.height).toBeGreaterThan(0)
    expect(bandsOf(layout).has('b>c')).toBe(false)
    const empty = sankey().run(snapshotOf(amounts('a>b 0')))
    expect(Number.isFinite(empty.bounds!.width)).toBe(true)
  })

  it('forgets its bands when the graph is empty', () => {
    for (const layout of [sankey(), chord()]) {
      layout.run(snapshotOf(amounts('a>b 3')))
      expect(layout.getFlows()).toHaveLength(1)
      layout.run(snapshotOf({ nodes: [], edges: [] }))
      expect(layout.getFlows()).toEqual([])
      expect(layout.getArcs()).toEqual([])
    }
  })

  it('rejects amounts and options it cannot use', () => {
    const graph = snapshotOf(amounts('a>b 3'))
    for (const create of [createSankeyLayout, createChordLayout]) {
      expect(() =>
        create<Part, Amount>({ value: 'gone' as never }).run(graph)
      ).toThrow('value of edge a>b')
      expect(() => create({ value: () => -1 }).run(graph)).toThrow('at least 0')
    }
    expect(() => sankey({ breadth: 0 })).toThrow('breadth')
    expect(() => sankey({ scale: -1 })).toThrow('scale')
    expect(() => sankey({ align: 'middle' as 'end' })).toThrow('align')
    expect(() => chord({ radius: 10, ringWidth: 20 })).toThrow('ringWidth')
    expect(isSameLayoutConfiguration(sankey(), sankey())).toBe(true)
    expect(isSameLayoutConfiguration(sankey(), sankey({ scale: 2 }))).toBe(
      false
    )
  })
})

describe('chord layout', () => {
  const trade = 'a>b 30, b>a 10, b>c 20, c>a 5, c>c 15'

  it('shares the ring by amount', () => {
    const layout = chord({ radius: 200, ringWidth: 20, nodeGap: 10 })
    const result = layout.run(snapshotOf(amounts(trade)))
    const arcs = arcsOf(layout)
    const length = (id: string) =>
      arcs.get(id)!.endAngle - arcs.get(id)!.startAngle
    expect(arcs.get('a')).toMatchObject({
      value: 45,
      innerRadius: 180,
      outerRadius: 200
    })
    expect(length('a') / length('b')).toBeCloseTo(45 / 60)
    expect(length('a') / length('c')).toBeCloseTo(45 / 40)
    expect(length('a') + length('b') + length('c')).toBeCloseTo(
      2 * Math.PI - 3 * 0.05
    )
    expect(result.bounds).toMatchObject({ width: 400, height: 400 })
    for (const { id, position, outward } of result.positions) {
      expect(Math.hypot(position.x, position.y)).toBeCloseTo(190)
      expect(Math.cos(outward!)).toBeCloseTo(position.x / 190)
      expect(arcs.get(String(id))!.center.x).toBeCloseTo(-position.x)
    }
  })

  it('gives every ribbon its own part of both nodes', () => {
    const layout = chord()
    layout.run(snapshotOf(amounts(trade)))
    const arcs = arcsOf(layout)
    const parts = new Map<string, (readonly [number, number])[]>()
    const ribbons = ribbonsOf(layout)
    for (const [id, { sourceAngles, targetAngles, value }] of ribbons) {
      const [source, target] = id.split('>') as [string, string]
      expect(sourceAngles[1] - sourceAngles[0]).toBeCloseTo(
        targetAngles[1] - targetAngles[0]
      )
      expect(value).toBeGreaterThan(0)
      parts.set(source, [...(parts.get(source) ?? []), sourceAngles])
      if (source !== target)
        parts.set(target, [...(parts.get(target) ?? []), targetAngles])
    }
    for (const [id, list] of parts) {
      let at = arcs.get(id)!.startAngle
      for (const [from, to] of list.sort((a, b) => a[0] - b[0])) {
        expect(from).toBeCloseTo(at)
        at = to
      }
      expect(at).toBeCloseTo(arcs.get(id)!.endAngle)
    }
    // Both ways between two nodes lie side by side and do not cross.
    const there = ribbons.get('a>b')!
    const back = ribbons.get('b>a')!
    expect(there.sourceAngles[0] < back.targetAngles[0]).toBe(
      there.targetAngles[0] > back.sourceAngles[0]
    )
  })

  it('sorts the nodes clockwise from the top', () => {
    const layout = chord({ order: 'stage' })
    layout.run(
      snapshotOf(amounts('a>b 1', { a: { stage: '2' }, b: { stage: '1' } }))
    )
    const arcs = arcsOf(layout)
    expect(arcs.get('b')!.startAngle).toBeCloseTo(-Math.PI / 2)
    expect(arcs.get('a')!.startAngle).toBeGreaterThan(arcs.get('b')!.endAngle)
  })
})

type Scene = RenderSnapshot<Part, Amount>
async function draw(
  layout: GraphLayout<Part, Amount>,
  graph: RawGraph<Part, Amount>
) {
  const store = createGraphStore<Part, Amount>(graph)
  let painted: Scene | undefined
  const engine = createGraphEngine<Part, Amount>({
    store,
    layout,
    resizeObserverFactory: null,
    renderer: {
      mount() {},
      resize() {},
      render: (snapshot) => void (painted = snapshot),
      unmount() {},
      pick: () => null,
      destroy() {}
    }
  })
  engine.mount({} as HTMLElement)
  await engine.runLayout()
  engine.resize({ width: 600, height: 400 })
  engine.setViewport({ zoom: 0.5, center: { x: 10, y: 20 } })
  return {
    engine,
    store,
    scene() {
      engine.render()
      return painted!
    }
  }
}
type Visuals = Required<CanvasVisualsOptions<Part, Amount>>
function edgeOf(visuals: Visuals, scene: Scene, id: string) {
  const edge = scene.edges.find((item) => item.id === id)!
  const visual = visuals.edge(edge, scene)!
  const context = {
    edge,
    snapshot: scene,
    geometry: undefined as never,
    invalidate() {}
  }
  return {
    visual,
    bounds: visual.bounds(context),
    marks: visual.svg!(context),
    hit: (point: Point) => visual.hitTest(point, context),
    draw: (canvas: CanvasRenderingContext2D) => visual.draw(canvas, context)
  }
}
const toScreen = ({ x, y }: Point): Point => ({
  x: (x - 10) * 0.5 + 300,
  y: (y - 20) * 0.5 + 200
})

describe('sizes from a layout', () => {
  it('draws the bars and gives the nodes their own size back later', async () => {
    const graph = amounts(income)
    const { engine, scene: paint } = await draw(sankey(), {
      ...graph,
      nodes: graph.nodes.map((node) => ({
        ...node,
        attributes: {
          [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 30, height: 20 }
        }
      }))
    })
    const sizeOf = (id: string) => {
      const { size } = paint().nodes.find((node) => node.id === id)!
      return [Math.round(size.width), Math.round(size.height)]
    }
    expect(sizeOf('all')).toEqual([16, 400])
    expect(sizeOf('food')).toEqual([16, 150])
    // Another layout works with the sizes from the data.
    expect(engine.createLayoutGeometry().nodes[0]!.size.width).toBe(30)
    const { positions } = (await engine.runLayout())!.result
    engine.applyLayoutResult({
      positions: positions.map(({ id, key, position }) => ({
        id,
        key,
        position
      })),
      bounds: null
    })
    expect(sizeOf('all')).toEqual([30, 20])
    await engine.runLayout()
    expect(sizeOf('all')).toEqual([16, 400])
    engine.setLayout(createGridLayout())
    await engine.runLayout()
    expect(sizeOf('all')).toEqual([30, 20])
    engine.destroy()
  })

  it('fits the whole diagram into the view', async () => {
    for (const layout of [sankey({ breadth: 900 }), chord({ radius: 600 })]) {
      const { engine } = await draw(layout, amounts('a>b 5, b>a 4, a>c 3'))
      const { bounds } = (await engine.runLayout({ fitToView: true }))!
      const { zoom, center } = engine.getViewport()
      expect(bounds!.height * zoom).toBeLessThanOrEqual(400)
      expect(bounds!.width * zoom).toBeLessThanOrEqual(600)
      expect(
        Math.abs(center.y - (bounds!.minY + bounds!.maxY) / 2)
      ).toBeLessThan(bounds!.height / 4)
      engine.destroy()
    }
  })

  it('rejects a size that is not a number', () => {
    const engine = createGraphEngine({
      store: createGraphStore({ nodes: [{ id: 'a' }], edges: [] })
    })
    expect(() =>
      engine.applyLayoutResult({
        positions: [
          {
            id: 'a',
            key: 'a' as never,
            position: { x: 0, y: 0 },
            nodeSize: { width: NaN, height: 1 }
          }
        ],
        bounds: null
      })
    ).toThrow('nodeSize')
    engine.destroy()
  })
})

describe('flows of the last run', () => {
  it('names the edge and the places of its nodes', () => {
    const graph = snapshotOf(amounts('a>b 3'))
    const edgeKey = graph.edges[0]!.key
    const run = (layout: GraphLayout<Part, Amount>) => {
      const result = layout.run(graph) as LayoutResult
      return (id: string) =>
        result.positions.find((node) => node.id === id)!.position
    }
    const lanes = sankey()
    const inLanes = run(lanes)
    const band = bandsOf(lanes).get('a>b')!
    expect([band.kind, band.key]).toEqual(['band', edgeKey])
    expect([band.source, band.target]).toEqual([inLanes('a'), inLanes('b')])
    const ring = chord()
    const onRing = run(ring)
    const ribbon = ribbonsOf(ring).get('a>b')!
    expect([ribbon.kind, ribbon.key]).toEqual(['ribbon', edgeKey])
    expect([ribbon.source, ribbon.target]).toEqual([onRing('a'), onRing('b')])
    expect(arcsOf(ring).get('a')!.key).toBe(graph.nodes[0]!.key)
  })
})

describe('flow visuals', () => {
  it('draws and picks a band at its place', async () => {
    const layout = sankey()
    const { engine, scene: paint } = await draw(layout, amounts(income))
    const visuals: Visuals = createFlowVisuals<Amount>({ layout })
    const scene = paint()
    const { bounds, marks, hit } = edgeOf(visuals, scene, 'all>food')
    const band = bandsOf(layout).get('all>food')!
    const start = toScreen(band.points[0]!)
    const end = toScreen(band.points.at(-1)!)
    expect(bounds.minX).toBeLessThan(start.x)
    expect(bounds.maxX).toBeGreaterThan(end.x)
    expect(marks).toHaveLength(1)
    expect(marks[0]).toMatchObject({
      type: 'path',
      fill: scene.nodes.find(({ id }) => id === 'all')!.style.fill,
      opacity: 0.45
    })
    const half = (band.width * 0.5) / 2
    expect(hit({ x: start.x + 1, y: start.y })).toBeLessThan(1)
    expect(hit({ x: start.x + 1, y: start.y + half - 1 })).toBeLessThan(1)
    expect(hit({ x: start.x + 1, y: start.y + half + 2 })).toBeGreaterThan(3)
    expect(hit({ x: start.x + 1, y: start.y + half + 9 })).toBe(false)
    expect(visuals.node(scene.nodes[0]!, scene)).toBeNull()
    engine.destroy()
  })

  it('takes the bands along when a node moves', async () => {
    const layout = sankey()
    const {
      engine,
      store,
      scene: paint
    } = await draw(layout, amounts('a>b 9, b>c 8, c>a 2'))
    const visuals: Visuals = createFlowVisuals<Amount>({ layout })
    const boundsOf = (id: string) => edgeOf(visuals, paint(), id).bounds
    const before = { forward: boundsOf('b>c'), back: boundsOf('c>a') }
    const { x, y } = store
      .snapshot()
      .nodes.find(({ id }) => id === 'c')!.position!
    store.updateNodePositions([{ id: 'c', position: { x: x + 80, y } }])
    expect(boundsOf('b>c').maxX).toBeCloseTo(before.forward.maxX + 40)
    expect(boundsOf('b>c').minX).toBeCloseTo(before.forward.minX)
    expect(boundsOf('c>a').maxX).toBeCloseTo(before.back.maxX + 40)
    expect(boundsOf('c>a').maxY).toBeCloseTo(before.back.maxY)
    engine.destroy()
  })

  it('leads a band back around the picture', async () => {
    for (const direction of ['LR', 'RL', 'TB', 'BT'] as const) {
      const layout = sankey({ direction })
      const { engine, scene: paint } = await draw(
        layout,
        amounts('a>b 9, b>c 8, c>a 4')
      )
      const visuals: Visuals = createFlowVisuals<Amount>({ layout })
      const { hit } = edgeOf(visuals, paint(), 'c>a')
      const { points, turnRadius } = bandsOf(layout).get('c>a')!
      const middle = (a: Point, b: Point) => ({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2
      })
      // In the lane, and at the outside of the first turn.
      expect(hit(toScreen(middle(points[2]!, points[3]!)))).toBeLessThan(1)
      const turn = middle(points[1]!, points[2]!)
      const out = {
        x: turn.x + Math.sign(points[1]!.x - points[0]!.x) * turnRadius,
        y: turn.y + Math.sign(points[1]!.y - points[0]!.y) * turnRadius
      }
      expect(hit(toScreen(out))).toBeLessThan(1)
      const beyond = (start: number, end: number) => end + 1.2 * (end - start)
      expect(
        hit(toScreen({ x: beyond(turn.x, out.x), y: beyond(turn.y, out.y) }))
      ).toBe(false)
      engine.destroy()
    }
  })

  it('draws ribbons and the parts of the ring', async () => {
    const layout = chord()
    const { engine, scene: paint } = await draw(
      layout,
      amounts('a>b 30, b>a 10, b>b 5')
    )
    const visuals: Visuals = createFlowVisuals<Amount>({ layout })
    const scene = paint()
    for (const [id, { center, radius, sourceAngles }] of ribbonsOf(layout)) {
      const { hit } = edgeOf(visuals, scene, id)
      const angle = (sourceAngles[0] + sourceAngles[1]) / 2
      const at = (distance: number) =>
        toScreen({
          x: center.x + Math.cos(angle) * distance,
          y: center.y + Math.sin(angle) * distance
        })
      expect(hit(at(radius - 3))).toBeLessThan(1)
      expect(hit(at(radius + 20))).toBe(false)
    }
    for (const node of scene.nodes) {
      const visual = visuals.node(node, scene)!
      const bounds = visual.bounds(node)
      const context = { node, snapshot: scene, bounds, invalidate() {} }
      expect(visual.hitTest({ x: 0, y: 0 }, context)).toBe(true)
      const { center } = arcsOf(layout).get(String(node.id))!
      expect(visual.hitTest(center, context)).toBe(false)
      expect(visual.svg!(context).at(-1)).toMatchObject({
        type: 'path',
        fill: node.style.fill
      })
    }
    engine.destroy()
  })

  it('uses the chosen colors and marks active bands', async () => {
    const layout = sankey()
    const { engine, scene: paint } = await draw(layout, amounts('a>b 3, b>c 0'))
    engine.setInteractionState({ selectedEdgeIds: ['a>b'] })
    const scene = paint()
    const marksWith = (options: Partial<FlowVisualOptions<Amount>>) =>
      edgeOf(createFlowVisuals<Amount>({ layout, ...options }), scene, 'a>b')
        .marks
    // The selected band is painted last.
    const [line, band] = scene.edges
    expect([line!.id, band!.id]).toEqual(['b>c', 'a>b'])
    const { stroke } = band!.style
    expect(
      marksWith({ color: 'edge' }).some(({ fill }) => fill === stroke)
    ).toBe(true)
    expect(
      marksWith({ color: () => '#123456', opacity: 0.2 }).find(
        ({ fill }) => fill === '#123456'
      )!.opacity
    ).toBeCloseTo(0.6)
    expect(marksWith({ color: 'target' }).at(-1)).toMatchObject({
      fill: 'none',
      stroke
    })
    // An edge without an amount stays a line.
    const visuals: FlowVisuals<Amount> = createFlowVisuals({ layout })
    expect(visuals.edge(line!, scene)).toBeNull()
    expect(visuals.node(scene.nodes[0]!)).toBeNull()
    expect(() => createFlowVisuals({ layout, opacity: 2 })).toThrow('opacity')
    engine.destroy()
  })

  it('paints the same shape on Canvas', async () => {
    const layout = chord()
    const { engine, scene: paint } = await draw(layout, amounts('a>b 3, b>c 1'))
    const visuals: Visuals = createFlowVisuals<Amount>({ layout })
    const { draw: drawOn, marks } = edgeOf(visuals, paint(), 'a>b')
    const calls: string[] = []
    const canvas = new Proxy({ globalAlpha: 0.5 } as Record<string, unknown>, {
      get: (target, name: string) =>
        name in target ? target[name] : () => calls.push(name),
      set(target, name: string, value) {
        target[name] = value
        if (name === 'globalAlpha') calls.push(`alpha ${value}`)
        return true
      }
    })
    drawOn(canvas as unknown as CanvasRenderingContext2D)
    const [mark] = marks
    if (mark?.type !== 'path') throw new Error('Expected a path.')
    expect(calls.filter((name) => /To|close/.test(name))).toHaveLength(
      mark.commands.length
    )
    expect(calls).toContain('alpha 0.225')
    expect(calls).toContain('fill')
    expect(canvas.globalAlpha).toBe(0.5)
    engine.destroy()
  })
})

describe('names next to the bars on a phone', () => {
  const graph: RawGraph<Part, Amount> = {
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
    let snapshot: RenderSnapshot<Part, Amount> | undefined
    const engine = createGraphEngine<Part, Amount>({
      graph,
      layout: sankey(),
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
    await engine.runLayout(undefined, { fitToView: { padding: 20 } })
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
