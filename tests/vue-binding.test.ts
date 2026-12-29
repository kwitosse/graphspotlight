// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
  shallowRef,
  type App,
  type ShallowRef
} from 'vue'

import {
  createGraphEngine,
  type GraphEngine,
  type GraphExtension
} from '@graphspotlight/engine'
import { createGridLayout, type GraphLayout } from '@graphspotlight/layouts'
import type {
  GraphRenderer,
  PickResult,
  RenderSnapshot
} from '@graphspotlight/renderer'
import {
  Graph,
  bridgeHiddenNodes,
  useGraphExtension,
  useGraphSelector,
  type GraphExpose,
  type GraphNodeClickEvent,
  type GraphSelectionState
} from '@graphspotlight/vue'
import { loadGraphHoverDetails } from '@graphspotlight/interactions/internal'
import { createLargeGraph, expectSmallChange } from './fixtures/small-change.js'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

// Tooltips and highlights load on demand. See on-demand-features.test.ts.
beforeAll(loadGraphHoverDetails)

interface TestNodeData {
  readonly label: string
}

const baseGraph = {
  nodes: [{ id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } }]
}

let apps: App[] = []

afterEach(() => {
  for (const app of apps.splice(0)) app.unmount()
  document.body.innerHTML = ''
})

describe('Graph Vue binding', () => {
  it('mounts one engine on its host and reports ready with a live handle', async () => {
    const mounted = mountGraph()
    await flush()
    const api = mounted.api()
    const engine = api.getEngine()!
    expect(engine).not.toBeNull()
    expect(api.engine).toBe(engine)
    expect(mounted.ready).toHaveBeenCalledOnce()
    expect(mounted.renderer.mount).toHaveBeenCalledWith(mounted.host())
    expect(mounted.host().getAttribute('role')).toBe('group')
    expect(mounted.host().getAttribute('aria-label')).toBe('Vue test graph')
    expect(mounted.host().style.touchAction).toBe('none')
    expect(engine.snapshot().nodes.map((node) => node.id)).toEqual(['a'])
  })

  it('contains a keyboard list that selects like a click', async () => {
    const mounted = mountGraph()
    await flush()
    const host = mounted.host()
    const list = host.querySelector<HTMLElement>('[role="listbox"]')!
    expect(host.tabIndex).toBe(-1)
    list.focus()
    list.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
    expect([...mounted.api().getSelection().selectedNodeIds]).toEqual(['a'])
    for (const app of apps.splice(0)) app.unmount()
    expect(host.children).toHaveLength(0)
  })

  it('connects through hidden nodes with viewProjection', async () => {
    const mounted = mountGraph({
      graph: {
        nodes: ['a', 'hub', 'b'].map((id) => ({ id })),
        edges: [
          { id: 1, source: 'a', target: 'hub' },
          { id: 2, source: 'hub', target: 'b' }
        ]
      },
      viewFilters: [
        {
          id: 'no-hub',
          kind: 'node-filter',
          predicate: ({ id }: { readonly id: unknown }) => id !== 'hub'
        }
      ],
      viewProjection: bridgeHiddenNodes()
    })
    await flush()
    const edges = () => mounted.api().getEngine()!.viewSnapshot().edges.length
    expect(edges()).toBe(1)
    mounted.props.value = { ...mounted.props.value, viewProjection: undefined }
    await flush()
    expect(edges()).toBe(0)
  })

  it('keeps running when highlightNeighbors changes while a filter fails', async () => {
    const onError = vi.fn()
    const viewFilters = [
      {
        id: 'broken',
        kind: 'node-filter',
        predicate: ({ id }: { readonly id: unknown }) => {
          if (id === 'b') throw new Error('No such field')
          return true
        }
      }
    ]
    const mounted = mountGraph({
      onError,
      viewFilters,
      graphUpdatePolicy: 'preserve'
    })
    const uncaught = vi.fn()
    mounted.app.config.errorHandler = uncaught
    await flush()
    const update = async (props: Record<string, unknown>) => {
      mounted.props.value = { ...mounted.props.value, ...props }
      await flush()
    }
    const b = { id: 'b', position: { x: 50, y: 0 } }
    await update({ graph: { nodes: [...baseGraph.nodes, b] } })
    expect(onError).toHaveBeenCalledOnce()
    await update({ highlightNeighbors: false })
    expect(onError).toHaveBeenCalledOnce()
    expect(uncaught).not.toHaveBeenCalled()
  })

  it('is a focusable image without the keyboard list', async () => {
    const mounted = mountGraph({ itemList: false })
    await flush()
    const host = mounted.host()
    expect(host.getAttribute('role')).toBe('img')
    expect(host.tabIndex).toBe(-1)
    expect(host.querySelector('[role="listbox"]')).toBeNull()
  })

  it('arranges nodes without positions unless the layout is null', async () => {
    const graph = { nodes: [{ id: 'a' }, { id: 'b' }] } as never
    const automatic = mountGraph({ graph })
    const manual = mountGraph({ graph, layout: null })
    await flush()
    await flush()
    const positions = (mounted: typeof automatic) =>
      mounted
        .api()
        .getEngine()!
        .snapshot()
        .nodes.map(({ position }) => position)
    await vi.waitFor(() => expect(positions(automatic)[0]).not.toBeNull())
    const [a, b] = positions(automatic)
    expect(a).not.toEqual(b)
    expect(positions(manual)).toEqual([null, null])
  })

  it('brings positions from the app into view when first shown', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(640)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(480)
    try {
      const graph = {
        nodes: [
          { id: 'a', position: { x: 5000, y: 4000 } },
          { id: 'b', position: { x: 5300, y: 4100 } }
        ]
      }
      const center = async (props: object) => {
        const mounted = mountGraph({ graph, ...props })
        await flush()
        return mounted.api().getEngine()!.getViewport().center
      }
      expect((await center({})).x).toBeGreaterThan(4900)
      expect((await center({ layout: null })).x).toBeGreaterThan(4900)
      expect((await center({ fitToViewOnLayout: false })).x).toBe(0)
      // Also when a part of the graph is visible without the fit.
      const partly = {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 3000, y: 2000 } }
        ]
      }
      expect(await center({ graph: partly })).toEqual({ x: 1500, y: 1000 })
      const own = { x: -700, y: 20 }
      expect(await center({ defaultViewport: { center: own } })).toEqual(own)
      expect(await center({ viewport: { center: own } })).toEqual(own)

      // Late data is framed once, also after a new theme replaced the engine.
      const mounted = mountGraph({
        graph: { nodes: [] },
        graphUpdatePolicy: 'preserve',
        layout: null
      })
      const update = async (props: object) => {
        mounted.props.value = { ...mounted.props.value, ...props }
        await flush()
        mounted.api().getEngine()!.render()
      }
      const viewport = () => mounted.api().getEngine()!.getViewport()
      await flush()
      await update({ theme: { node: { fill: '#112233' } } })
      await update({ graph })
      expect(viewport().center.x).toBeGreaterThan(4900)
      mounted.api().getEngine()!.setViewport({ center: own })
      await update({ theme: { node: { fill: '#445566' } } })
      expect(viewport().center).toEqual(own)
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('arranges the first data in preserve mode, then keeps those positions', async () => {
    const nodes = (ids: readonly string[]) => ({
      nodes: ids.map((id) => ({ id }))
    })
    const mounted = mountGraph({
      graph: nodes([]),
      graphUpdatePolicy: 'preserve'
    })
    const positions = () =>
      mounted
        .api()
        .getEngine()!
        .snapshot()
        .nodes.map(({ position }) => position)
    const update = async (ids: readonly string[]) => {
      mounted.props.value = { ...mounted.props.value, graph: nodes(ids) }
      await flush()
      await flush()
    }
    await update(['a', 'b', 'c'])
    const first = positions()
    expect(first).not.toContain(null)
    await update(['a', 'b', 'c', 'd'])
    expect(positions().slice(0, 3)).toEqual(first)
    expect(positions()[3]).not.toBeNull()
  })

  it('keeps all other records when one node of a large graph changes', async () => {
    await loadLargeGraphTools()
    const graph = createLargeGraph()
    const mounted = mountGraph({ graph, graphUpdatePolicy: 'preserve' })
    await flush()
    await expectSmallChange(
      mounted.api().getEngine()! as unknown as GraphEngine,
      graph,
      async (next) => {
        mounted.props.value = { ...mounted.props.value, graph: next }
        await flush()
      }
    )
  })

  it('leaves room beside nodes that were measured in the page', async () => {
    const nodes = ['a', 'b', 'c'].map((id, i) => ({
      id,
      position: { x: i * 260, y: 0 }
    }))
    const mounted = mountGraph({
      graph: { nodes },
      graphUpdatePolicy: 'preserve'
    })
    await flush()
    const engine = mounted.api().getEngine()!
    engine.updateNodeMeasurements(
      nodes.map(({ id }) => ({ id, width: 200, height: 90 }))
    )
    mounted.props.value = {
      ...mounted.props.value,
      graph: {
        nodes: [...nodes, { id: 'd' }],
        edges: [{ source: 'b', target: 'd' }]
      }
    }
    await flush()
    const { x, y } = engine.store.getNode('d')!.position!
    expect(Math.abs(x - 260) >= 200 || Math.abs(y) >= 90).toBe(true)
  })

  it('reports the camera after a layout fits the graph', async ({
    onTestFinished
  }) => {
    onTestFinished(() => void vi.restoreAllMocks())
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(640)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(480)
    const onViewportChange = vi.fn()
    const mounted = mountGraph({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout: createGridLayout(),
      fitToViewOnLayout: { padding: 0 },
      onViewportChange
    })
    await vi.waitFor(() => expect(onViewportChange).toBeCalled())
    const viewport = mounted.api().getEngine()!.getViewport()
    expect(onViewportChange.mock.calls).toEqual([[viewport, 'layout']])
  })

  it('leaves a layout that the app starts on ready alone', async () => {
    const run = vi.fn()
    const mounted = mountGraph(
      {
        graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
        layout: { name: 'unused', run }
      },
      (api) => void api.getEngine()!.startLayout(createGridLayout())
    )
    await flush()
    const [a, b] = mounted.api().getEngine()!.snapshot().nodes
    expect(a!.position).not.toEqual(b!.position)
    expect(run).not.toHaveBeenCalled()
  })

  it('loads a new graph prop into the same engine and reruns the layout', async () => {
    const run = vi.fn(async () => ({ positions: [], bounds: null }))
    const layout: GraphLayout<TestNodeData> = { name: 'spy', run }
    const mounted = mountGraph({ layout })
    await flush()
    const engine = mounted.api().getEngine()!
    expect(run).toHaveBeenCalledOnce()
    mounted.props.value = {
      ...mounted.props.value,
      graph: {
        nodes: [...baseGraph.nodes, { id: 'b', data: { label: 'Beta' } }]
      }
    }
    await flush()
    expect(mounted.api().getEngine()).toBe(engine)
    expect(engine.snapshot().nodes.map((node) => node.id)).toEqual(['a', 'b'])
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('keeps a drag going while live data arrives', async () => {
    const dragEnd = vi.fn()
    const live = (count: number) => ({
      nodes: ['a', 'b', 'c', 'd'].slice(0, count).map((id) => ({ id }))
    })
    const mounted = mountGraph({
      graph: live(2),
      layout: null,
      graphUpdatePolicy: 'preserve',
      onNodeDragEnd: dragEnd
    })
    await flush()
    vi.mocked(mounted.renderer.pick).mockImplementation((point) =>
      nodePick(point)
    )
    const engine = mounted.api().getEngine()!
    const update = async (props: object) => {
      mounted.props.value = { ...mounted.props.value, ...props }
      await flush()
    }
    const pointer = (type: string, x: number) =>
      mounted.host().dispatchEvent(
        new PointerEvent(type, {
          clientX: x,
          pointerId: 1,
          pointerType: 'mouse',
          buttons: 1,
          isPrimary: true,
          bubbles: true
        })
      )
    pointer('pointerdown', 0)
    pointer('pointermove', 20)
    await update({ graph: live(3) })
    pointer('pointermove', 50)
    pointer('pointerup', 50)
    expect(dragEnd).toHaveBeenCalledOnce()
    expect(engine.snapshot().nodes).toHaveLength(3)
    expect(engine.snapshot().nodes[0]!.position?.x).toBe(50)

    // `defer` waits for the release and takes only the latest data.
    await update({ interactive: { dragGraphUpdate: 'defer' } })
    pointer('pointerdown', 0)
    pointer('pointermove', 20)
    await update({ graph: live(1) })
    await update({ graph: live(4) })
    expect(engine.snapshot().nodes).toHaveLength(3)
    pointer('pointerup', 20)
    await flush()
    expect(engine.snapshot().nodes).toHaveLength(4)
  })

  it('styles records again that the app changed in place', async () => {
    const record = { label: 'Alpha' }
    const graph = () => ({ nodes: [{ id: 'a', data: record }] })
    const when = vi.fn(() => true)
    const mounted = mountGraph({
      graph: graph(),
      layout: null,
      graphUpdatePolicy: 'preserve',
      styleRules: { nodes: [{ id: 'all', when, appearance: {} }] }
    })
    await flush()
    mounted.api().render()
    when.mockClear()
    record.label = 'Beta'
    mounted.props.value = { ...mounted.props.value, graph: graph() }
    await flush()
    mounted.api().render()
    expect(when).toHaveBeenCalled()
  })

  it('styles, filters and reports double clicks through props', async () => {
    const doubleClick = vi.fn()
    const graph = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } as never
    const mounted = mountGraph({
      graph,
      onNodeDoubleClick: doubleClick,
      viewFilters: [
        { id: 'hide', kind: 'node-filter', predicate: ({ id }) => id !== 'c' }
      ]
    })
    await flush()
    await flush()
    const engine = mounted.api().getEngine()!
    expect(engine.viewSnapshot().nodes).toHaveLength(2)
    mounted.props.value = {
      ...mounted.props.value,
      viewFilters: undefined,
      styleRules: {
        nodes: [{ id: 'all', appearance: { node: { fill: '#16a34a' } } }]
      }
    }
    await flush()
    await flush()
    expect(mounted.api().getEngine()).toBe(engine)
    expect(
      engine.viewSnapshot().nodes.map((node) => node.position)
    ).not.toContain(null)
    engine.render()
    expect(
      vi.mocked(mounted.renderer.render).mock.lastCall![0].nodes[0]!.style.fill
    ).toBe('#16a34a')
    expect(mounted.api().centerOnNode('b')).toBe(true)
    expect(engine.getViewport().center).toEqual(
      engine.snapshot().nodes[1]!.position
    )
    vi.mocked(mounted.renderer.pick).mockImplementation((point) =>
      nodePick(point)
    )
    mounted
      .host()
      .dispatchEvent(new MouseEvent('dblclick', { clientX: 5, clientY: 6 }))
    expect(doubleClick).toHaveBeenCalledOnce()
    expect(doubleClick).toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: 'a' })
    )
  })

  it('recreates the engine for a new renderer and destroys the previous one', async () => {
    const mounted = mountGraph()
    await flush()
    const first = mounted.api().getEngine()!
    const destroyed = vi.fn()
    first.onLifecycle('engine:destroyed', destroyed)
    mounted.props.value = {
      ...mounted.props.value,
      rendererFactory: () => mockRenderer<TestNodeData>()
    }
    await flush()
    const second = mounted.api().getEngine()!
    expect(second).not.toBe(first)
    expect(destroyed).toHaveBeenCalledOnce()
    expect(mounted.ready).toHaveBeenCalledTimes(2)
    expect(mounted.api().engine).toBe(second)
  })

  it('keeps the engine, camera and selection for inline layout and theme props', async () => {
    const graph = {
      nodes: [{ id: 'a' }, { id: 'b' }]
    } as never
    const mounted = mountGraph({ graph, layout: createGridLayout() })
    await flush()
    const api = mounted.api()
    const engine = api.getEngine()!
    const camera = { center: { x: 30, y: 40 }, zoom: 1.75 }
    api.setViewport(camera)
    api.setSelection({ selectedNodeIds: ['a'], selectedEdgeIds: [] })
    engine.updateNodePosition('a', { x: 7, y: 8 })
    const moved = engine.snapshot().nodes.map((node) => node.position)
    mounted.props.value = {
      ...mounted.props.value,
      layout: createGridLayout(),
      theme: { backgroundColor: '#000000' },
      interactionStyles: {}
    }
    await flush()
    expect(api.getEngine()).toBe(engine)
    expect(mounted.ready).toHaveBeenCalledOnce()
    expect(api.getViewport()).toMatchObject(camera)
    expect(api.getSelection().selectedNodeIds).toEqual(['a'])
    expect(engine.snapshot().nodes.map((node) => node.position)).toEqual(moved)
    engine.render()
    expect(
      vi.mocked(mounted.renderer.render).mock.lastCall![0].theme.backgroundColor
    ).toBe('#000000')

    mounted.props.value = {
      ...mounted.props.value,
      layout: createGridLayout({ cellWidth: 500 })
    }
    await flush()
    expect(api.getEngine()).toBe(engine)
    expect(api.getSelection().selectedNodeIds).toEqual(['a'])
    const [a, b] = engine.snapshot().nodes.map((node) => node.position!)
    expect(b!.x - a!.x).toBe(500)
  })

  it('keeps the keyboard focus in the item list when theme, layout or styles change', async () => {
    const mounted = mountGraph({ layout: createGridLayout() })
    await flush()
    const list = mounted.host().querySelector<HTMLElement>('[role="listbox"]')!
    list.focus()
    for (const change of [
      { theme: { backgroundColor: '#123456' } },
      { layout: createGridLayout({ columns: 1 }) },
      { interactionStyles: { focus: { node: { strokeWidth: 5 } } } }
    ]) {
      mounted.props.value = { ...mounted.props.value, ...change }
      await flush()
      expect(document.activeElement).toBe(list)
      expect(
        mounted.api().getEngine()!.getInteractionState().focusedNodeId
      ).toBe('a')
    }
  })

  it('shows hover feedback and pans with the wheel through props', async () => {
    const mounted = mountGraph({
      graph: {
        nodes: [
          { id: 'a', label: 'Alpha', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 9, y: 0 } },
          { id: 'c', position: { x: 20, y: 0 } }
        ],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      },
      highlightNeighbors: true,
      tooltip: true,
      interactive: { wheelAction: 'pan' }
    })
    await flush()
    const host = mounted.host()
    const engine = mounted.api().getEngine()!
    vi.mocked(mounted.renderer.pick).mockImplementation((point) =>
      nodePick(point)
    )
    host.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: 5,
        clientY: 6,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true
      })
    )
    expect(host.style.cursor).toBe('pointer')
    expect(engine.getInteractionState().highlightedNodeIds).toEqual(['a', 'b'])
    await vi.waitFor(() =>
      expect(host.querySelector('[role=tooltip]')).not.toBeNull()
    )
    const { center, zoom } = engine.getViewport()
    host.dispatchEvent(
      new WheelEvent('wheel', { deltaX: 30, deltaY: 10, cancelable: true })
    )
    expect(engine.getViewport().zoom).toBe(zoom)
    expect(engine.getViewport().center.x).toBeCloseTo(center.x + 30 / zoom)
    expect(host.querySelector('[role=tooltip]')).toBeNull()
  })

  it('turns the highlight around the selection on and off', async () => {
    const mounted = mountGraph({
      graph: {
        nodes: ['a', 'b', 'c'].map((id, x) => ({ id, position: { x, y: 0 } })),
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      },
      defaultSelection: { selectedNodeIds: ['a'] },
      highlightNeighbors: true
    })
    await flush()
    const highlighted = () =>
      mounted.api().getEngine()!.getInteractionState().highlightedNodeIds
    expect(highlighted()).toEqual([])
    for (const [highlightNeighborsOn, ids] of [
      ['selection', ['a', 'b']],
      ['hover', []]
    ]) {
      mounted.props.value = { ...mounted.props.value, highlightNeighborsOn }
      await flush()
      expect(highlighted()).toEqual(ids)
    }
  })

  it('releases engine and DOM listeners on unmount', async () => {
    const mounted = mountGraph()
    await flush()
    const host = mounted.host()
    const added = vi.spyOn(host, 'addEventListener')
    const removed = vi.spyOn(host, 'removeEventListener')
    // Recreate once so listener bookkeeping is observed from a clean start.
    mounted.props.value = {
      ...mounted.props.value,
      rendererFactory: () => mockRenderer<TestNodeData>()
    }
    await flush()
    const engine = mounted.api().getEngine()!
    const destroyed = vi.fn()
    engine.onLifecycle('engine:destroyed', destroyed)
    const addedTypes = added.mock.calls.map(([type]) => type)
    removed.mockClear()
    mounted.app.unmount()
    apps = apps.filter((app) => app !== mounted.app)
    expect(destroyed).toHaveBeenCalledOnce()
    expect(removed.mock.calls.map(([type]) => type).sort()).toEqual(
      [...addedTypes].sort()
    )
    expect(mounted.api().getEngine()).toBeNull()
    expect(mounted.api().engine).toBeNull()
  })

  it('emits node clicks and uncontrolled selection from real pointer events', async () => {
    const nodeClick = vi.fn()
    const selection = vi.fn()
    const mounted = mountGraph({
      onNodeClick: nodeClick,
      'onUpdate:selection': selection
    })
    await flush()
    vi.mocked(mounted.renderer.pick).mockImplementation((point) =>
      nodePick(point)
    )
    click(mounted.host(), { x: 20, y: 30 })
    expect(nodeClick).toHaveBeenCalledOnce()
    const event = nodeClick.mock
      .calls[0]![0] as GraphNodeClickEvent<TestNodeData>
    expect(event.nodeId).toBe('a')
    expect(event.data).toEqual({ label: 'Alpha' })
    expect(event.screenPoint).toEqual({ x: 20, y: 30 })
    expect(selection).toHaveBeenCalledOnce()
    expect(mounted.api().getSelection().selectedNodeIds).toEqual(['a'])
  })

  it('keeps a controlled selection until the owner commits v-model', async () => {
    const update = vi.fn()
    const mounted = mountGraph({
      selection: { selectedNodeIds: [] },
      'onUpdate:selection': update
    })
    await flush()
    vi.mocked(mounted.renderer.pick).mockImplementation((point) =>
      nodePick(point)
    )
    click(mounted.host(), { x: 5, y: 5 })
    const proposed = update.mock.calls[0]![0] as GraphSelectionState
    expect(proposed.selectedNodeIds).toEqual(['a'])
    expect(mounted.api().getSelection().selectedNodeIds).toEqual([])
    mounted.props.value = { ...mounted.props.value, selection: proposed }
    await flush()
    expect(mounted.api().getSelection().selectedNodeIds).toEqual(['a'])
    expect(
      mounted.api().getEngine()!.getInteractionState().selectedNodeIds
    ).toEqual(['a'])
  })

  it('follows a selection, highlight and viewport changed in place', async () => {
    const selection = reactive({ selectedNodeIds: [] as string[] })
    const highlight = reactive({ highlightedNodeIds: [] as string[] })
    const viewport = reactive({ center: { x: 0, y: 0 }, zoom: 1 })
    const mounted = mountGraph({ selection, highlight, viewport })
    await flush()
    selection.selectedNodeIds.push('a')
    highlight.highlightedNodeIds = ['a']
    viewport.center.x = 40
    await flush()
    const engine = mounted.api().getEngine()!
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: ['a'],
      highlightedNodeIds: ['a']
    })
    expect(engine.getViewport().center).toEqual({ x: 40, y: 0 })
  })

  it('applies controlled viewport patches without echoing equivalent ones', async () => {
    const viewportChange = vi.fn()
    const mounted = mountGraph({
      viewport: { center: { x: 10, y: 20 }, zoom: 1.2 },
      onViewportChange: viewportChange
    })
    await flush()
    const publish = vi.spyOn(mounted.api().getEngine()!, 'setViewport')
    mounted.props.value = {
      ...mounted.props.value,
      viewport: { center: { x: 10, y: 20 }, zoom: 1.2 }
    }
    await flush()
    expect(publish).not.toHaveBeenCalled()
    mounted.props.value = { ...mounted.props.value, viewport: { zoom: 1.5 } }
    await flush()
    expect(publish.mock.calls).toEqual([[{ zoom: 1.5 }]])
    expect(viewportChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ zoom: 1.5 }),
      'app'
    )
  })

  it('runs a layout that the app keeps in a deep ref', async () => {
    // Worker layouts recognize their running job like this.
    class JobLayout implements GraphLayout<TestNodeData> {
      readonly name = 'job'
      private job: object | null = null
      async run() {
        const job = {}
        this.job = job
        await Promise.resolve()
        if (this.job !== job) throw new Error('superseded')
        return {
          positions: [{ id: 'a', key: 'a', position: { x: 70, y: 0 } }],
          bounds: null
        }
      }
    }
    const onError = vi.fn()
    const layout = ref(new JobLayout())
    const mounted = mountGraph({ layout: layout.value, onError })
    await flush()
    expect(onError).not.toHaveBeenCalled()
    expect(mounted.api().getEngine()!.snapshot().nodes[0]!.position).toEqual({
      x: 70,
      y: 0
    })
  })

  it('stays quiet when a new graph ends the running layout', async () => {
    const onError = vi.fn()
    const mounted = mountGraph({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      onError
    })
    mounted.props.value = {
      ...mounted.props.value,
      graph: { nodes: [{ id: 'c' }, { id: 'd' }] }
    }
    await vi.waitFor(() =>
      expect(
        mounted
          .api()
          .getEngine()!
          .snapshot()
          .nodes.every(({ id, position }) => id !== 'a' && position)
      ).toBe(true)
    )
    expect(onError).not.toHaveBeenCalled()
  })

  it('reports layout failures through the error event', async () => {
    const failure = new Error('layout failed')
    const onError = vi.fn()
    const layout: GraphLayout<TestNodeData> = {
      name: 'failing',
      run: () => Promise.reject(failure)
    }
    mountGraph({ layout, onError })
    await flush()
    expect(onError.mock.calls).toEqual([[failure]])
  })

  it('spreads the nodes when the first layout fails', async () => {
    const onError = vi.fn()
    const layout: GraphLayout<TestNodeData> = {
      name: 'failing',
      run: () => Promise.reject(new Error('no tree'))
    }
    const graph = { nodes: ['a', 'b', 'c'].map((id) => ({ id })) }
    const mounted = mountGraph({ graph, layout, onError })
    const places = () =>
      mounted
        .api()
        .getEngine()!
        .snapshot()
        .nodes.map(({ position }) => position && `${position.x} ${position.y}`)
    await vi.waitFor(() => expect(places()).not.toContain(null))
    expect(new Set(places()).size).toBe(3)
    expect(onError).toHaveBeenCalledOnce()
  })

  it('retires its runtime when the engine is destroyed externally', async () => {
    const mounted = mountGraph()
    await flush()
    mounted.api().getEngine()!.destroy()
    expect(mounted.api().getEngine()).toBeNull()
    expect(mounted.api().fitToView()).toBeNull()
    mounted.app.unmount()
    apps = apps.filter((app) => app !== mounted.app)
  })

  it('disables interaction listeners and touch ownership when not interactive', async () => {
    const nodeClick = vi.fn()
    const mounted = mountGraph({ interactive: false, onNodeClick: nodeClick })
    await flush()
    vi.mocked(mounted.renderer.pick).mockImplementation((point) =>
      nodePick(point)
    )
    click(mounted.host(), { x: 5, y: 5 })
    expect(nodeClick).not.toHaveBeenCalled()
    expect(mounted.host().style.touchAction).toBe('auto')
  })
})

