import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  frameInitialGraph,
  startInitialLayout,
  updateGraphPresentation,
  type GraphPresentation
} from '@graphspotlight/engine'

const element = (tagName: string) => ({
  tagName,
  style: { visibility: '' },
  hasAttribute: () => false
})

function mounted(pick: () => null = () => null) {
  const canvas = element('CANVAS')
  const legend = element('ASIDE')
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a' }, { id: 'b' }], edges: [] },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick,
      render() {}
    },
    resizeObserverFactory: null
  })
  engine.mount({
    clientWidth: 400,
    clientHeight: 300,
    children: [canvas, legend]
  } as unknown as HTMLElement)
  return { canvas, legend, engine }
}

it('hides the drawing, not the app, until the nodes have positions', async () => {
  const { canvas, legend, engine } = mounted()
  const job = startInitialLayout(engine)!
  expect(canvas.style.visibility).toBe('hidden')
  expect(legend.style.visibility).toBe('')
  await job.finished
  expect(canvas.style.visibility).toBe('')
  expect(engine.snapshot().nodes.every((node) => node.position)).toBe(true)
  engine.destroy()
})

it('starts again when the graph or the node sizes change meanwhile', async () => {
  const { canvas, engine } = mounted()
  const job = startInitialLayout(engine)!
  engine.store.addNode({ id: 'c' })
  expect(canvas.style.visibility).toBe('hidden')
  expect(await job.finished).toMatchObject({ appliedNodeCount: 3 })
  expect(engine.snapshot().nodes.every((node) => node.position)).toBe(true)
  engine.destroy()
})

it('ends quietly when the application places the nodes itself', async () => {
  const { canvas, engine } = mounted()
  const job = startInitialLayout(engine)!
  await engine.startLayout({
    name: 'own',
    run: ({ nodes }) => ({
      positions: nodes.map(({ id, key }, index) => ({
        id,
        key,
        position: { x: index * 500, y: 0 }
      })),
      bounds: null
    })
  }).finished
  expect(await job.finished).toBeNull()
  expect(canvas.style.visibility).toBe('')
  expect(engine.snapshot().nodes[1].position).toEqual({ x: 500, y: 0 })
  engine.destroy()
})

it('picks nothing while the nodes are hidden', async () => {
  const pick = vi.fn(() => null)
  const { engine } = mounted(pick)
  const job = startInitialLayout(engine)!
  engine.pick({ x: 200, y: 150 })
  expect(pick).not.toHaveBeenCalled()
  await job.finished
  engine.pick({ x: 200, y: 150 })
  expect(pick).toHaveBeenCalled()
  engine.destroy()
})

it('asks for a new layout when separately placed groups are shown together', async () => {
  const { engine } = mounted()
  engine.loadGraph({ nodes: ['a1', 'a2', 'b1', 'b2'].map((id) => ({ id })) })
  const group = (name: string): GraphPresentation => ({
    viewFilters: [
      {
        id: name,
        kind: 'node-filter',
        predicate: ({ id }) => String(id).startsWith(name)
      }
    ]
  })
  const [all, a, b] = [{}, group('a'), group('b')]
  const needsLayout = (from: GraphPresentation, to: GraphPresentation) =>
    updateGraphPresentation(engine, from, to).needsLayout
  const arrange = () =>
    startInitialLayout(engine, { rearrange: true })!.finished

  expect(needsLayout(all, a)).toBe(true)
  await arrange()
  expect(needsLayout(a, b)).toBe(true)
  await arrange()
  expect(needsLayout(b, a)).toBe(false)
  expect(needsLayout(a, all)).toBe(true)
  await arrange()
  // One layout placed them all, so hiding and showing keeps their places.
  expect(needsLayout(all, b)).toBe(false)
  expect(needsLayout(b, all)).toBe(false)
  engine.destroy()
})

it('shows the drawing again when the initial layout is cancelled', async () => {
  const { canvas, engine } = mounted()
  const job = startInitialLayout(engine)!
  job.cancel()
  await job.finished.catch(() => {})
  expect(canvas.style.visibility).toBe('')
  engine.destroy()
})

it('keeps the drawing hidden while a newer initial layout runs', async () => {
  const { canvas, engine } = mounted()
  const placedWhenShown: boolean[] = []
  Object.defineProperty(canvas.style, 'visibility', {
    set(value: string) {
      if (value === '')
        placedWhenShown.push(
          engine.snapshot().nodes.every((node) => node.position)
        )
    }
  })
  const first = startInitialLayout(engine)!
  engine.loadGraph({ nodes: [{ id: 'c' }, { id: 'd' }], edges: [] })
  const second = startInitialLayout(engine)!
  await first.finished.catch(() => {})
  await second.finished
  expect(placedWhenShown).toEqual([true])
  engine.destroy()
})

