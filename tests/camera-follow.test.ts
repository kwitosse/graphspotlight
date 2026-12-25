// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, ref, shallowRef } from 'vue'
import {
  createGraphEngine,
  createNewNodeFollower,
  groupViewNodeId,
  type GraphEngine,
  type GraphEngineFitOptions,
  type GraphFollowNewNodesOptions
} from '@graphspotlight/engine'
import { createGridLayout, createGridLayout } from '@graphspotlight/layouts'
import {
  Graph as ReactGraph,
  GraphControls,
  SlimGraph,
  type GraphProps,
  type GraphRef
} from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createViewport,
  worldToScreen
} from '@graphspotlight/renderer'
import { Graph as VueGraph, type GraphExpose } from '@graphspotlight/vue'

const node = (id: string, x: number, y = 0) => ({
  id,
  label: id,
  position: { x, y }
})
const chain = (count: number, step = 120) => ({
  nodes: Array.from({ length: count }, (_, i) => node(`n${i}`, i * step)),
  edges: []
})
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const camera = (engine: GraphEngine) => {
  const { center, zoom } = engine.getViewport()
  return { ...center, zoom }
}
/** Where a node is drawn, in pixels. */
const at = (engine: GraphEngine, id: string) =>
  worldToScreen(
    engine.getViewport(),
    engine.snapshot().nodes.find(({ key }) => key === id)!.position!
  )
const isInView = (engine: GraphEngine, id: string, margin = 40) => {
  const { x, y } = at(engine, id)
  const { width, height } = engine.getViewport()
  return (
    x >= margin && x <= width - margin && y >= margin && y <= height - margin
  )
}

let cleanups: (() => void)[]
let host: HTMLElement
let reducedMotion: boolean

beforeEach(() => {
  cleanups = []
  reducedMotion = false
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reducedMotion && query.includes('reduced-motion'),
    addEventListener() {},
    removeEventListener() {}
  }))
  // happy-dom has no Canvas. Any call and any property is fine here.
  const context: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'measureText'
          ? (text: string) => ({ width: text.length * 6 })
          : () => undefined,
      set: () => true
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as never
  )
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, 600, 400)
  )
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('fitting the camera to chosen nodes', () => {
  const graph = {
    nodes: [
      node('a', 0),
      node('b', 300, 100),
      node('far', 5000, 5000),
      node('hidden', -4000)
    ],
    edges: [{ id: 'ab', source: 'a', target: 'far' }]
  }
  const engineWith = (renderer?: CanvasGraphRenderer) => {
    const engine = createGraphEngine({
      graph,
      ...(renderer && { renderer }),
      viewport: createViewport({ width: 600, height: 400, zoom: 0.5 }),
      viewFilters: [
        {
          id: 'shown',
          kind: 'node-filter',
          predicate: ({ key }) => key !== 'hidden'
        }
      ]
    })
    cleanups.push(() => engine.destroy())
    if (renderer) engine.mount(host)
    return engine
  }

  it('shows only these nodes, with their bodies and labels', () => {
    const engine = engineWith()
    const viewport = engine.fitToView({ nodeIds: ['a', 'b'], padding: 20 })
    expect(viewport).toBe(engine.getViewport())
    expect(viewport.zoom).toBe(1.25)
    expect(viewport.center.x).toBeCloseTo(150)
    // The labels hang below the nodes.
    expect(viewport.center.y).toBeGreaterThan(50)
    const centers = engine.fitToView({
      nodeIds: ['a', 'b'],
      extent: 'positions'
    })
    expect(centers.center.y).toBeCloseTo(50)
  })

  it('limits the zoom, unless the app sets its own limit', () => {
    const engine = engineWith()
    expect(engine.fitToView({ nodeIds: ['a'] }).zoom).toBe(1.25)
    expect(engine.fitToView({ nodeIds: ['a'], maxZoom: 3 }).zoom).toBe(3)
    // Without node ids, nothing changes.
    expect(engine.fitToView({ extent: 'rendered' }).zoom).toBeLessThan(0.1)
  })

  it('ignores unknown and hidden nodes, and stays when none is left', () => {
    const engine = engineWith()
    const before = engine.getViewport()
    for (const nodeIds of [[], ['nope', 'hidden']]) {
      expect(engine.fitToView({ nodeIds })).toBe(before)
      expect(engine.getFitViewport({ nodeIds })).toBe(before)
    }
    expect(
      engine.fitToView({ nodeIds: ['a', 'hidden', 'nope'] }).center.x
    ).toBe(0)
    expect(() => engine.fitToView({ nodeIds: 'a' as never })).toThrow(TypeError)
  })

  it('gives animations a target that the renderer measured', async () => {
    const renderer = new CanvasGraphRenderer()
    const measure = vi.spyOn(renderer, 'getRenderedFitViewport')
    const engine = engineWith(renderer)
    const target = engine.getFitViewport({ nodeIds: ['b'], padding: 20 })
    expect(measure).toHaveBeenCalled()
    expect(measure.mock.results[0]!.value).toBeDefined()
    expect(target.center.x).toBeCloseTo(300)
    expect(target.zoom).toBe(1.25)
    await engine.animateViewport(target, { durationMs: 0 }).finished
    expect(camera(engine).x).toBeCloseTo(300)
  })

  it('shows the closed group that contains a node', () => {
    const engine = engineWith()
    engine.setViewGroups({
      groups: [{ id: 'g', nodeIds: ['b', 'far'] }],
      collapsedGroupIds: ['g']
    })
    const group = engine
      .viewSnapshot()
      .nodes.find(({ key }) => key === groupViewNodeId('g'))!
    expect(engine.fitToView({ nodeIds: ['b'] }).center.x).toBeCloseTo(
      group.position!.x
    )
  })

  it('works as the fit of a layout', async () => {
    const engine = engineWith()
    const layout: CustomGraphLayout = {
      name: 'shift',
      run: async ({ nodes }) => ({
        positions: nodes.map(({ id }, i) => ({
          id,
          position: { x: 1000 + i * 500, y: 0 }
        }))
      })
    }
    const fitToView: GraphEngineFitOptions = { nodeIds: ['b'] }
    engine.setLayout(layout)
    await engine.runLayout({ fitToView })
    expect(camera(engine)).toMatchObject({ x: 1500, zoom: 1.25 })
    const before = engine.getViewport()
    await engine.runLayout({ fitToView: { nodeIds: ['nope'] } })
    expect(engine.getViewport().center).toEqual(before.center)
  })
})

