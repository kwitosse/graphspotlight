// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphFilter,
  attachGraphLegend,
  attachGraphNeighborhood,
  attachGraphTimeline,
  bridgeHiddenNodes,
  createGraphEngine,
  type GraphEngine,
  type GraphNeighborhoodOptions
} from '@graphspotlight/engine'
import {
  createCircularLayout,
  createHierarchicalLayout
} from '@graphspotlight/layouts'
import { Graph, GraphNeighborhood, type GraphRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  OnDemandCanvasGraphRenderer
} from '@graphspotlight/renderer'

interface Service {
  readonly team: string
  readonly since: number
}
/** source -> api -> orders -> stock -> disk, and api — docs without direction. */
const services: RawGraph<Service> = {
  nodes: ['source', 'api', 'orders', 'stock', 'disk', 'docs'].map(
    (id, index) => ({
      id,
      label: id,
      position: { x: index * 400, y: (index % 2) * 300 },
      data: { team: index % 2 ? 'even' : 'odd', since: 2000 + index }
    })
  ),
  edges: [
    ['source', 'api'],
    ['api', 'orders'],
    ['orders', 'stock'],
    ['stock', 'disk'],
    ['api', 'docs']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: target !== 'docs'
  }))
}

const settle = (milliseconds = 60) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
const nodesOf = (engine: GraphEngine<Service>) =>
  engine
    .viewSnapshot()
    .nodes.map(({ id }) => id)
    .join(' ')
const camera = (engine: GraphEngine<Service>) => {
  const { center, zoom } = engine.getViewport()
  return { center, zoom }
}
/** The interaction state that the renderer gets. */
const drawn = (engine: GraphEngine<Service>) => {
  const render = vi.spyOn(OnDemandCanvasGraphRenderer.prototype, 'render')
  engine.render()
  const { interaction } = render.mock.lastCall![0]
  render.mockRestore()
  return interaction
}
/** The items that a renderer draws clear while the others fade. */
const clearItems = (engine: GraphEngine<Service>) => {
  const interaction = drawn(engine)
  return [
    ...interaction.highlightedNodeIds,
    ...interaction.highlightedEdgeIds
  ].join(' ')
}
const ALL = 'source api orders stock disk docs'

