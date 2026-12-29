// @vitest-environment happy-dom
import '@angular/compiler'
import {
  createComponent,
  EventEmitter,
  NgZone,
  provideZonelessChangeDetection,
  type ApplicationRef,
  type OutputEmitterRef,
  type Provider
} from '@angular/core'
import { createApplication } from '@angular/platform-browser'
import { mount, unmount } from 'svelte'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import { GraphComponent } from '@graphspotlight/angular'
import { bridgeHiddenNodes, type GraphEngine } from '@graphspotlight/engine'
import { createGridLayout, type GraphLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  OnDemandCanvasGraphRenderer
} from '@graphspotlight/renderer'
import type { GraphHandle, GraphProps } from '@graphspotlight/svelte'

import { createLargeGraph, expectSmallChange } from './fixtures/small-change.js'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'
import SvelteBoundSelection from './fixtures/SvelteBoundSelection.svelte'
import SvelteHost from './fixtures/SvelteGraphHost.svelte'
import { loadGraphHoverDetails } from '@graphspotlight/interactions/internal'

// Tooltips and highlights load on demand. See on-demand-features.test.ts.
beforeAll(loadGraphHoverDetails)

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)

type Inputs = Omit<GraphProps, 'children' | `on${string}`>

/** Listeners by the name that both bindings share after their prefix. */
type Listeners = Readonly<Record<string, (value: never) => void>>

interface Mounted {
  readonly engine: () => GraphEngine
  readonly surface: () => HTMLElement
  readonly handle: () => Omit<GraphHandle, 'getEngine'>
  update(inputs: Partial<Inputs>): Promise<void>
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
let container: HTMLElement
let size: { width: number; height: number }
let cleanups: (() => void)[]

const surface = () => container.querySelector<HTMLElement>('[role="region"]')!

async function mountSvelte(
  initial: Inputs,
  onerror?: (error: unknown) => void,
  {
    listeners = {},
    onready
  }: {
    readonly listeners?: Listeners
    readonly onready?: (engine: GraphEngine) => void
  } = {}
): Promise<Mounted> {
  let engine: GraphEngine | undefined
  const callbacks = Object.fromEntries(
    Object.entries(listeners).map(([name, listener]) => [`on${name}`, listener])
  )
  const host = mount(SvelteHost, {
    target: container,
    props: {
      initial: {
        ...initial,
        ...callbacks,
        onready: (ready: GraphEngine) => {
          engine = ready
          onready?.(ready)
        },
        ...(onerror && { onerror })
      }
    }
  }) as { update(inputs: Partial<Inputs>): void; handle(): GraphHandle }
  cleanups.push(() => void unmount(host))
  await settle()
  return {
    engine: () => engine!,
    surface,
    handle: () => host.handle(),
    async update(inputs) {
      host.update(inputs)
      await settle()
    }
  }
}

async function mountAngular(
  initial: Inputs,
  onerror?: (error: unknown) => void,
  extra: {
    readonly providers?: Provider[]
    readonly listen?: (graph: GraphComponent) => void
    readonly listeners?: Listeners
    readonly onready?: (engine: GraphEngine) => void
  } = {}
): Promise<Mounted> {
  const app: ApplicationRef = await createApplication({
    providers: [provideZonelessChangeDetection(), ...(extra.providers ?? [])]
  })
  const view = createComponent(GraphComponent, {
    environmentInjector: app.injector,
    hostElement: container.appendChild(document.createElement('div'))
  })
  let engine: GraphEngine | undefined
  view.instance.ready.subscribe((ready) => {
    engine = ready
    extra.onready?.(ready)
  })
  if (onerror) view.instance.error.subscribe(onerror)
  extra.listen?.(view.instance)
  for (const [name, listener] of Object.entries(extra.listeners ?? {}))
    (view.instance as unknown as Record<string, OutputEmitterRef<never>>)[
      name
    ]!.subscribe(listener)
  const set = (inputs: Partial<Inputs>) => {
    for (const [name, value] of Object.entries(inputs))
      view.setInput(name, value)
  }
  set(initial)
  app.attachView(view.hostView)
  cleanups.push(() => app.destroy())
  await settle()
  return {
    engine: () => engine!,
    surface,
    handle: () => view.instance,
    async update(inputs) {
      set(inputs)
      await settle()
    }
  }
}

beforeEach(() => {
  cleanups = []
  size = { width: 600, height: 400 }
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
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
    () => size.width
  )
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
    () => size.height
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, size.width, size.height)
  )
  container = document.body.appendChild(document.createElement('div'))
})
afterEach(() => {
  for (const cleanup of cleanups) cleanup()
  container.remove()
  vi.restoreAllMocks()
})