describe('following new nodes', () => {
  const start = async (
    options: boolean | GraphFollowNewNodesOptions = { durationMs: 60 },
    graph: { nodes: ReturnType<typeof node>[]; edges: never[] } = chain(2),
    zoom = 1
  ) => {
    const engine = createGraphEngine({
      graph,
      renderer: new CanvasGraphRenderer(),
      viewport: createViewport({ width: 600, height: 400, zoom })
    })
    engine.mount(host)
    const follower = createNewNodeFollower(engine)
    follower.update(options)
    cleanups.push(
      () => engine.destroy(),
      () => follower.dispose()
    )
    await wait(80)
    return { engine, follower }
  }

  it('pans as little as needed and keeps the zoom', async () => {
    const { engine } = await start()
    // Still in view, so nothing moves.
    engine.store.addNode(node('near', 200))
    await wait(120)
    expect(camera(engine)).toEqual({ x: 0, y: 0, zoom: 1 })
    engine.store.addNode(node('new', 500, 20))
    await wait(250)
    expect(isInView(engine, 'new')).toBe(true)
    const { x, y, zoom } = camera(engine)
    expect([y, zoom]).toEqual([0, 1])
    // The body or label ends at the padding.
    expect(x).toBeGreaterThan(240)
    expect(x).toBeLessThan(290)
  })

  it('zooms out only when the new nodes do not fit, and never in', async () => {
    const { engine } = await start()
    engine.loadGraph({
      ...chain(2),
      nodes: [...chain(2).nodes, node('left', -900), node('right', 900)]
    })
    await wait(300)
    expect(isInView(engine, 'left')).toBe(true)
    expect(isInView(engine, 'right')).toBe(true)
    const { zoom } = camera(engine)
    expect(zoom).toBeLessThan(0.35)
    engine.store.addNode(node('next', 3000))
    await wait(300)
    expect(isInView(engine, 'next')).toBe(true)
    expect(camera(engine).zoom).toBe(zoom)
  })

  it('moves smoothly and turns to nodes that arrive on the way', async () => {
    const { engine } = await start({ durationMs: 200 })
    const xs: number[] = []
    const stop = engine.onLifecycle('render:after', () => {
      xs.push(camera(engine).x)
    })
    for (let i = 2; i < 14; i++) {
      engine.store.addNode(node(`n${i}`, i * 120))
      await wait(40)
    }
    await wait(500)
    stop()
    expect(isInView(engine, 'n13')).toBe(true)
    expect(camera(engine).zoom).toBeGreaterThan(0.5)
    const steps = xs.slice(1).map((x, i) => x - xs[i]!)
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(-1e-9)
    // No frame covers more than a part of the way.
    expect(Math.max(...steps)).toBeLessThan(500)
    expect(engine.getDiagnostics().runtime.motionOwners ?? 0).toBe(0)
  })

  it('jumps when people prefer reduced motion', async () => {
    reducedMotion = true
    const { engine } = await start({ durationMs: 60_000 })
    engine.store.addNode(node('new', 900))
    await wait(80)
    expect(isInView(engine, 'new')).toBe(true)
  })

  it('pauses for a person until the whole graph was shown', async () => {
    const { engine, follower } = await start()
    engine.store.addNode(node('new', 900))
    await vi.waitFor(() => expect(camera(engine).x).toBeGreaterThan(0))
    engine.setViewport({ center: { x: -50, y: 0 } })
    follower.pause()
    await wait(120)
    engine.store.addNode(node('later', 1500))
    await wait(120)
    expect(camera(engine)).toEqual({ x: -50, y: 0, zoom: 1 })
    engine.fitToView({ nodeIds: ['n0'] })
    await wait(60)
    const chosen = camera(engine)
    engine.store.addNode(node('still', 1800))
    await wait(120)
    expect(camera(engine)).toEqual(chosen)
    engine.fitToView({ padding: 40 })
    await wait(60)
    engine.store.addNode(node('again', 6000))
    await wait(250)
    expect(isInView(engine, 'again')).toBe(true)
  })

  it('continues after it was turned on again, and for another graph', async () => {
    const { engine, follower } = await start()
    follower.pause()
    follower.update(false)
    follower.update({ durationMs: 0 })
    engine.store.addNode(node('new', 900))
    await wait(80)
    expect(isInView(engine, 'new')).toBe(true)

    follower.pause()
    const before = camera(engine)
    engine.loadGraph({ nodes: [node('other', -3000)], edges: [] })
    await wait(80)
    // Another graph is not an addition.
    expect(camera(engine)).toEqual(before)
    engine.store.addNode(node('second', -3100))
    await wait(80)
    expect(isInView(engine, 'second')).toBe(true)
  })

  it('gives way to a camera that something else sets', async () => {
    const { engine } = await start({ durationMs: 200 })
    engine.store.addNode(node('new', 900))
    await vi.waitFor(() => expect(camera(engine).x).toBeGreaterThan(0))
    engine.setViewport({ center: { x: -300, y: 0 } })
    await wait(300)
    expect(camera(engine).x).toBe(-300)
    // The next addition is followed again.
    engine.store.addNode(node('next', 1200))
    await wait(500)
    expect(isInView(engine, 'next')).toBe(true)
  })

  it('waits for the layout, and leaves its fit alone', async () => {
    const { engine } = await start()
    engine.setLayout(createGridLayout({ columns: 1, rowGap: 500 }))
    engine.store.addNode({ id: 'new' })
    const run = engine.runLayout()
    await run
    await wait(250)
    expect(isInView(engine, 'new')).toBe(true)

    engine.store.addNode({ id: 'newer' })
    const viewport = (await engine.runLayout({ fitToView: true })).viewport
    await wait(150)
    expect(camera(engine)).toEqual({ ...viewport.center, zoom: viewport.zoom })
  })

  it('stands back while a node is dragged', async () => {
    const { engine } = await start({ durationMs: 0 })
    const interaction = engine.getInteractionState()
    engine.setInteractionState({ ...interaction, draggingNodeId: 'n0' })
    engine.store.addNode(node('new', 900))
    await wait(80)
    expect(camera(engine).x).toBe(0)
    engine.setInteractionState(interaction)
    await wait(80)
    expect(isInView(engine, 'new')).toBe(true)
  })
})