describe('frameInitialGraph', () => {
  const far = [
    { id: 'a', position: { x: 5000, y: 4000 } },
    { id: 'b', position: { x: 5300, y: 4100 } }
  ]
  function shown(
    nodes: readonly { id: string; position?: { x: number; y: number } }[],
    size = { clientWidth: 400, clientHeight: 300 },
    options: Partial<Parameters<typeof createGraphEngine>[0]> = {}
  ) {
    const host = { ...size, children: [] }
    const engine = createGraphEngine({
      graph: { nodes, edges: [] },
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render() {}
      },
      resizeObserverFactory: null,
      ...options
    })
    engine.mount(host as unknown as HTMLElement)
    return { engine, host }
  }
  const visible = (engine: ReturnType<typeof shown>['engine']) => {
    const { center, zoom, width, height } = engine.getViewport()
    return engine
      .viewSnapshot()
      .nodes.filter(
        ({ position }) =>
          position &&
          Math.abs(position.x - center.x) * zoom <= width / 2 &&
          Math.abs(position.y - center.y) * zoom <= height / 2
      ).length
  }

  it('brings a graph into view that would be off screen', () => {
    const { engine } = shown(far)
    expect(visible(engine)).toBe(0)
    expect(frameInitialGraph(engine).pending).toBe(false)
    expect(visible(engine)).toBe(2)
    expect(engine.getViewport().zoom).toBeLessThanOrEqual(1.25)
  })

  it('leaves the camera alone when a node is visible', () => {
    const { engine } = shown([{ id: 'c', position: { x: 10, y: 0 } }, ...far])
    const before = engine.getViewport()
    expect(frameInitialGraph(engine).pending).toBe(false)
    expect(engine.getViewport()).toEqual(before)
  })

  it('follows an explicit fitToView', () => {
    const nodes = [{ id: 'c', position: { x: 10, y: 0 } }, ...far]
    const always = shown(nodes).engine
    frameInitialGraph(always, { fitToView: { padding: { left: 40 } } })
    expect(visible(always)).toBe(3)
    const never = shown(far).engine
    expect(frameInitialGraph(never, { fitToView: false }).pending).toBe(false)
    expect(visible(never)).toBe(0)
  })

  it('waits for nodes, then frames only once', () => {
    const { engine } = shown([])
    const framing = frameInitialGraph(engine)
    engine.render()
    expect(framing.pending).toBe(true)
    engine.loadGraph({ nodes: far, edges: [] })
    engine.render()
    expect(framing.pending).toBe(false)
    expect(visible(engine)).toBe(2)
    engine.loadGraph({
      nodes: [{ id: 'z', position: { x: -9000, y: 0 } }],
      edges: []
    })
    engine.render()
    expect(visible(engine)).toBe(0)
  })

  it('waits while filters hide every node', () => {
    const { engine } = shown(far, undefined, {
      viewFilters: [{ id: 'none', kind: 'node-filter', predicate: () => false }]
    })
    const framing = frameInitialGraph(engine)
    engine.render()
    expect(framing.pending).toBe(true)
    engine.setViewFilters([])
    engine.render()
    expect(visible(engine)).toBe(2)
  })

  it('waits until the host has room', () => {
    const { engine, host } = shown(far, { clientWidth: 0, clientHeight: 0 })
    const framing = frameInitialGraph(engine)
    engine.render()
    expect(framing.pending).toBe(true)
    Object.assign(host, { clientWidth: 40, clientHeight: 40 })
    engine.resize({ width: 40, height: 40 })
    engine.render()
    expect(framing.pending).toBe(true)
    Object.assign(host, { clientWidth: 500, clientHeight: 200 })
    engine.resize({ width: 500, height: 200 })
    engine.render()
    expect(framing.pending).toBe(false)
    expect(visible(engine)).toBe(2)
  })

  it('never overrides a camera set while it waits', () => {
    const { engine } = shown([])
    const framing = frameInitialGraph(engine, { fitToView: true })
    const restored = engine.setViewport({ center: { x: -700, y: 0 }, zoom: 2 })
    expect(framing.pending).toBe(false)
    engine.loadGraph({ nodes: far, edges: [] })
    engine.render()
    expect(engine.getViewport()).toEqual(restored)
  })

  it('stands back for a layout', async () => {
    const { engine } = shown([{ id: 'a' }, { id: 'b' }])
    const framing = frameInitialGraph(engine)
    const job = startInitialLayout(engine)!
    engine.render()
    expect(framing.pending).toBe(false)
    await job.finished
    expect(visible(engine)).toBe(2)
  })
})
