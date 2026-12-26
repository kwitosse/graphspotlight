import { describe, expect, it } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphAnimationScheduler,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import { createTreeLayout, type GraphLayout } from '@graphspotlight/layouts'
import {
  createViewport,
  worldToScreen,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const container = { clientWidth: 600, clientHeight: 400 } as HTMLElement

function clock() {
  let now = 0
  let next = 0
  const waiting = new Map<number, (time: number) => void>()
  const scheduler: GraphAnimationScheduler = {
    now: () => now,
    requestFrame(callback) {
      waiting.set(++next, callback)
      return next
    },
    cancelFrame: (handle) => void waiting.delete(handle as number)
  }
  return {
    scheduler,
    pending: () => waiting.size,
    spend: (ms: number) => void (now += ms),
    advance(ms: number) {
      now += ms
      const batch = [...waiting.values()]
      waiting.clear()
      for (const callback of batch) callback(now)
    }
  }
}

function layoutTo(
  places: Readonly<Record<string, readonly [number, number]>>
): GraphLayout {
  return {
    name: 'places',
    run: ({ nodes }) => {
      const positions = nodes.map(({ id, key }) => {
        const [x, y] = places[key]
        return { id, key, position: { x, y } }
      })
      const xs = positions.map(({ position }) => position.x)
      const ys = positions.map(({ position }) => position.y)
      const [minX, maxX] = [Math.min(...xs), Math.max(...xs)]
      const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
      return {
        positions,
        bounds: {
          minX,
          minY,
          maxX,
          maxY,
          width: maxX - minX,
          height: maxY - minY
        }
      }
    }
  }
}

const pair: RawGraph = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 200, y: 0 } }
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}

function setup(graph: RawGraph = pair, onRender = () => {}) {
  let painted: RenderSnapshot | undefined
  const renderer: GraphEngineRenderer = {
    mount: () => {},
    unmount: () => {},
    resize: () => {},
    render(snapshot) {
      painted = snapshot
      onRender()
    },
    pick: () => null
  }
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({ width: 600, height: 400 }),
    resizeObserverFactory: null,
    renderScheduler: { schedule: () => 1, cancel: () => {} }
  })
  engine.mount(container)
  engine.render()
  const time = clock()
  const animate = {
    scheduler: time.scheduler,
    durationMs: 100,
    easing: 'linear'
  } as const
  return {
    engine,
    time,
    animate,
    node: (key: string) =>
      painted!.nodes.find((node) => node.key === key)!.position,
    painted: () => painted!,
    stored: (key: string) => engine.store.getNode(key)?.position,
    async arrange(
      places: Readonly<Record<string, readonly [number, number]>>,
      options: Parameters<typeof engine.runLayout>[0] = { animate }
    ) {
      engine.setLayout(layoutTo(places))
      const run = await engine.runLayout(options)
      engine.render()
      return run!
    }
  }
}