describe('followNewNodes in React', () => {
  const view = React.createRef<GraphRef>()
  const mountReact = async (
    initial: Partial<GraphProps>,
    component = ReactGraph
  ) => {
    const root = createRoot(host)
    cleanups.push(() => act(() => root.unmount()))
    const render = async (props: Partial<GraphProps>, ms = 250) => {
      await act(async () =>
        root.render(
          React.createElement(component, {
            graph: chain(2),
            ref: view,
            layout: null,
            defaultViewport: { zoom: 1 },
            ...props
          })
        )
      )
      await act(() => wait(ms))
    }
    await render(initial)
    return render
  }
  const pan = async () => {
    const surface = host.firstElementChild!
    const send = (type: string, x: number, buttons: number) =>
      surface.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          button: 0,
          buttons,
          clientX: x,
          clientY: 350
        })
      )
    await act(async () => {
      send('pointerdown', 300, 1)
      send('pointermove', 340, 1)
      send('pointerup', 340, 0)
    })
  }
  const followNewNodes = { durationMs: 40 }

  it.each([
    ['Graph', ReactGraph],
    ['SlimGraph', SlimGraph]
  ])('follows live data in %s until a person pans', async (_, component) => {
    const onViewportChange = vi.fn()
    const render = await mountReact(
      { followNewNodes, onViewportChange },
      component
    )
    const engine = view.current!.getEngine()!
    await render({ followNewNodes, onViewportChange, graph: chain(8) })
    expect(isInView(engine, 'n7')).toBe(true)
    expect(onViewportChange).not.toHaveBeenCalled()

    await pan()
    expect(onViewportChange).toHaveBeenLastCalledWith(
      engine.getViewport(),
      'user'
    )
    const before = camera(engine)
    await render({ followNewNodes, onViewportChange, graph: chain(12) })
    expect(camera(engine)).toEqual(before)

    act(() => void view.current!.fitToView())
    expect(onViewportChange).toHaveBeenLastCalledWith(
      engine.getViewport(),
      'app'
    )
    await render({ followNewNodes, onViewportChange, graph: chain(40) })
    expect(isInView(engine, 'n39')).toBe(true)
  })

  it('continues after the button that shows the whole graph', async () => {
    const children = React.createElement(GraphControls)
    const render = await mountReact({ followNewNodes, children })
    const engine = view.current!.getEngine()!
    const press = (name: string) =>
      act(async () =>
        host.querySelector<HTMLElement>(`button[aria-label="${name}"]`)!.click()
      )
    await press('Zoom in')
    const zoomed = camera(engine)
    await render({ followNewNodes, children, graph: chain(9) })
    expect(camera(engine)).toEqual(zoomed)
    await press('Show whole graph')
    await render({ followNewNodes, children, graph: chain(30) })
    expect(isInView(engine, 'n29')).toBe(true)
  })

  it('is off by default and with a controlled viewport', async () => {
    const render = await mountReact({})
    const engine = view.current!.getEngine()!
    await render({ graph: chain(9) })
    expect(camera(engine).x).toBe(0)
    const viewport = { center: { x: 5, y: 0 }, zoom: 1 }
    await render({ followNewNodes: true, viewport, graph: chain(10) })
    await render({ followNewNodes: true, viewport, graph: chain(11) })
    expect(camera(engine).x).toBe(5)
  })

  it('fits chosen nodes through the ref', async () => {
    await mountReact({ graph: chain(20) })
    act(() => void view.current!.fitToView({ nodeIds: ['n10'] }))
    expect(view.current!.getViewport()).toMatchObject({
      center: { x: 1200 },
      zoom: 1.25
    })
  })
})