let host: HTMLElement
beforeEach(() => {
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
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 800, 600)
  )
  // Camera moves end at once.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion')
  }))
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('attachGraphNeighborhood', () => {
  let engine: GraphEngine<Service>
  beforeEach(() => {
    engine = createGraphEngine({
      graph: services,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
  })
  afterEach(() => engine.destroy())
  const attach = (options: GraphNeighborhoodOptions) =>
    attachGraphNeighborhood(engine, options)

  it('does not bridge over nodes outside the neighborhood', () => {
    engine.store.addEdge({ id: 'far-1', source: 'source', target: 'disk' })
    engine.store.addEdge({ id: 'far-2', source: 'disk', target: 'docs' })
    engine.setViewProjection(bridgeHiddenNodes())
    const count = engine.viewSnapshot().edges.length
    attach({ nodeId: 'api' })
    expect(nodesOf(engine)).toBe('source api orders docs')
    expect(engine.viewSnapshot().edges).toHaveLength(3)
    engine.setViewFilters([
      { id: 'x', kind: 'node-filter', predicate: ({ id }) => id !== 'disk' }
    ])
    // Your own filter hides the disk now, so it is a hidden node to bridge.
    expect(engine.viewSnapshot().edges.length).toBeGreaterThan(3)
    expect(count).toBe(7)
  })

  it.each([
    [{ nodeId: 'api' }, 'source api orders docs'],
    [{ nodeId: 'api', steps: 0 }, 'api'],
    [{ nodeId: 'api', direction: 'out' }, 'api orders docs'],
    [{ nodeId: 'api', direction: 'in' }, 'source api docs'],
    [{ nodeId: 'api', direction: 'out', steps: 2 }, 'api orders stock docs'],
    [
      { nodeId: 'api', direction: 'out', steps: Infinity },
      'api orders stock disk docs'
    ],
    [{ nodeId: 'disk', direction: 'in', steps: 2 }, 'orders stock disk']
  ] as const)('shows what %o reaches', (options, expected) => {
    attach(options)
    expect(nodesOf(engine)).toBe(expected)
  })

  it('rejects steps that cannot be counted', () => {
    expect(() => attach({ nodeId: 'api', steps: 1.5 })).toThrow(/whole number/)
    expect(() => attach({ nodeId: 'api', steps: -1 })).toThrow(/whole number/)
    const onError = vi.fn()
    const handle = attach({ nodeId: 'api' })
    handle.update({ nodeId: 'api', steps: NaN, onError })
    expect(onError).toHaveBeenCalledOnce()
    expect(nodesOf(engine)).toBe('source api orders docs')
  })

  it('allows one neighborhood per graph', () => {
    const handle = attach({ nodeId: 'api' })
    expect(() => attach({ nodeId: 'disk' })).toThrow(/already/)
    handle()
    attach({ nodeId: 'disk' })()
    expect(nodesOf(engine)).toBe(ALL)
  })

  it('brings back places and camera, also after a change of the node', () => {
    engine.setViewport({ center: { x: 123, y: 45 }, zoom: 0.7 })
    const before = camera(engine)
    const { nodes } = engine.snapshot()
    const onViewportChange = vi.fn()
    const handle = attach({ nodeId: 'api', onViewportChange })
    expect(camera(engine)).not.toEqual(before)
    expect(onViewportChange).toHaveBeenCalledOnce()
    handle.update({ nodeId: 'disk', steps: 1, onViewportChange })
    engine.setViewport({ center: { x: 9, y: 9 }, zoom: 2 })
    handle.update({ nodeId: null, onViewportChange })
    expect(camera(engine)).toEqual(before)
    expect(nodesOf(engine)).toBe(ALL)
    expect(engine.snapshot().nodes).toEqual(nodes)
    handle.update({ nodeId: 'api' })
    handle()
    expect(camera(engine)).toEqual(before)
  })

  it('leaves the camera alone on request', () => {
    const before = camera(engine)
    const handle = attach({ nodeId: 'api', fitToView: false })
    expect(camera(engine)).toEqual(before)
    engine.setViewport({ center: { x: 9, y: 9 } })
    handle()
    expect(engine.getViewport().center).toEqual({ x: 9, y: 9 })
  })

  it('returns to the first camera when a move is interrupted', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    engine.setViewport({ center: { x: 123, y: 45 }, zoom: 0.7 })
    const before = camera(engine)
    const handle = attach({ nodeId: 'disk' })
    await settle(500)
    handle.update({ nodeId: null })
    await settle(100)
    expect(camera(engine)).not.toEqual(before)
    handle.update({ nodeId: 'api' })
    // A filter on the way does not stop the camera.
    await settle(100)
    const halfway = camera(engine)
    engine.setViewFilters([
      { id: 'app', kind: 'node-filter', predicate: ({ id }) => id !== 'docs' }
    ])
    await settle(500)
    expect(camera(engine)).not.toEqual(halfway)
    handle()
    await settle(500)
    expect(camera(engine)).toEqual(before)
  })

  it('fades the rest without changing the view', () => {
    const { view } = engine.viewSnapshot()
    const handle = attach({ nodeId: 'orders', others: 'fade' })
    expect(nodesOf(engine)).toBe(ALL)
    expect(engine.viewSnapshot().view).toBe(view)
    expect(clearItems(engine)).toBe('api orders stock api-orders orders-stock')
    // What the app or the pointer highlights comes first, and gives way again.
    const state = engine.getInteractionState()
    engine.setInteractionState({ ...state, highlightedNodeIds: ['disk'] })
    expect(clearItems(engine)).toBe('disk')
    engine.setInteractionState(state)
    expect(clearItems(engine)).toBe('api orders stock api-orders orders-stock')
    expect(engine.getInteractionState().highlightedNodeIds).toEqual([])
    handle.update({ nodeId: 'orders', others: 'hide' })
    expect(clearItems(engine)).toBe('')
    expect(nodesOf(engine)).toBe('api orders stock')
    handle.update({ nodeId: 'orders', others: 'fade' })
    expect(nodesOf(engine)).toBe(ALL)
    handle()
    expect(clearItems(engine)).toBe('')
  })

  it.each(['hide', 'fade'] as const)(
    'counts steps along what filters and the timeline leave visible (%s)',
    (others) => {
      const shown = () =>
        others === 'hide'
          ? nodesOf(engine)
          : drawn(engine).highlightedNodeIds.join(' ')
      const slider = document.createElement('div')
      const list = document.createElement('div')
      host.append(slider, list)
      const timeline = attachGraphTimeline(slider, engine, {
        nodeTime: ({ data }) => data?.since
      })
      attach({ nodeId: 'api', steps: 2, others })
      timeline.setTime(2002)
      expect(shown()).toBe('source api orders')
      timeline.setTime(2005)
      expect(shown()).toBe('source api orders stock docs')
      const filter = attachGraphFilter(list, engine, {
        facets: [{ label: 'Team', nodeValue: ({ id }) => String(id) }]
      })
      filter.setHidden({ Team: ['orders'] })
      expect(shown()).toBe('source api docs')
      filter()
      engine.setViewFilters([
        { id: 'e', kind: 'edge-filter', predicate: (e) => e.id !== 'api-docs' }
      ])
      expect(shown()).toBe('source api orders stock')
    }
  )

  it('counts steps after a legend that came later has hidden its items', () => {
    attach({ nodeId: 'api', steps: Infinity, direction: 'out' })
    const legend = document.createElement('div')
    host.append(legend)
    const removeLegend = attachGraphLegend(legend, engine, {
      sections: [
        { items: [{ label: 'Orders', node: ({ id }) => id === 'orders' }] }
      ]
    })
    expect(nodesOf(engine)).toBe('api orders stock disk docs')
    legend.querySelector('button')!.click()
    expect(nodesOf(engine)).toBe('api docs')
    removeLegend()
    expect(nodesOf(engine)).toBe('api orders stock disk docs')
  })

  it('shows nothing while its node is hidden, and all without its node', () => {
    const handle = attach({ nodeId: 'api' })
    const camera = engine.getViewport()
    engine.setViewFilters([
      { id: 'app', kind: 'node-filter', predicate: ({ id }) => id !== 'api' }
    ])
    expect(nodesOf(engine)).toBe('')
    engine.setViewFilters([])
    expect(nodesOf(engine)).toBe('source api orders docs')
    handle.update({ nodeId: 'unknown' })
    expect(nodesOf(engine)).toBe(ALL)
    expect(engine.getViewport()).toBe(camera)
  })

  it.each(['hide', 'fade'] as const)(
    'moves to a node that arrives later (%s)',
    async (others) => {
      const before = camera(engine)
      const handle = attach({ nodeId: 'new', others })
      expect(camera(engine)).toEqual(before)
      engine.store.addNode({ id: 'new', position: { x: 5000, y: 5000 } })
      await settle()
      expect(engine.getViewport().center.x).toBeCloseTo(5000)
      handle()
      expect(camera(engine)).toEqual(before)
    }
  )

  it.each(['hide', 'fade'] as const)(
    'works with open and closed groups (%s)',
    (others) => {
      const shown = () =>
        others === 'hide'
          ? engine.viewSnapshot().nodes
          : drawn(engine).highlightedNodeIds
      const groups = [
        { id: 'outer' },
        { id: 'inner', parentId: 'outer', nodeIds: ['orders', 'stock'] }
      ]
      const handle = attach({ nodeId: 'disk', others })
      engine.setViewGroups({ groups })
      expect(shown()).toHaveLength(2)
      engine.setViewGroups({ groups, collapsedGroupIds: ['outer'] })
      // disk and the closed group with stock in it
      expect(shown()).toHaveLength(2)
      const group = engine
        .viewSnapshot()
        .provenance.nodes.find(({ kind }) => kind === 'group')!
      handle.update({ nodeId: group.visibleKey, others })
      // the group, disk and api
      expect(shown()).toHaveLength(3)
      engine.setViewGroups({ groups })
      expect(shown()).toHaveLength(4)
    }
  )

  it.each(['hide', 'fade'] as const)(
    'lets a layout place every node, then shows its node again (%s)',
    async (others) => {
      const handle = attach({ nodeId: 'disk', others })
      const run = engine.startLayout(createCircularLayout({ radius: 900 }), {
        fitToView: true
      })
      expect(nodesOf(engine)).toBe(ALL)
      await run.finished
      await settle()
      expect(nodesOf(engine)).toBe(others === 'hide' ? 'stock disk' : ALL)
      for (const { position } of engine.snapshot().nodes)
        expect(Math.hypot(position!.x, position!.y)).toBeGreaterThan(500)
      const { zoom } = camera(engine)
      handle()
      // The camera returns to the new picture, not to the one before.
      expect(camera(engine).zoom).toBeLessThan(zoom)
      const back = camera(engine)
      engine.fitToView({ extent: 'rendered', maxZoom: 2 })
      expect(camera(engine).center.x).toBeCloseTo(back.center.x, -1)
    }
  )

  it('brings back the routes of hidden edges', async () => {
    // An edge past two layers bends around the nodes between them.
    engine.store.addEdge({
      id: 'long',
      source: 'source',
      target: 'stock',
      directed: true
    })
    await engine.startLayout(createHierarchicalLayout()).finished
    const routes = () =>
      (engine.getLayoutArtifacts().edgeRoutes ?? []).map(({ id }) => id)
    const before = routes()
    expect(before.length).toBeGreaterThan(0)
    const handle = attach({ nodeId: 'disk' })
    engine.render()
    expect(routes().length).toBeLessThan(before.length)
    handle()
    expect(routes()).toEqual(before)
    engine.store.updateNodePosition('api', { x: 7, y: 7 })
    expect(routes()).toEqual(before)
    engine.store.updateNodePosition('stock', { x: 7, y: 7 })
    expect(routes()).not.toContain('long')
  })
})

describe('GraphNeighborhood in React', () => {
  it('follows its props and gives the graph back', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const root = createRoot(host)
    const ref = React.createRef<GraphRef<Service>>()
    const onViewportChange = vi.fn()
    const onError = vi.fn()
    const render = async (options?: GraphNeighborhoodOptions) => {
      await act(async () =>
        root.render(
          React.createElement(
            React.StrictMode,
            null,
            React.createElement(
              Graph<Service>,
              { graph: services, ref, onViewportChange, onError },
              options && React.createElement(GraphNeighborhood, options)
            )
          )
        )
      )
      await act(() => settle())
    }
    await render()
    const engine = ref.current!.getEngine()!
    const before = camera(engine)
    onViewportChange.mockClear()
    await render({ nodeId: 'api', direction: 'in' })
    expect(nodesOf(engine)).toBe('source api docs')
    expect(onViewportChange).toHaveBeenCalled()
    await render({ nodeId: 'api', direction: 'in', steps: 0.5 })
    expect(onError).toHaveBeenCalled()
    await render({ nodeId: 'api', steps: 3 })
    expect(nodesOf(engine)).toBe(ALL)
    await render()
    expect(nodesOf(engine)).toBe(ALL)
    expect(camera(engine)).toEqual(before)
    await act(async () => root.unmount())
  })
})