describe('animated layouts', () => {
  it('applies the layout at once and moves only the drawing', async () => {
    const { arrange, stored, node, time } = setup()
    const run = await arrange({ a: [100, 0], b: [200, 100] })
    expect(stored('a')).toEqual({ x: 100, y: 0 })
    expect(node('a')).toEqual({ x: 0, y: 0 })
    time.advance(50)
    expect(node('a')).toEqual({ x: 50, y: 0 })
    expect(node('b')).toEqual({ x: 200, y: 50 })
    time.advance(50)
    expect(node('a')).toEqual({ x: 100, y: 0 })
    expect(await run.animation!.finished).toEqual({ status: 'completed' })
    expect(time.pending()).toBe(0)
  })

  it('does the same for a result that the app calculated', () => {
    const { engine, animate, node, time } = setup()
    const { animation } = engine.applyLayoutResult(
      {
        positions: [{ id: 'a', key: 'a', position: { x: 0, y: 80 } }],
        bounds: null
      },
      { animate }
    )
    time.advance(25)
    expect(node('a')).toEqual({ x: 0, y: 20 })
    animation!.cancel()
    engine.render()
    expect(node('a')).toEqual({ x: 0, y: 80 })
  })

  it('jumps without the option, for reduced motion and for the first layout', async () => {
    const { arrange, node, animate } = setup()
    expect((await arrange({ a: [9, 9], b: [0, 0] }, {})).animation).toBe(
      undefined
    )
    expect(node('a')).toEqual({ x: 9, y: 9 })
    const reduced = await arrange(
      { a: [1, 1], b: [0, 0] },
      { animate: { ...animate, reducedMotion: true } }
    )
    expect(reduced.animation).toBe(undefined)
    expect(node('a')).toEqual({ x: 1, y: 1 })

    const first = setup({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const run = await first.arrange({ a: [5, 5], b: [0, 0] })
    expect(run.animation).toBe(undefined)
    expect(first.node('a')).toEqual({ x: 5, y: 5 })
  })

  it('keeps every node in view while the camera moves along', async () => {
    const { engine, arrange, painted, time, animate } = setup()
    const fitToView = { padding: 40 }
    await arrange({ a: [-10, 0], b: [10, 0] }, { fitToView })
    const run = await arrange(
      { a: [2000, 900], b: [5000, -900] },
      { fitToView, animate }
    )
    expect(run.viewport.zoom).toBeLessThan(engine.getViewport().zoom)
    for (let step = 0; step < 20; step++) {
      time.advance(5)
      for (const { position } of painted().nodes) {
        const { x, y } = worldToScreen(painted().viewport, position)
        expect(x).toBeGreaterThanOrEqual(39.9)
        expect(x).toBeLessThanOrEqual(560.1)
        expect(y).toBeGreaterThanOrEqual(39.9)
        expect(y).toBeLessThanOrEqual(360.1)
      }
    }
    expect(engine.getViewport()).toEqual(run.viewport)
  })

  it('continues from the current picture when another layout follows', async () => {
    const { engine, arrange, node, time, animate } = setup()
    const first = await arrange({ a: [100, 0], b: [200, 0] })
    time.advance(50)
    // Replacing the graph takes the positions away, as a new layout prop does.
    engine.loadGraph({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: pair.edges
    })
    let finish = () => {}
    engine.setLayout({
      name: 'slow',
      run: (snapshot) =>
        new Promise((resolve) => {
          finish = () =>
            resolve(
              layoutTo({ a: [50, 100], b: [200, 0] }).run(snapshot, {}) as never
            )
        })
    })
    const pending = engine.runLayout({ animate })
    engine.render()
    expect(node('a')).toEqual({ x: 50, y: 0 })
    finish()
    await pending
    engine.render()
    expect(node('a')).toEqual({ x: 50, y: 0 })
    time.advance(50)
    expect(node('a')).toEqual({ x: 50, y: 50 })
    expect(await first.animation!.finished).toEqual({ status: 'cancelled' })
  })

  it('lets an earlier movement go on while the next layout is calculated', async () => {
    const { engine, arrange, node, time, animate } = setup()
    await arrange({ a: [100, 0], b: [200, 0] })
    time.advance(20)
    let finish = () => {}
    engine.setLayout({
      name: 'slow',
      run: (snapshot) =>
        new Promise((resolve) => {
          finish = () =>
            resolve(
              layoutTo({ a: [40, 60], b: [200, 0] }).run(snapshot, {}) as never
            )
        })
    })
    const pending = engine.runLayout({ animate })
    time.advance(20)
    expect(node('a')).toEqual({ x: 40, y: 0 })
    finish()
    await pending
    time.advance(50)
    expect(node('a')).toEqual({ x: 40, y: 30 })
  })

  it('leaves the finished layout when something interrupts', async () => {
    const { engine, arrange, node, stored, time } = setup()
    const run = await arrange({ a: [100, 0], b: [200, 0] })
    time.advance(50)
    engine.store.updateNodePosition('b', { x: 300, y: 0 })
    engine.render()
    expect(await run.animation!.finished).toEqual({ status: 'cancelled' })
    expect(node('a')).toEqual({ x: 100, y: 0 })
    expect(stored('b')).toEqual({ x: 300, y: 0 })
  })

  it('gives a grabbed node to the pointer and finishes the others', async () => {
    const { engine, arrange, node, time } = setup()
    await arrange({ a: [100, 0], b: [200, 100] })
    time.advance(50)
    engine.setInteractionState({ draggingNodeId: 'a' })
    engine.render()
    expect(node('a')).toEqual({ x: 50, y: 0 })
    expect(node('b')).toEqual({ x: 200, y: 100 })
  })

  it('hands the camera to a person and still finishes the layout', async () => {
    const { engine, arrange, node, time, animate } = setup()
    const run = await arrange(
      { a: [100, 0], b: [900, 0] },
      { animate, fitToView: true }
    )
    time.advance(50)
    const mine = engine.setViewport({ center: { x: 7, y: 7 }, zoom: 2 })
    time.advance(25)
    expect(node('a')).toEqual({ x: 75, y: 0 })
    time.advance(25)
    expect(await run.animation!.finished).toEqual({ status: 'completed' })
    expect(engine.getViewport()).toEqual(mine)
  })

  it('keeps moving when an app hands the reported camera back', async () => {
    const { engine, arrange, time, animate } = setup()
    const run = await arrange(
      { a: [100, 0], b: [900, 0] },
      { animate, fitToView: true }
    )
    time.advance(50)
    const between = engine.getViewport()
    const { center, zoom } = run.viewport
    engine.setViewport({ center, zoom })
    expect(engine.getViewport()).toEqual(between)
    time.advance(50)
    expect(engine.getViewport()).toEqual(run.viewport)
  })

  it('fits the finished layout and not the moving picture', async () => {
    const { engine, arrange, time } = setup()
    await arrange({ a: [1000, 0], b: [3000, 0] })
    time.advance(10)
    const target = engine.fitToView({ padding: 50 })
    expect(target.center.x).toBeCloseTo(2000)
    expect(engine.getViewport().center.x).toBeLessThan(500)
    time.advance(90)
    expect(engine.getViewport()).toEqual(target)
  })

  it('bends edges gradually from one route to the next', () => {
    const { engine, painted, time, animate } = setup()
    const route = () => painted().edges[0].route
    const arrange = (
      a: { x: number; y: number },
      b: { x: number; y: number },
      bends: readonly { x: number; y: number }[]
    ) => {
      engine.applyLayoutResult(
        {
          positions: [
            { id: 'a', key: 'a', position: a },
            { id: 'b', key: 'b', position: b }
          ],
          bounds: null,
          edgeRoutes: {
            mode: 'replace',
            items: bends.length
              ? [
                  {
                    id: 'ab',
                    key: 'ab',
                    kind: 'polyline',
                    points: [a, ...bends, b]
                  }
                ]
              : []
          }
        },
        { animate }
      )
      engine.render()
    }
    // The straight line that was drawn before bends in the middle.
    arrange({ x: 0, y: 0 }, { x: 200, y: 0 }, [{ x: 100, y: 80 }])
    expect(route()).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 }
    ])
    time.advance(50)
    expect(route()![1]).toEqual({ x: 100, y: 40 })
    time.advance(50)
    // More bends than before: the old line keeps its shape at the start.
    arrange({ x: 0, y: 100 }, { x: 200, y: 100 }, [
      { x: 0, y: 200 },
      { x: 200, y: 200 }
    ])
    expect(route()).toContainEqual({ x: 100, y: 80 })
    expect(route()!.every(({ y }) => y <= 80)).toBe(true)
    time.advance(50)
    expect(route()![0]).toEqual(painted().edges[0].sourcePoint)
    expect(route()!.at(-1)).toEqual(painted().edges[0].targetPoint)
    time.advance(50)
    expect(route()).toHaveLength(4)
    // Without a route at the end, the bends straighten out.
    arrange({ x: 0, y: 0 }, { x: 200, y: 0 }, [])
    time.advance(99)
    expect(Math.max(...route()!.map(({ y }) => y))).toBeLessThan(3)
    time.advance(1)
    expect(route()).toBe(undefined)
  })

  it.each([
    ['mirrored', 'TB', 'LR'],
    ['turned', 'TB', 'RL'],
    ['turned around', 'LR', 'RL']
  ] as const)(
    'keeps a %s picture open on the way',
    async (_name, before, after) => {
      const ids = Array.from({ length: 13 }, (_, index) => String(index))
      const { engine, painted, time, animate } = setup({
        nodes: ids.map((id) => ({ id })),
        edges: ids.slice(1).map((id, index) => ({
          id: 'e' + id,
          source: String(Math.floor(index / 3)),
          target: id
        }))
      })
      const tree = (direction: 'TB' | 'LR' | 'RL') =>
        createTreeLayout({ direction, nodeGap: 80, levelGap: 80 })
      engine.setLayout(tree(before))
      await engine.runLayout({ fitToView: { padding: 40 } })
      engine.render()
      engine.setLayout(tree(after))
      await engine.runLayout({ animate, fitToView: { padding: 40 } })
      engine.render()
      /** The extent across the direction in which the nodes line up most. */
      const thickness = () => {
        const points = painted().nodes.map(({ position }) => position)
        const mean = (values: number[]) =>
          values.reduce((sum, value) => sum + value, 0) / values.length
        const [cx, cy] = [
          mean(points.map(({ x }) => x)),
          mean(points.map(({ y }) => y))
        ]
        const xx = mean(points.map(({ x }) => (x - cx) ** 2))
        const yy = mean(points.map(({ y }) => (y - cy) ** 2))
        const xy = mean(points.map(({ x, y }) => (x - cx) * (y - cy)))
        return Math.sqrt(
          (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy ** 2)
        )
      }
      const usual = thickness()
      expect(usual).toBeGreaterThan(40)
      for (let step = 0; step < 50; step++) {
        time.advance(2)
        expect(thickness()).toBeGreaterThan(usual * 0.3)
        for (const { position } of painted().nodes) {
          const { x, y } = worldToScreen(painted().viewport, position)
          expect(Math.min(x, 600 - x, y, 400 - y)).toBeGreaterThan(0)
        }
      }
    }
  )

  it('lets new nodes grow out of their neighbors', async () => {
    const { engine, node, arrange, time } = setup()
    engine.store.addNode({ id: 'c' })
    engine.store.addNode({ id: 'd' })
    engine.store.addEdge({ id: 'bc', source: 'b', target: 'c' })
    engine.store.addEdge({ id: 'cd', source: 'c', target: 'd' })
    await arrange({ a: [0, 0], b: [200, 0], c: [300, 0], d: [400, 0] })
    expect(node('c')).toEqual({ x: 200, y: 0 })
    expect(node('d')).toEqual({ x: 200, y: 0 })
    time.advance(50)
    expect(node('c')).toEqual({ x: 250, y: 0 })
    expect(node('d')).toEqual({ x: 300, y: 0 })
  })

  it('opens a group from the node that stood for it, and closes it again', async () => {
    const { engine, node, painted, arrange, time } = setup({
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 100, y: 0 } },
        { id: 'c', position: { x: 300, y: 0 } }
      ]
    })
    const grouping = (collapsedGroupIds: string[]) => ({
      groups: [{ id: 'g', nodeIds: ['a', 'b'] }],
      collapsedGroupIds
    })
    engine.setViewGroups(grouping(['g']))
    const group = engine
      .viewSnapshot()
      .nodes.find(({ key }) => key !== 'c')!.key
    await arrange({ [group]: [50, 100], c: [300, 0] })
    expect(node(group)).toEqual({ x: 50, y: 0 })
    time.advance(100)
    engine.setViewGroups(grouping([]))
    await arrange({ a: [50, 0], b: [50, 200], c: [300, 0] })
    expect(painted().nodes).toHaveLength(3)
    time.advance(50)
    expect(node('a')).toEqual({ x: 50, y: 50 })
    expect(node('b')).toEqual({ x: 50, y: 150 })
  })

  it('ends early when drawing cannot keep up, and never starts for huge graphs', async () => {
    let spend = () => {}
    const { engine, arrange, node, time, animate } = setup(pair, () => spend())
    spend = () => time.spend(60)
    const run = await arrange(
      { a: [100, 0], b: [200, 0] },
      { animate: { ...animate, durationMs: 1000 } }
    )
    time.advance(1)
    time.advance(1)
    expect(await run.animation!.finished).toEqual({ status: 'cancelled' })
    engine.render()
    expect(node('a')).toEqual({ x: 100, y: 0 })

    const huge = setup({
      nodes: Array.from({ length: 20_001 }, (_, index) => ({
        id: index,
        position: { x: index, y: 0 }
      }))
    })
    const jumped = huge.engine.applyLayoutResult(
      {
        positions: [{ id: 5, key: '5', position: { x: 0, y: 80 } }],
        bounds: null
      },
      { animate: huge.animate }
    )
    expect(jumped.animation).toBe(undefined)
  })

  it('settles without a trace when the graph leaves the page', async () => {
    const { engine, arrange, time, stored } = setup()
    const run = await arrange({ a: [100, 0], b: [200, 0] })
    time.advance(50)
    engine.unmount()
    expect(await run.animation!.finished).toEqual({ status: 'cancelled' })
    expect(time.pending()).toBe(0)
    expect(stored('a')).toEqual({ x: 100, y: 0 })
    expect(engine.getDiagnostics().runtime).toMatchObject({
      animation: false,
      motionOwners: 0
    })
  })
})