describe('followNewNodes in Vue', () => {
  it('follows live data until a person zooms', async () => {
    const api = ref<GraphExpose | null>(null)
    const viewportChange = vi.fn()
    const props = shallowRef<object>({ graph: chain(2) })
    const app = createApp({
      render: () =>
        h(VueGraph, {
          ref: api,
          graph: chain(2),
          layout: null,
          defaultViewport: { zoom: 1 },
          followNewNodes: { durationMs: 40 },
          onViewportChange: viewportChange,
          ...props.value
        })
    })
    app.mount(host)
    cleanups.push(() => app.unmount())
    const update = async (next: object) => {
      props.value = { ...props.value, ...next }
      await wait(250)
    }
    await update({})
    const engine = api.value!.getEngine()!
    await update({ graph: chain(8) })
    expect(isInView(engine, 'n7')).toBe(true)
    expect(viewportChange).not.toHaveBeenCalled()

    // happy-dom ignores the pointer position of a new WheelEvent.
    const wheel = new WheelEvent('wheel', { bubbles: true, deltaY: 60 })
    Object.assign(wheel, { clientX: 300, clientY: 200 })
    host.firstElementChild!.dispatchEvent(wheel)
    expect(viewportChange).toHaveBeenLastCalledWith(
      engine.getViewport(),
      'user'
    )
    const before = camera(engine)
    await update({ graph: chain(14) })
    expect(camera(engine)).toEqual(before)
    await update({ followNewNodes: false })
    await update({ followNewNodes: true })
    await update({ graph: chain(20) })
    await wait(400)
    expect(isInView(engine, 'n19')).toBe(true)
    api.value!.fitToView({ nodeIds: ['n0'] })
    expect(engine.getViewport().center.x).toBeCloseTo(0)
  })
})