describe('Vue graph recovery and menus', () => {
  const positions = (mounted: ReturnType<typeof mountGraph>) =>
    mounted
      .api()
      .getEngine()!
      .snapshot()
      .nodes.map(({ position }) => position?.x ?? null)
  const slowRow = (distance = 100): GraphLayout => ({
    name: 'slow-row',
    capabilities: { abortSignal: true },
    async run({ nodes }) {
      await new Promise((resolve) => setTimeout(resolve, 60))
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
  const wait = () => new Promise((resolve) => setTimeout(resolve, 150))

  it('shows valid data after the first graph was rejected', async () => {
    const onError = vi.fn()
    const mounted = mountGraph({
      graph: { nodes: [{ id: 'a' }, { id: 'a' }] },
      onError
    })
    await flush()
    expect(onError).toHaveBeenCalledOnce()
    // Other props do not report the same data again.
    mounted.props.value = { ...mounted.props.value, ariaLabel: 'Services' }
    await flush()
    expect(onError).toHaveBeenCalledOnce()
    mounted.props.value = { ...mounted.props.value, graph: baseGraph }
    await flush()
    expect(onError).toHaveBeenCalledOnce()
    expect(positions(mounted)).toEqual([0])
    expect(mounted.ready).toHaveBeenCalledOnce()
  })

  it('logs rejected data without an error listener and keeps the last valid view', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const viewFilters = [
      { id: 'none', kind: 'node-filter' as const, predicate: () => false }
    ]
    const mounted = mountGraph({ viewFilters })
    await flush()
    mounted.props.value = {
      ...mounted.props.value,
      viewFilters: [...viewFilters],
      graph: { nodes: [{ id: 'a' }, { id: 'a' }] }
    }
    await flush()
    expect(logged).toHaveBeenCalledOnce()
    const engine = mounted.api().getEngine()!
    expect(engine.snapshot().nodes).toHaveLength(baseGraph.nodes.length)
    expect(engine.viewSnapshot().nodes).toHaveLength(0)
    logged.mockRestore()
  })

  it('finishes or yields an interrupted layout without an error', async () => {
    const onError = vi.fn()
    const nodes = ['a', 'b'].map((id) => ({ id }))
    const mounted = mountGraph({ graph: { nodes }, layout: slowRow(), onError })
    await flush()
    const engine = mounted.api().getEngine()!
    engine.store.addNode({ id: 'late' })
    await wait()
    expect(positions(mounted)).toEqual([0, 100, 200])

    mounted.props.value = { ...mounted.props.value, layout: slowRow(50) }
    await flush()
    await engine.startLayout(createGridLayout()).finished
    await wait()
    expect(positions(mounted)).not.toContain(null)
    expect(onError).not.toHaveBeenCalled()
  })

  it('applies a new layout although live data arrives meanwhile', async () => {
    const placed = (ids: readonly string[]) => ({
      nodes: ids.map((id) => ({ id, position: { x: 1, y: 1 } }))
    })
    const mounted = mountGraph({
      graph: placed(['a', 'b']),
      layout: null,
      graphUpdatePolicy: 'preserve'
    })
    await flush()
    mounted.props.value = { ...mounted.props.value, layout: slowRow() }
    await flush()
    const graph = placed(['a', 'b', 'c'])
    mounted.props.value = { ...mounted.props.value, graph }
    await wait()
    expect(positions(mounted)).toEqual([0, 100, 200])
  })

  it('asks for a menu with the item under the pointer or the selected one', async () => {
    const contextMenu = vi.fn()
    const native = vi.fn()
    const mounted = mountGraph({
      onContextmenu: native,
      defaultSelection: { selectedNodeIds: ['a'] },
      itemList: false
    })
    await flush()
    const host = mounted.host()
    vi.mocked(mounted.renderer.pick).mockImplementation(nodePick)
    const open = () => {
      const event = new MouseEvent('contextmenu', {
        clientX: 20,
        clientY: 30,
        button: 2,
        bubbles: true,
        cancelable: true
      })
      host.dispatchEvent(event)
      return event
    }
    open()
    expect(host.tabIndex).toBe(-1)
    mounted.props.value = {
      ...mounted.props.value,
      onContextmenu: undefined,
      onContextMenu: contextMenu
    }
    await flush()
    expect(host.tabIndex).toBe(0)
    const nativeEvent = open()
    expect(native).toHaveBeenCalledOnce()
    expect(contextMenu.mock.calls).toEqual([
      [
        expect.objectContaining({
          type: 'node:context-menu',
          nodeId: 'a',
          trigger: 'pointer',
          screenPoint: { x: 20, y: 30 },
          nativeEvent
        })
      ]
    ])
    const key = () =>
      host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu' }))
    key()
    expect(contextMenu.mock.lastCall![0]).toMatchObject({
      type: 'node:context-menu',
      nodeId: 'a',
      trigger: 'keyboard'
    })
    mounted.api().clearSelection()
    key()
    expect(contextMenu.mock.lastCall![0]).toMatchObject({
      type: 'canvas:context-menu',
      trigger: 'keyboard'
    })
    contextMenu.mockClear()
    mounted.app.unmount()
    apps = apps.filter((app) => app !== mounted.app)
    open()
    expect(contextMenu).not.toHaveBeenCalled()
  })
})

describe('Vue graph composables', () => {
  it('selects source state into a ref that follows the engine', async () => {
    const engine = createGraphEngine<unknown, unknown>({
      graph: { nodes: [{ id: 'a', data: 0 }], edges: [] }
    })
    const source = shallowRef<typeof engine | null>(engine)
    let count!: Readonly<ShallowRef<number>>
    const app = mountComponent(() => {
      count = useGraphSelector(
        source,
        (snapshot) => snapshot?.nodes.length ?? 0
      )
    })
    expect(count.value).toBe(1)
    engine.store.addNode({ id: 'b', data: 1 })
    expect(count.value).toBe(2)
    source.value = null
    await nextTick()
    expect(count.value).toBe(0)
    source.value = engine
    await nextTick()
    expect(count.value).toBe(2)
    engine.destroy()
    expect(count.value).toBe(0)
    app.unmount()
  })

  it('installs, toggles and disposes an extension with the scope', async () => {
    const engine = createGraphEngine<unknown, unknown>({
      graph: { nodes: [{ id: 'a' }], edges: [] }
    })
    const calls: string[] = []
    const factory = (): GraphExtension<unknown, unknown> => ({
      id: 'probe',
      category: 'behavior',
      activate: () => {
        calls.push('activate')
        return () => calls.push('deactivate')
      },
      dispose: () => calls.push('dispose')
    })
    const enabled = shallowRef(true)
    const app = mountComponent(() => {
      useGraphExtension(engine, factory, { enabled })
    })
    enabled.value = false
    await nextTick()
    enabled.value = true
    await nextTick()
    app.unmount()
    expect(calls).toEqual([
      'activate',
      'deactivate',
      'activate',
      'deactivate',
      'dispose'
    ])
    engine.destroy()
  })
})

function mountComponent(setup: () => void): App {
  const app = createApp(
    defineComponent({
      setup() {
        setup()
        return () => h('div')
      }
    })
  )
  app.mount(document.body.appendChild(document.createElement('div')))
  return app
}

function mountGraph(
  extra: Record<string, unknown> = {},
  onReady?: (api: GraphExpose<TestNodeData>) => void
) {
  const renderer = mockRenderer<TestNodeData>()
  const ready = vi.fn(onReady)
  const graphRef = shallowRef<GraphExpose<TestNodeData> | null>(null)
  const props = shallowRef<Record<string, unknown>>({
    graph: baseGraph,
    rendererFactory: () => renderer,
    ariaLabel: 'Vue test graph',
    ...extra
  })
  let captured: GraphExpose<TestNodeData> | null = null
  const app = createApp(
    defineComponent({
      setup() {
        return () =>
          h(Graph, {
            ...props.value,
            ref: graphRef,
            style: 'width: 640px; height: 480px',
            onReady: (api: GraphExpose<TestNodeData>) => {
              captured = api
              ready(api)
            }
          })
      }
    })
  )
  const root = document.body.appendChild(document.createElement('div'))
  app.mount(root)
  apps.push(app)
  return {
    app,
    props,
    renderer,
    ready,
    host: () => root.firstElementChild as HTMLDivElement,
    api: () => {
      const api = graphRef.value ?? captured
      if (api === null) throw new Error('Graph did not mount.')
      return api
    }
  }
}

async function flush(): Promise<void> {
  await nextTick()
  for (let index = 0; index < 5; index++) await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

function click(host: HTMLElement, point: { x: number; y: number }): void {
  const init = {
    clientX: point.x,
    clientY: point.y,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    isPrimary: true,
    bubbles: true
  }
  host.dispatchEvent(new PointerEvent('pointerdown', init))
  host.dispatchEvent(new PointerEvent('pointerup', init))
}

function mockRenderer<NodeData>(): GraphRenderer<NodeData> {
  return {
    mount: vi.fn(),
    unmount: vi.fn(),
    resize: vi.fn(),
    render: vi.fn((snapshot: RenderSnapshot<NodeData>) => {
      void snapshot
    }),
    pick: vi.fn((): PickResult<NodeData> => ({
      type: 'canvas',
      screenPoint: { x: 0, y: 0 },
      worldPoint: { x: 0, y: 0 }
    })),
    destroy: vi.fn()
  }
}

function nodePick(point: {
  readonly x: number
  readonly y: number
}): PickResult<TestNodeData> {
  return {
    type: 'node',
    nodeId: 'a',
    screenPoint: point,
    worldPoint: { x: 0, y: 0 },
    distance: 0,
    node: {
      id: 'a',
      key: 'a',
      position: { x: 0, y: 0 },
      radius: 12,
      size: { width: 24, height: 24 },
      data: { label: 'Alpha' },
      attributes: {},
      needsLayout: false,
      style: {
        visible: true,
        fill: '#000000',
        stroke: '#000000',
        strokeWidth: 0,
        radius: 12,
        opacity: 1
      }
    }
  } as unknown as PickResult<TestNodeData>
}