const placed = (ids: readonly string[], x = 0) => ({
  nodes: ids.map((id, index) => ({
    id,
    label: id,
    position: { x: x + index * 200, y: 0 }
  }))
})

describe.each([
  ['Svelte', mountSvelte],
  ['Angular', mountAngular]
])('%s inputs', (_name, mountGraph) => {
  it.each([undefined, null])('waits for data that is %s', async (loading) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onError = vi.fn()
    const view = await mountGraph({ graph: loading as never }, onError)
    expect(onError).not.toHaveBeenCalled()
    await view.update({ graph: { nodes: [{ id: 'a' }, { id: 'b' }] } })
    expect(onError).not.toHaveBeenCalled()
    expect(view.engine().snapshot().nodes).toHaveLength(2)
  })

  it('reports a wrong graph and draws the next one', async () => {
    const onError = vi.fn()
    const view = await mountGraph({ graph: [] as never }, onError)
    expect(onError.mock.calls[0]?.[0]).toMatchObject({ name: 'GraphError' })
    await view.update({ graph: { nodes: [{ id: 'a' }] } })
    expect(view.engine().snapshot().nodes).toHaveLength(1)
  })

  it('keeps running when inputs change while a filter fails', async () => {
    const errors: unknown[] = []
    const uncaught: unknown[] = []
    // Angular reports a throwing effect to the console, Svelte to the window.
    vi.spyOn(console, 'error').mockImplementation((...error) =>
      uncaught.push(error)
    )
    const onUncaught = (error: unknown) => uncaught.push(error)
    process.on('uncaughtException', onUncaught)
    cleanups.push(() => process.off('uncaughtException', onUncaught))
    const renderer = new CanvasGraphRenderer()
    const render = vi.spyOn(renderer, 'render')
    const graph = await mountGraph(
      {
        graph: placed(['a']),
        graphUpdatePolicy: 'preserve',
        rendererFactory: () => renderer,
        viewFilters: [
          {
            id: 'broken',
            kind: 'node-filter',
            predicate: ({ id }) => {
              if (id === 'b') throw new Error('No such field')
              return true
            }
          }
        ]
      },
      (error) => errors.push(error)
    )
    await graph.update({ graph: placed(['a', 'b']) })
    expect(graph.engine().getViewState().status).toBe('stale')
    expect(errors).toEqual([new Error('No such field')])
    await graph.update({
      highlightNeighbors: false,
      theme: { node: { radius: 21 } }
    })
    expect(uncaught).toEqual([])
    expect(errors).toHaveLength(1)
    await graph.update({ viewFilters: [] })
    expect(
      render.mock.lastCall![0].nodes.map(({ style }) => style.radius)
    ).toEqual([21, 21])
  })

  it('connects through hidden nodes with viewProjection', async () => {
    const graph = await mountGraph({
      graph: {
        ...placed(['a', 'hub', 'b']),
        edges: [
          { id: 1, source: 'a', target: 'hub' },
          { id: 2, source: 'hub', target: 'b' }
        ]
      },
      viewFilters: [
        {
          id: 'no-hub',
          kind: 'node-filter',
          predicate: ({ id }) => id !== 'hub'
        }
      ],
      viewProjection: bridgeHiddenNodes()
    })
    const edges = () => graph.engine().viewSnapshot().edges.length
    expect(edges()).toBe(1)
    await graph.update({ viewProjection: undefined })
    expect(edges()).toBe(0)
  })

  it('centers a node, fits and exports through its handle', async () => {
    const moves: unknown[] = []
    const graph = await mountGraph({ graph: placed(['a', 'b']) }, undefined, {
      listeners: { viewportChange: (viewport) => moves.push(viewport) }
    })
    const image = { dataUrl: 'data:image/png;base64,' }
    const exportImage = vi
      .spyOn(OnDemandCanvasGraphRenderer.prototype, 'exportImage')
      .mockReturnValue(image as never)
    const handle = graph.handle()
    expect(handle.centerOnNode('b', { zoom: 2 })).toBe(true)
    expect(graph.engine().getViewport()).toMatchObject({
      center: { x: 200, y: 0 },
      zoom: 2
    })
    expect(moves).toHaveLength(1)
    expect(handle.centerOnNode('unknown')).toBe(false)
    expect(handle.fitToView()?.center.x).toBe(100)
    expect(handle.exportImage({ scope: 'graph' })).toBe(image)
    expect(exportImage).toHaveBeenCalledWith({ scope: 'graph' })
    const exportSvg = vi
      .spyOn(OnDemandCanvasGraphRenderer.prototype, 'exportSvg')
      .mockReturnValue({ svg: '<svg/>' } as never)
    expect(handle.exportSvg({ scope: 'graph', scale: 1 })!.svg).toBe('<svg/>')
    expect(exportSvg).toHaveBeenCalledWith({ scope: 'graph', scale: 1 })
  })

  it('turns the highlight around the selection on and off', async () => {
    const edges = [{ id: 'ab', source: 'a', target: 'b' }]
    const graph = await mountGraph({
      graph: { nodes: placed(['a', 'b', 'c']).nodes, edges },
      defaultSelection: { selectedNodeIds: ['a'] },
      highlightNeighbors: true
    })
    const highlighted = () =>
      graph.engine().getInteractionState().highlightedNodeIds
    expect(highlighted()).toEqual([])
    await graph.update({ highlightNeighborsOn: 'selection' })
    expect(highlighted()).toEqual(['a', 'b'])
    await graph.update({ highlightNeighborsOn: 'hover' })
    expect(highlighted()).toEqual([])
  })

  it('passes layoutOptions to the layout', async () => {
    const seen: unknown[] = []
    const layout: GraphLayout = {
      name: 'row',
      capabilities: { nodeGeometry: 'optional' },
      run(graph, context) {
        seen.push(context?.geometry?.padding ?? context?.geometry)
        return createGridLayout().run(graph, context)
      }
    }
    await mountGraph({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout,
      layoutOptions: { measureNodes: { padding: 12 } }
    })
    expect(seen).toHaveLength(1)
    expect(seen[0]).toBeDefined()
  })

  it('reports the camera after a layout fits the graph', async () => {
    const moves: unknown[] = []
    const graph = await mountGraph(
      {
        graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
        layout: createGridLayout()
      },
      undefined,
      { listeners: { viewportChange: (viewport) => moves.push(viewport) } }
    )
    expect(moves).toEqual([graph.engine().getViewport()])
  })

  it('leaves a layout that the app starts on ready alone', async () => {
    const run = vi.fn()
    const graph = await mountGraph(
      {
        graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
        layout: { name: 'unused', run }
      },
      undefined,
      {
        onready: (engine) => void engine.startLayout(createGridLayout())
      }
    )
    const [a, b] = graph.engine().snapshot().nodes
    expect(a!.position).toBeDefined()
    expect(a!.position).not.toEqual(b!.position)
    expect(run).not.toHaveBeenCalled()
  })

  it('gives touch to the page and back after mounting', async () => {
    const graph = await mountGraph({ graph: placed(['a', 'b']) })
    expect(graph.surface().style.touchAction).toBe('none')
    await graph.update({ interactive: { touchOwnership: 'page' } })
    expect(graph.surface().style.touchAction).toBe('auto')
    await graph.update({ interactive: {} })
    expect(graph.surface().style.touchAction).toBe('none')
  })
  it('ends a drag when a new graph arrives', async () => {
    const graph = await mountGraph({
      graph: placed(['a', 'b']),
      createLayout: null
    })
    const engine = graph.engine()
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    engine.render()
    const pointer = (type: string, x: number) =>
      graph.surface().dispatchEvent(
        new PointerEvent(type, {
          clientX: x,
          clientY: 200,
          pointerId: 1,
          pointerType: 'mouse',
          buttons: 1,
          isPrimary: true,
          bubbles: true
        })
      )
    const failure = vi.fn((event: Event) => event.preventDefault())
    window.addEventListener('error', failure)
    cleanups.push(() => window.removeEventListener('error', failure))
    pointer('pointerdown', 300)
    pointer('pointermove', 320)
    expect(engine.snapshot().nodes[0]!.position?.x).toBe(20)
    await graph.update({ graph: placed(['b', 'c'], 40) })
    const position = () => engine.snapshot().nodes.map((n) => n.position?.x)
    pointer('pointermove', 350)
    pointer('pointerup', 350)
    expect(failure).not.toHaveBeenCalled()
    expect(position()).toEqual([40, 240])
    expect(engine.getInteractionState().draggingNodeId).toBeNull()
  })
  it('tells the app that a drag ended when the graph closes', async () => {
    const warn = vi.spyOn(console, 'warn')
    const ended = vi.fn()
    const graph = await mountGraph(
      { graph: placed(['a', 'b']), createLayout: null },
      undefined,
      { listeners: { nodeDragEnd: ended } }
    )
    graph.engine().setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    graph.engine().render()
    for (const [type, clientX] of [
      ['pointerdown', 300],
      ['pointermove', 320]
    ] as const)
      graph.surface().dispatchEvent(
        new PointerEvent(type, {
          clientX,
          clientY: 200,
          pointerId: 1,
          pointerType: 'mouse',
          buttons: 1,
          isPrimary: true,
          bubbles: true
        })
      )
    expect(ended).not.toHaveBeenCalled()
    cleanups.pop()!()
    expect(ended).toHaveBeenCalledOnce()
    expect(warn).not.toHaveBeenCalled()
  })
  it('frames own positions as asked', async () => {
    const own = placed(['a', 'b'], 900)
    const graph = await mountGraph({ graph: own, fitToViewOnLayout: false })
    expect(graph.engine().getViewport().center.x).toBe(0)
    await graph.update({
      fitToViewOnLayout: { padding: 100 },
      graph: { ...own }
    })
    const { center, zoom } = graph.engine().getViewport()
    expect(center.x).toBe(1000)
    expect(zoom).toBe(2)
  })

  it('frames own positions once a hidden graph is shown', async () => {
    size = { width: 0, height: 0 }
    const graph = await mountGraph({ graph: placed(['a', 'b'], 900) })
    size = { width: 600, height: 400 }
    const engine = graph.engine()
    engine.resize(size)
    engine.render()
    expect(engine.getViewport().center.x).toBe(1000)
    expect(engine.getViewport().zoom).toBe(1.25)
  })
  it('follows new nodes until a person zooms', async () => {
    const ids = (count: number) =>
      Array.from({ length: count }, (_, i) => `${i}`)
    const heard = vi.fn()
    const graph = await mountGraph(
      {
        graph: placed(ids(2)),
        graphUpdatePolicy: 'preserve',
        createLayout: null,
        defaultViewport: { center: { x: 0, y: 0 }, zoom: 1 },
        followNewNodes: { durationMs: 0 }
      },
      undefined,
      { listeners: { viewportChange: heard } }
    )
    const right = () => {
      const { center, zoom, width } = graph.engine().getViewport()
      return center.x + width / 2 / zoom
    }
    await graph.update({ graph: placed(ids(6)) })
    await vi.waitFor(() => expect(right()).toBeGreaterThan(1040))
    expect(right()).toBeLessThan(1100)
    expect(heard).not.toHaveBeenCalled()

    // happy-dom ignores the pointer position of a new WheelEvent.
    const wheel = new WheelEvent('wheel', { bubbles: true, deltaY: 10 })
    Object.assign(wheel, { clientX: 300, clientY: 200 })
    graph.surface().dispatchEvent(wheel)
    expect(heard).toHaveBeenCalledOnce()
    const before = graph.engine().getViewport()
    await graph.update({ graph: placed(ids(9)) })
    await settle()
    expect(graph.engine().getViewport()).toBe(before)

    graph.engine().fitToView()
    await settle()
    await graph.update({ graph: placed(ids(30)) })
    await vi.waitFor(() => expect(right()).toBeGreaterThan(5800))
    // A camera from the app always wins.
    const viewport = { center: { x: 7, y: 0 }, zoom: 1 }
    await graph.update({ viewport })
    await graph.update({ graph: placed(ids(40)) })
    expect(graph.engine().getViewport().center.x).toBe(7)
  })
  it('logs an invalid graph unless the app listens for errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const invalid = { nodes: [{ id: 'a' }, { id: 'a' }] }
    const silent = await mountGraph({ graph: placed(['a']) })
    await silent.update({ graph: invalid })
    expect(log).toHaveBeenCalledOnce()
    expect(String(log.mock.calls[0]![0])).toContain('duplicates existing node')

    const onerror = vi.fn()
    const handled = await mountGraph({ graph: placed(['a']) }, onerror)
    await handled.update({ graph: invalid })
    expect(onerror).toHaveBeenCalledOnce()
    expect(log).toHaveBeenCalledOnce()
  })
})

/** The graph is 600 by 400 with its center at 0,0 and zoom 1. */
const camera = { center: { x: 0, y: 0 }, zoom: 1 }

function press(
  target: HTMLElement,
  type: string,
  x: number,
  init: PointerEventInit = {}
) {
  const event = new PointerEvent(type, {
    clientX: x,
    clientY: 200,
    pointerId: 1,
    pointerType: 'mouse',
    buttons: type === 'pointerup' ? 0 : 1,
    isPrimary: true,
    bubbles: true,
    cancelable: true,
    ...init
  })
  target.dispatchEvent(event)
  return event
}

function click(target: HTMLElement, x: number) {
  press(target, 'pointerdown', x)
  press(target, 'pointerup', x)
}

const positions = (graph: Mounted) =>
  graph
    .engine()
    .snapshot()
    .nodes.map(({ position }) => position?.x ?? null)

const slowRow = (distance = 100): GraphLayout => ({
  name: 'slow-row',
  capabilities: { abortSignal: true },
  async run({ nodes }) {
    await new Promise((resolve) => setTimeout(resolve, 90))
    return {
      positions: nodes.map(({ id, key }, index) => ({
        id,
        key,
        position: { x: index * distance, y: 0 }
      })),
      bounds: null
    }
  }
})

describe.each([
  ['Svelte', mountSvelte],
  ['Angular', mountAngular]
])('%s state and events', (_name, mountGraph) => {
  const own = {
    graph: {
      ...placed(['a', 'b']),
      edges: [{ id: 'ab', source: 'a', target: 'b', data: 'wire' }]
    },
    viewport: camera
  }

  it('reports clicks, hover, drags and menus with their target', async () => {
    const heard: [string, Record<string, unknown>][] = []
    const names = [
      'nodeClick',
      'edgeClick',
      'canvasClick',
      'hoverChange',
      'nodeDragStart',
      'nodeDrag',
      'nodeDragEnd',
      'contextMenu'
    ]
    const listeners = Object.fromEntries(
      names.map((name) => [
        name,
        (event: never) => void heard.push([name, event])
      ])
    )
    const graph = await mountGraph(own, undefined, { listeners })
    const { engine, surface } = graph
    engine().render()
    const heardNames = () => heard.splice(0).map(([name]) => name)

    press(surface(), 'pointermove', 300, { buttons: 0 })
    expect(heard).toEqual([['hoverChange', { type: 'node', nodeId: 'a' }]])
    heardNames()
    click(surface(), 300)
    expect(heard[0]).toEqual([
      'nodeClick',
      expect.objectContaining({
        nodeId: 'a',
        screenPoint: { x: 300, y: 200 },
        worldPoint: { x: 0, y: 0 },
        viewport: expect.objectContaining(camera),
        nativeEvent: expect.any(PointerEvent)
      })
    ])
    expect(heardNames()).toEqual(['nodeClick'])
    click(surface(), 400)
    expect(heard.find(([name]) => name === 'edgeClick')?.[1]).toMatchObject({
      edgeId: 'ab',
      data: 'wire'
    })
    heardNames()
    click(surface(), 100)
    expect(heardNames()).toContain('canvasClick')

    const menu = press(surface(), 'contextmenu', 500, { button: 2 })
    expect(menu.defaultPrevented).toBe(false)
    expect(heard).toEqual([
      [
        'contextMenu',
        expect.objectContaining({
          type: 'node:context-menu',
          nodeId: 'b',
          trigger: 'pointer',
          nativeEvent: menu
        })
      ]
    ])
    heardNames()

    press(surface(), 'pointerdown', 300)
    press(surface(), 'pointermove', 320)
    press(surface(), 'pointermove', 340)
    press(surface(), 'pointerup', 340)
    const drags = heard.filter(([name]) => name.startsWith('nodeDrag'))
    expect(drags.map(([name]) => name)).toEqual([
      'nodeDragStart',
      'nodeDrag',
      'nodeDrag',
      'nodeDragEnd'
    ])
    expect(drags.at(-1)![1]).toMatchObject({
      nodeId: 'a',
      position: { x: 40, y: 0 }
    })
    heardNames()

    const host = surface()
    for (const cleanup of cleanups.splice(0)) cleanup()
    press(host, 'pointermove', 340, { buttons: 0 })
    click(host, 340)
    expect(heard).toEqual([])
  })

  it('names the closed group in a click', async () => {
    const nodeClick = vi.fn()
    const graph = await mountGraph(
      {
        ...own,
        groups: [{ id: 'all', nodeIds: ['a'] }],
        collapsedGroupIds: ['all']
      },
      undefined,
      { listeners: { nodeClick } }
    )
    graph.engine().render()
    click(graph.surface(), 300)
    expect(nodeClick.mock.calls[0]![0].groupId).toBe('all')
    click(graph.surface(), 500)
    expect(nodeClick.mock.calls[1]![0]).not.toHaveProperty('groupId')
  })

  it('turns input off and on again', async () => {
    const heard = vi.fn()
    const graph = await mountGraph({ ...own, interactive: false }, undefined, {
      listeners: { nodeClick: heard, hoverChange: heard }
    })
    graph.engine().render()
    const { surface } = graph
    const use = () => {
      press(surface(), 'pointermove', 300, { buttons: 0 })
      click(surface(), 300)
    }
    expect(surface().style.touchAction).toBe('auto')
    use()
    expect(heard).not.toHaveBeenCalled()
    await graph.update({ interactive: true })
    use()
    expect(heard).toHaveBeenCalledTimes(2)
    // Turning input off also ends the hover.
    await graph.update({ interactive: false })
    expect(graph.engine().getInteractionState().hoveredNodeId).toBeNull()
  })

  it('starts with a selection and highlight and follows both', async () => {
    const selectionChange = vi.fn()
    const graph = await mountGraph(
      {
        ...own,
        defaultSelection: { selectedNodeIds: ['a'] },
        highlight: { highlightedNodeIds: ['b'] }
      },
      undefined,
      { listeners: { selectionChange } }
    )
    const state = () => graph.engine().getInteractionState()
    expect(state()).toMatchObject({
      selectedNodeIds: ['a'],
      highlightedNodeIds: ['b']
    })
    graph.engine().render()
    click(graph.surface(), 500)
    expect(state().selectedNodeIds).toEqual(['b'])
    expect(selectionChange).toHaveBeenCalledOnce()
    // An unrelated change keeps what the person selected.
    await graph.update({ highlight: undefined })
    expect(state()).toMatchObject({
      selectedNodeIds: ['b'],
      highlightedNodeIds: []
    })
    await graph.update({ selection: { selectedEdgeIds: ['ab'] } })
    expect(state()).toMatchObject({
      selectedNodeIds: [],
      selectedEdgeIds: ['ab']
    })
    expect(selectionChange).toHaveBeenCalledOnce()
  })

  it('moves the camera with viewport and starts at defaultViewport', async () => {
    const viewportChange = vi.fn()
    const graph = await mountGraph(
      {
        graph: placed(['a', 'b']),
        defaultViewport: { center: { x: 7, y: 8 }, zoom: 2 }
      },
      undefined,
      { listeners: { viewportChange } }
    )
    const view = () => graph.engine().getViewport()
    expect(view()).toMatchObject({ center: { x: 7, y: 8 }, zoom: 2 })
    // A stored viewport also holds the size the graph had back then.
    await graph.update({ viewport: { ...camera, width: 90, height: 90 } })
    expect(view()).toMatchObject({ ...camera, width: 600, height: 400 })
    expect(viewportChange).toHaveBeenCalledOnce()
    await graph.update({ viewport: { ...camera } })
    expect(viewportChange).toHaveBeenCalledOnce()
  })

  it('changes theme and interaction styles in place', async () => {
    const draw = vi.spyOn(OnDemandCanvasGraphRenderer.prototype, 'render')
    const graph = await mountGraph({
      ...own,
      theme: { node: { fill: '#111111' } },
      interactionStyles: { selection: { node: { fill: '#222222' } } }
    })
    const { engine } = graph
    const before = engine()
    const fill = () => {
      engine().render()
      return draw.mock.lastCall![0].nodes[0]!.style.fill
    }
    const selected = () => engine().getInteractionStyles().selection.node
    expect(fill()).toBe('#111111')
    expect(selected()).toMatchObject({ fill: '#222222' })
    await graph.update({
      theme: { node: { fill: '#333333' } },
      interactionStyles: { selection: { node: { fill: '#444444' } } },
      interactionStyleMode: 'replace'
    })
    expect(fill()).toBe('#333333')
    expect(selected()).toEqual({ fill: '#444444' })
    expect(engine()).toBe(before)
  })

  it('keeps positions and camera when live data is preserved', async () => {
    const nodes = ['a', 'b', 'c'].map((id) => ({ id }))
    const edges = [{ id: 'ab', source: 'a', target: 'b' }]
    const graph = await mountGraph({
      graph: { nodes: [] },
      graphUpdatePolicy: 'preserve',
      createLayout: () => createGridLayout()
    })
    // The first nodes still need their layout.
    await graph.update({ graph: { nodes, edges } })
    const first = positions(graph)
    expect(first).not.toContain(null)
    graph.engine().store.updateNodePosition('a', { x: 5, y: 5 })
    graph.engine().setViewport({ center: { x: 1, y: 2 }, zoom: 1.5 })
    await graph.update({ graph: { nodes: [...nodes, { id: 'd' }], edges } })
    expect(positions(graph).slice(0, 3)).toEqual([5, ...first.slice(1)])
    expect(positions(graph)[3]).not.toBeNull()
    expect(graph.engine().getViewport()).toMatchObject({
      center: { x: 1, y: 2 },
      zoom: 1.5
    })
    // Without it, every new graph is arranged again.
    await graph.update({
      graphUpdatePolicy: 'relayout',
      graph: { nodes, edges }
    })
    expect(positions(graph)).toEqual(first)
  })

  it('keeps all other records when one node of a large graph changes', async () => {
    await loadLargeGraphTools()
    const graph = createLargeGraph()
    const view = await mountGraph({ graph, graphUpdatePolicy: 'preserve' })
    await expectSmallChange(view.engine(), graph, (next) =>
      view.update({ graph: next })
    )
  })

  it('leaves room beside nodes that were measured in the page', async () => {
    const nodes = ['a', 'b', 'c'].map((id, i) => ({
      id,
      position: { x: i * 260, y: 0 }
    }))
    const graph = await mountGraph({
      graph: { nodes },
      graphUpdatePolicy: 'preserve'
    })
    graph
      .engine()
      .updateNodeMeasurements(
        nodes.map(({ id }) => ({ id, width: 200, height: 90 }))
      )
    await graph.update({
      graph: {
        nodes: [...nodes, { id: 'd' }],
        edges: [{ source: 'b', target: 'd' }]
      }
    })
    const { x, y } = graph.engine().store.getNode('d')!.position!
    expect(Math.abs(x - 260) >= 200 || Math.abs(y) >= 90).toBe(true)
  })

  it('brings preserved data with its own positions into view', async () => {
    const graph = await mountGraph({
      graph: { nodes: [] },
      graphUpdatePolicy: 'preserve'
    })
    await graph.update({ graph: placed(['a', 'b'], 900) })
    graph.engine().render()
    expect(graph.engine().getViewport().center.x).toBe(1000)
  })

  it('runs a layout of the app and never disposes it', async () => {
    const dispose = vi.fn()
    const run = vi.fn()
    const grid = (columns: number) => {
      const layout = createGridLayout({ columns })
      const original = layout.run.bind(layout)
      return Object.assign(layout, {
        dispose,
        run(...input: Parameters<typeof original>) {
          run()
          return original(...input)
        }
      })
    }
    const nodes = ['a', 'b', 'c'].map((id) => ({ id }))
    const graph = await mountGraph({ graph: { nodes }, layout: grid(1) })
    expect(new Set(positions(graph)).size).toBe(1)
    // The same options again, as an inline layout has them.
    await graph.update({ layout: grid(1) })
    expect(run).toHaveBeenCalledOnce()
    await graph.update({ layout: grid(3) })
    expect(new Set(positions(graph)).size).toBe(3)
    for (const cleanup of cleanups.splice(0)) cleanup()
    expect(dispose).not.toHaveBeenCalled()
  })

  it('draws with the renderer of the app and takes a new one', async () => {
    const renderers: CanvasGraphRenderer[] = []
    const rendererFactory = () => {
      renderers.push(new CanvasGraphRenderer())
      return renderers.at(-1)!
    }
    const nodes = ['a', 'b'].map((id) => ({ id }))
    const graph = await mountGraph({
      graph: { nodes },
      graphUpdatePolicy: 'preserve',
      layout: createGridLayout(),
      rendererFactory
    })
    const old = graph.engine()
    expect(renderers).toHaveLength(1)
    old.store.updateNodePosition('a', { x: 5, y: 5 })
    old.setViewport({ center: { x: 1, y: 2 }, zoom: 1.5 })
    old.setInteractionState({ selectedNodeIds: ['b'] })
    await graph.update({ rendererFactory: () => rendererFactory() })
    expect(renderers).toHaveLength(2)
    expect(graph.engine()).not.toBe(old)
    expect(() => old.render()).toThrow('destroyed')
    expect(positions(graph)[0]).toBe(5)
    expect(graph.engine().getViewport()).toMatchObject({
      center: { x: 1, y: 2 },
      zoom: 1.5
    })
    expect(graph.engine().getInteractionState().selectedNodeIds).toEqual(['b'])
    expect(container.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('shows valid data after the first graph was rejected', async () => {
    const onerror = vi.fn()
    const graph = await mountGraph(
      { graph: { nodes: [{ id: 'a' }, { id: 'a' }] } },
      onerror
    )
    expect(onerror).toHaveBeenCalledOnce()
    // Other values do not report the same data again.
    await graph.update({ ariaLabel: 'Services' })
    expect(onerror).toHaveBeenCalledOnce()
    await graph.update({ graph: placed(['a', 'b']) })
    expect(onerror).toHaveBeenCalledOnce()
    expect(positions(graph)).toEqual([0, 200])
    expect(container.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('spreads the nodes when the first layout fails', async () => {
    const onerror = vi.fn()
    const layout: GraphLayout = {
      name: 'failing',
      run: () => Promise.reject(new Error('no tree'))
    }
    const graph = await mountGraph(
      { graph: { nodes: ['a', 'b', 'c'].map((id) => ({ id })) }, layout },
      onerror
    )
    await vi.waitFor(() => expect(positions(graph)).not.toContain(null))
    const places = graph
      .engine()
      .snapshot()
      .nodes.map((node) => node.position)
    expect(new Set(places.map((place) => JSON.stringify(place))).size).toBe(3)
    expect(onerror).toHaveBeenCalledOnce()
  })

  it.each(['layout', 'createLayout'] as const)(
    'finishes or yields an interrupted %s without an error',
    async (name) => {
      const onerror = vi.fn()
      const nodes = ['a', 'b'].map((id) => ({ id }))
      const layout = slowRow()
      const graph = await mountGraph(
        {
          graph: { nodes },
          [name]: name === 'layout' ? layout : () => layout
        },
        onerror
      )
      const wait = () => new Promise((resolve) => setTimeout(resolve, 150))
      graph.engine().store.addNode({ id: 'late' })
      await wait()
      expect(positions(graph)).toEqual([0, 100, 200])

      // A rejected graph must not end the layout of the current one.
      const next = slowRow(50)
      await graph.update({
        graph: { nodes: [...nodes] },
        [name]: name === 'layout' ? next : () => next
      })
      await graph.update({ graph: { nodes: [...nodes, ...nodes] } })
      expect(onerror).toHaveBeenCalledOnce()
      await wait()
      expect(positions(graph)).toEqual([0, 50])

      await graph.update({ graph: { nodes: [...nodes] } })
      await graph.engine().startLayout(createGridLayout()).finished
      await wait()
      expect(onerror).toHaveBeenCalledOnce()
      expect(positions(graph)).not.toContain(null)
    }
  )
})

describe('two-way selection', () => {
  it('writes to a bound Svelte variable, and a setter can decline', async () => {
    let accepts = true
    let engine: GraphEngine | undefined
    const host = mount(SvelteBoundSelection, {
      target: container,
      props: {
        accepts: () => accepts,
        initial: {
          graph: placed(['a', 'b']),
          viewport: camera,
          onready: (ready: GraphEngine) => (engine = ready)
        }
      }
    }) as { current(): { selectedNodeIds?: readonly unknown[] } | undefined }
    cleanups.push(() => void unmount(host))
    await settle()
    const selected = () => engine!.getInteractionState().selectedNodeIds
    engine!.render()
    click(surface(), 300)
    expect(host.current()?.selectedNodeIds).toEqual(['a'])
    expect(selected()).toEqual(['a'])
    accepts = false
    click(surface(), 500)
    expect(host.current()?.selectedNodeIds).toEqual(['a'])
    expect(selected()).toEqual(['a'])
  })

  it('leaves a set Angular selection to the app', async () => {
    const heard = vi.fn()
    const graph = await mountAngular(
      {
        graph: placed(['a', 'b']),
        viewport: camera,
        selection: { selectedNodeIds: ['a'] }
      },
      undefined,
      { listeners: { selectionChange: heard } }
    )
    graph.engine().render()
    click(graph.surface(), 500)
    expect(heard.mock.calls[0]![0].selectedNodeIds).toEqual(['b'])
    expect(graph.engine().getInteractionState().selectedNodeIds).toEqual(['a'])
  })
})

describe('Angular listeners', () => {
  it('run inside the zone, which refreshes templates with plain fields', async () => {
    let inside = false
    // Stands in for the zone of an app that loads zone.js.
    const zone = {
      onUnstable: new EventEmitter(),
      onMicrotaskEmpty: new EventEmitter(),
      onStable: new EventEmitter(),
      onError: new EventEmitter(),
      hasPendingMicrotasks: false,
      hasPendingMacrotasks: false,
      isStable: true,
      run<T>(callback: () => T): T {
        const outer = inside
        inside = true
        try {
          return callback()
        } finally {
          inside = outer
        }
      },
      runGuarded: <T>(callback: () => T) => callback(),
      runTask: <T>(callback: () => T) => callback(),
      runOutsideAngular<T>(callback: () => T): T {
        const outer = inside
        inside = false
        try {
          return callback()
        } finally {
          inside = outer
        }
      }
    }
    const heard: [string, boolean][] = []
    await mountAngular({ graph: placed(['a', 'b']) }, undefined, {
      providers: [{ provide: NgZone, useValue: zone }],
      listen(graph) {
        graph.ready.subscribe(() => heard.push(['ready', inside]))
        graph.selectionChange.subscribe(() => heard.push(['select', inside]))
      }
    })
    const list = container.querySelector<HTMLElement>('[role="listbox"]')!
    list.focus()
    list.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
    expect(heard).toEqual([
      ['ready', true],
      ['select', true]
    ])
  })
})
