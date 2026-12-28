import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { snapshotToRawGraph } from '@graphspotlight/core'

import {
  Graph,
  SlimGraph,
  bridgeHiddenNodes,
  type GraphProps,
  type GraphRef,
  type GraphNodeClickEvent
} from '@graphspotlight/react'
import { loadRegionGesture } from '@graphspotlight/interactions/internal'
import type {
  GraphRenderer,
  PickResult,
  RenderSnapshot
} from '@graphspotlight/renderer'
import {
  DEFAULT_RENDER_THEME,
  type GraphRegionProposal
} from '@graphspotlight/renderer'
import {
  createGridLayout,
  DEFAULT_GRID_LAYOUT_CELL_WIDTH,
  type GraphLayout
} from '@graphspotlight/layouts'

interface TestNodeData {
  readonly label: string
}

interface MountedGraph {
  readonly renderer: GraphRenderer<TestNodeData>
  readonly rendererFactory: () => GraphRenderer<TestNodeData>
  readonly container: HTMLDivElement
  readonly ready: () => GraphRef<TestNodeData>
  readonly root: ReactTestRenderer
}

describe('Graph React wrapper', () => {
  it('connects through hidden nodes with viewProjection', async () => {
    const graph = {
      nodes: ['a', 'hub', 'b'].map((id) => ({ id, position: { x: 0, y: 0 } })),
      edges: [
        { id: 1, source: 'a', target: 'hub' },
        { id: 2, source: 'hub', target: 'b' }
      ]
    }
    const props = {
      graph,
      viewFilters: [
        {
          id: 'no-hub',
          kind: 'node-filter' as const,
          predicate: ({ id }: { readonly id: unknown }) => id !== 'hub'
        }
      ]
    }
    const mounted = await mountGraph({
      ...props,
      viewProjection: bridgeHiddenNodes()
    })
    const edges = () => mounted.ready().getEngine()!.viewSnapshot().edges.length
    expect(edges()).toBe(1)
    const update = (next: Partial<GraphProps<TestNodeData>>) =>
      act(async () =>
        mounted.root.update(
          React.createElement(Graph<TestNodeData>, {
            rendererFactory: mounted.rendererFactory,
            ...props,
            ...next
          })
        )
      )
    await update({})
    expect(edges()).toBe(0)
    await update({ viewProjection: bridgeHiddenNodes() })
    expect(edges()).toBe(1)
  })

  it('stays mounted when highlightNeighbors changes while a filter fails', async () => {
    const onError = vi.fn()
    const viewFilters = [
      {
        id: 'broken',
        kind: 'node-filter' as const,
        predicate: ({ id }: { readonly id: unknown }) => {
          if (id === 'b') throw new Error('No such field')
          return true
        }
      }
    ]
    const mounted = await mountGraph({ onError, viewFilters })
    const a = { id: 'a', position: { x: 0, y: 0 } }
    const graph = { nodes: [a, { id: 'b', position: { x: 50, y: 0 } }] }
    const update = (props: Partial<GraphProps<TestNodeData>>) =>
      act(async () =>
        mounted.root.update(
          React.createElement(Graph<TestNodeData>, {
            graph,
            graphUpdatePolicy: 'preserve',
            rendererFactory: mounted.rendererFactory,
            viewFilters,
            onError,
            ...props
          })
        )
      )
    await update({})
    expect(onError).toHaveBeenCalledOnce()
    await update({ highlightNeighbors: false })
    expect(onError).toHaveBeenCalledOnce()
    expect(mounted.root.toJSON()).not.toBeNull()
    await act(async () => mounted.root.unmount())
  })

  it.each([
    { label: 'accepted graph input', options: {}, expectedFocus: true },
    {
      label: 'host-managed focus',
      options: { focusOnPointerDown: false },
      expectedFocus: false
    },
    {
      label: 'page-owned touch',
      options: { interactive: { touchOwnership: 'page' } } as const,
      pointerType: 'touch',
      expectedFocus: false
    },
    {
      label: 'an HTML control',
      options: {},
      overlay: true,
      expectedFocus: false
    }
  ])('respects focus ownership for $label', async (scenario) => {
    const mounted = await mountGraph(scenario.options)
    const surface = mounted.root.root.findByType('div')
    const event = {
      ...pointerEvent(mounted.container, { x: 0, y: 0 }),
      pointerType: scenario.pointerType ?? 'mouse',
      target: scenario.overlay
        ? { parentElement: mounted.container, localName: 'input' }
        : mounted.container
    }
    await act(async () => surface.props.onPointerDown(event))
    if (scenario.expectedFocus)
      expect(mounted.container.focus).toHaveBeenCalledWith({
        preventScroll: true
      })
    else expect(mounted.container.focus).not.toHaveBeenCalled()
    await act(async () => mounted.root.unmount())
  })

  it('arranges nodes without positions when no layout is given', async () => {
    const graph = {
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [{ id: 'a-b', source: 'a', target: 'b' }]
    } as never
    const placed = async (props: object) => {
      const { ready } = await mountGraph({ graph, ...props })
      const engine = ready().getEngine()!
      await act(() =>
        vi.waitFor(() =>
          expect(engine.getDiagnostics().runtime.activeLayouts).toBe(0)
        )
      )
      return engine
        .snapshot()
        .nodes.map(({ position }) => position && `${position.x},${position.y}`)
    }
    const automatic = await placed({})
    expect(new Set(automatic).size).toBe(3)
    expect(automatic).not.toContain(null)
    expect(await placed({})).toEqual(automatic)
    expect(await placed({ layout: null })).toEqual([null, null, null])
  })

  describe('with positions from the application', () => {
    const graph = {
      nodes: [
        { id: 'a', data: { label: 'A' }, position: { x: 5000, y: 4000 } },
        { id: 'b', data: { label: 'B' }, position: { x: 5300, y: 4100 } }
      ]
    }
    const nearby = {
      nodes: [
        { id: 'c', data: { label: 'C' }, position: { x: 0, y: 0 } },
        ...graph.nodes
      ]
    }
    const centered = { x: 5150, y: 4050 }
    const camera = (mounted: MountedGraph) =>
      mounted.ready().getEngine()!.getViewport()
    const near = (mounted: MountedGraph) => {
      const { center } = camera(mounted)
      return Math.hypot(center.x - centered.x, center.y - centered.y) < 50
    }
    const rerender = (mounted: MountedGraph, props: object) =>
      act(async () =>
        mounted.root.update(
          React.createElement(Graph<TestNodeData>, {
            graph,
            rendererFactory: mounted.rendererFactory,
            ...props
          })
        )
      )

    it('brings the graph into view before onReady', async () => {
      for (const layout of [null, undefined]) {
        let atReady = 0
        const mounted = await mountGraph({
          graph,
          layout,
          onReady: (view) => {
            atReady = view.getEngine()!.getViewport().center.x
          }
        })
        expect(near(mounted)).toBe(true)
        expect(atReady).toBe(camera(mounted).center.x)
      }
    })

    it('does the same in SlimGraph', async () => {
      let center = { x: 0, y: 0 }
      await act(async () => {
        create(
          React.createElement(SlimGraph<TestNodeData>, {
            graph,
            layout: null,
            rendererFactory: () => mockRenderer<TestNodeData>(),
            onReady: (view) => {
              center = view.getEngine()!.getViewport().center
            }
          }),
          { createNodeMock: () => testContainer() }
        )
      })
      expect(center.x).toBeGreaterThan(4900)
    })

    it('shows the whole graph unless the app sets a camera', async () => {
      const center = { x: -700, y: 20 }
      for (const layout of [null, undefined]) {
        const mounted = await mountGraph({ graph: nearby, layout })
        expect(camera(mounted).center).toEqual({ x: 2650, y: 2050 })
        await rerender(mounted, {
          layout,
          graphUpdatePolicy: 'preserve',
          graph: {
            nodes: [...nearby.nodes, { id: 'd', position: { x: -9000, y: 0 } }]
          }
        })
        expect(camera(mounted).center).toEqual({ x: 2650, y: 2050 })
      }
      expect(
        camera(await mountGraph({ graph, defaultViewport: { center } })).center
      ).toEqual(center)
      expect(
        camera(await mountGraph({ graph, viewport: { center } })).center
      ).toEqual(center)
      expect(
        camera(
          await mountGraph({
            graph,
            onReady: (view) => view.getEngine()!.setViewport({ center })
          })
        ).center
      ).toEqual(center)
    })

    it('follows fitToViewOnLayout', async () => {
      const always = await mountGraph({
        graph: nearby,
        layout: null,
        fitToViewOnLayout: true
      })
      expect(camera(always).center).toEqual({ x: 2650, y: 2050 })
      const never = await mountGraph({ graph, fitToViewOnLayout: false })
      expect(camera(never).center).toEqual({ x: 0, y: 0 })
    })

    it('frames late data once and then keeps the camera', async () => {
      const mounted = await mountGraph({
        graph: { nodes: [] },
        layout: null,
        graphUpdatePolicy: 'preserve'
      })
      const settled = async (props: object) => {
        await rerender(mounted, {
          layout: null,
          graphUpdatePolicy: 'preserve',
          ...props
        })
        mounted.ready().getEngine()!.render()
      }
      // A new theme replaces the engine before anything was on screen.
      const theme = { node: { fill: '#112233' } }
      await settled({ graph: { nodes: [] }, theme })
      expect(near(mounted)).toBe(false)
      await settled({ graph, theme })
      expect(near(mounted)).toBe(true)
      const center = { x: -700, y: 20 }
      mounted.ready().getEngine()!.setViewport({ center })
      await settled({ graph: nearby, theme })
      await settled({ graph: nearby, theme: { node: { fill: '#445566' } } })
      expect(camera(mounted).center).toEqual(center)
    })
  })

  it('applies style rules, anchors and filters without a new engine', async () => {
    const graph = {
      nodes: [
        { id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } },
        { id: 'b', data: { label: 'Beta' }, position: { x: 200, y: 0 } }
      ],
      edges: [{ id: 'a-b', source: 'a', target: 'b' }]
    }
    const onError = vi.fn()
    const onReady = vi.fn()
    const { ready, root, renderer, rendererFactory } = await mountGraph({
      graph,
      onError,
      onReady,
      styleRules: {
        nodes: [
          {
            id: 'beta',
            when: (node) => node.data?.label === 'Beta',
            appearance: { node: { fill: '#dc2626' } }
          }
        ]
      },
      edgeAnchors: () => ({ source: { x: 10, y: 5 } })
    })
    const engine = ready().getEngine()!
    const frame = () => {
      engine.render()
      return vi.mocked(renderer.render).mock.lastCall![0]
    }
    expect(frame().nodes[1]!.style.fill).toBe('#dc2626')
    expect(frame().edges[0]!.sourceAnchor).toEqual({ x: 10, y: 5 })

    const update = (props: Partial<GraphProps<TestNodeData>>) =>
      act(async () =>
        root.update(
          React.createElement(Graph<TestNodeData>, {
            graph,
            rendererFactory,
            onError,
            onReady,
            ...props
          })
        )
      )
    await update({
      styleRules: {
        nodes: [{ id: 'all', appearance: { node: { fill: '#16a34a' } } }]
      },
      viewFilters: [
        { id: 'only-a', kind: 'node-filter', predicate: ({ id }) => id === 'a' }
      ]
    })
    expect(frame().nodes.map(({ id }) => id)).toEqual(['a'])
    expect(frame().nodes[0]!.style.fill).toBe('#16a34a')
    expect(engine.snapshot().nodes).toHaveLength(2)

    // A failing rule is reported and leaves the accepted rules in place.
    await update({
      styleRules: {
        nodes: [
          {
            id: 'broken',
            appearance: () => {
              throw new Error('broken rule')
            }
          }
        ]
      }
    })
    expect(onError).toHaveBeenCalledOnce()
    expect(frame().nodes.map(({ style }) => style.fill)).toEqual([
      '#16a34a',
      '#16a34a'
    ])
    await update({})
    expect(frame().nodes[0]!.style.fill).toBe(DEFAULT_RENDER_THEME.node.fill)
    expect(frame().edges[0]!.sourceAnchor).toBeUndefined()
    expect(ready().getEngine()).toBe(engine)
    expect(onReady).toHaveBeenCalledOnce()
  })

  it('switches graph and filters together without mixing them', async () => {
    const graphOf = (...ids: string[]) => ({
      nodes: ids.map((id, x) => ({
        id,
        data: { label: id },
        position: { x, y: 0 }
      }))
    })
    const filterFor = (known: string[], hidden: string) => [
      {
        id: 'hide',
        kind: 'node-filter' as const,
        predicate: ({ id }: { id: unknown }) => {
          if (!known.includes(String(id))) throw new Error('wrong graph')
          return id !== hidden
        }
      }
    ]
    const onError = vi.fn()
    const { ready, root, rendererFactory } = await mountGraph({
      graph: graphOf('a', 'b'),
      viewFilters: filterFor(['a', 'b'], 'b'),
      onError
    })
    await act(async () =>
      root.update(
        React.createElement(Graph<TestNodeData>, {
          graph: graphOf('c', 'd'),
          viewFilters: filterFor(['c', 'd'], 'c'),
          rendererFactory,
          onError
        })
      )
    )
    expect(onError).not.toHaveBeenCalled()
    expect(
      ready()
        .getEngine()!
        .viewSnapshot()
        .nodes.map(({ id }) => id)
    ).toEqual(['d'])
  })

  it.each([
    ['the automatic layout', undefined],
    ['a supplied layout', createGridLayout()]
  ])('places nodes a filter reveals with %s', async (_label, layout) => {
    const graph = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } as never
    const onError = vi.fn()
    const { ready, root, rendererFactory } = await mountGraph({
      graph,
      layout,
      onError,
      viewFilters: [
        { id: 'hide', kind: 'node-filter', predicate: ({ id }) => id !== 'c' }
      ]
    })
    await act(async () => {})
    const positions = () =>
      ready()
        .getEngine()!
        .snapshot()
        .nodes.map(({ position }) => position && `${position.x},${position.y}`)
    expect(positions()[2]).toBeNull()
    await act(async () =>
      root.update(
        React.createElement(Graph<TestNodeData>, {
          graph,
          layout,
          onError,
          rendererFactory
        })
      )
    )
    await act(async () => {})
    expect(positions()).not.toContain(null)
    expect(new Set(positions()).size).toBe(3)
    expect(onError).not.toHaveBeenCalled()
  })

  it('restarts a running layout when a filter changes the view', async () => {
    const finish: (() => void)[] = []
    const layout: GraphLayout<TestNodeData> = {
      name: 'slow',
      run: (graph) =>
        new Promise((resolve) => {
          finish.push(() => resolve(createGridLayout().run(graph) as never))
        })
    }
    const graph = { nodes: [{ id: 'a' }, { id: 'b' }] } as never
    const onError = vi.fn()
    const { ready, root, rendererFactory } = await mountGraph({
      graph,
      layout,
      onError
    })
    await act(async () =>
      root.update(
        React.createElement(Graph<TestNodeData>, {
          graph,
          layout,
          onError,
          rendererFactory,
          viewFilters: [
            {
              id: 'hide',
              kind: 'node-filter',
              predicate: ({ id }) => id !== 'b'
            }
          ]
        })
      )
    )
    expect(finish).toHaveLength(2)
    await act(async () => finish.forEach((done) => done()))
    expect(onError).not.toHaveBeenCalled()
    expect(ready().getEngine()!.snapshot().nodes[0]!.position).not.toBeNull()
  })

  it('reports a double click on a node', async () => {
    const onNodeDoubleClick = vi.fn()
    const { container, renderer, root } = await mountGraph({
      onNodeDoubleClick
    })
    const surface = root.root.findByType('div')
    const nativeEvent = {} as MouseEvent
    const click = () =>
      surface.props.onDoubleClick({
        ...pointerEvent(container, { x: 30, y: 40 }),
        target: container,
        nativeEvent
      })
    click()
    expect(onNodeDoubleClick).not.toHaveBeenCalled()
    vi.mocked(renderer.pick).mockImplementation((point) => nodePick(point))
    click()
    expect(onNodeDoubleClick).toHaveBeenCalledOnce()
    expect(onNodeDoubleClick).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: 'a',
        screenPoint: { x: 30, y: 40 },
        nativeEvent
      })
    )
  })

  it('centers a visible node and exports an image through the ref', async () => {
    const onViewportChange = vi.fn()
    const { ready, renderer } = await mountGraph({
      onViewportChange,
      graph: {
        nodes: [
          { id: 'a', position: { x: 40, y: 60 } },
          { id: 7, position: { x: 0, y: 0 } }
        ]
      } as never,
      viewFilters: [
        { id: 'hide', kind: 'node-filter', predicate: ({ id }) => id !== 7 }
      ]
    })
    expect(ready().centerOnNode('a', { zoom: 2 })).toBe(true)
    expect(ready().getViewport()).toMatchObject({
      center: { x: 40, y: 60 },
      zoom: 2
    })
    expect(onViewportChange).toHaveBeenCalledOnce()
    expect(ready().centerOnNode(7)).toBe(false)
    expect(ready().centerOnNode('unknown')).toBe(false)

    onViewportChange.mockClear()
    ready().setViewport({ center: { x: 0, y: 0 } })
    ready().centerOnNode('a', { durationMs: 200, reducedMotion: true })
    await act(async () => {})
    expect(ready().getViewport()!.center).toEqual({ x: 40, y: 60 })
    expect(onViewportChange).toHaveBeenCalledTimes(2)

    expect(() => ready().exportImage()).toThrow('not supported')
    const image = { dataUrl: 'data:image/png;base64,' }
    renderer.exportImage = vi.fn(() => image as never)
    expect(ready().exportImage({ scope: 'graph' })).toBe(image)
    expect(renderer.exportImage).toHaveBeenCalledWith({ scope: 'graph' })

    expect(() => ready().exportSvg()).toThrow('not supported')
    renderer.exportSvg = vi.fn(() => ({ svg: '<svg/>' }) as never)
    expect(ready().exportSvg({ scope: 'graph', scale: 1 })!.svg).toBe('<svg/>')
    expect(renderer.exportSvg).toHaveBeenCalledWith({
      scope: 'graph',
      scale: 1
    })
  })

  it('keeps an edge color under highlight with replaced interaction styles', async () => {
    const { ready, renderer } = await mountGraph({
      graph: {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 200, y: 0 } }
        ],
        edges: [{ id: 'a-b', source: 'a', target: 'b' }]
      } as never,
      theme: { edge: { stroke: '#d1293d' } },
      highlight: { highlightedNodeIds: ['a'], highlightedEdgeIds: ['a-b'] },
      interactionStyleMode: 'replace',
      interactionStyles: { dimmed: { node: { opacity: 0.3 } } }
    })
    ready().getEngine()!.render()
    const { nodes, edges } = vi.mocked(renderer.render).mock.lastCall![0]
    expect(edges[0]!.style.stroke).toBe('#d1293d')
    expect(nodes[1]!.style.opacity).toBe(0.3)
  })

  it('leaves supplied positions and a layout started in onReady alone', async () => {
    const { ready } = await mountGraph({
      graph: {
        nodes: [{ id: 'a', position: { x: 5, y: 6 } }, { id: 'b' }]
      } as never
    })
    expect(ready().getEngine()!.snapshot().nodes[1]!.position).toBeNull()

    const run = vi.fn()
    const hosted = await mountGraph({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] } as never,
      layout: { name: 'unused', run },
      onReady: (api) =>
        void api.getEngine()!.startLayout(createGridLayout(), {
          fitToView: false
        })
    })
    await act(async () => {})
    const [a, b] = hosted.ready().getEngine()!.snapshot().nodes
    expect(Math.abs(a!.position!.x - b!.position!.x)).toBe(
      DEFAULT_GRID_LAYOUT_CELL_WIDTH
    )
    expect(run).not.toHaveBeenCalled()
  })

  it('reports the camera after a layout fits the graph', async () => {
    const onViewportChange = vi.fn()
    const { ready } = await mountGraph({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] } as never,
      layout: createGridLayout(),
      fitToViewOnLayout: true,
      onViewportChange
    })
    await act(() => vi.waitFor(() => expect(onViewportChange).toBeCalled()))
    const viewport = ready().getEngine()!.getViewport()
    expect(onViewportChange.mock.calls).toEqual([[viewport, 'layout']])
  })

  it('reports a pending layout failure to the current error callback', async () => {
    const previous = vi.fn()
    const current = vi.fn()
    let rejectLayout!: (error: Error) => void
    const layout: GraphLayout<TestNodeData> = {
      name: 'pending',
      run: () =>
        new Promise((_resolve, reject) => {
          rejectLayout = reject
        })
    }
    const graph = { nodes: [{ id: 'a', data: { label: 'Alpha' } }] }
    const mounted = await mountGraph({ graph, layout, onError: previous })
    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph,
          layout,
          rendererFactory: mounted.rendererFactory,
          onError: current
        })
      )
    })
    const failure = new Error('Active layout failed')
    await act(async () => rejectLayout(failure))
    expect(current.mock.calls).toEqual([[failure]])
    expect(previous).not.toHaveBeenCalled()
    await act(async () => mounted.root.unmount())
  })

  it('spreads the nodes when the first layout fails, and only then', async () => {
    const failure = new Error('no tree')
    const layout: GraphLayout<TestNodeData> = {
      name: 'failing',
      run: () => Promise.reject(failure)
    }
    const onError = vi.fn()
    const nodes = ['a', 'b', 'c'].map((id) => ({ id, data: { label: id } }))
    const mounted = await mountGraph({ graph: { nodes }, layout, onError })
    const places = () =>
      mounted
        .ready()
        .getEngine()!
        .snapshot()
        .nodes.map(({ position }) => position && `${position.x} ${position.y}`)
    await vi.waitFor(() => expect(places()).not.toContain(null))
    expect(new Set(places()).size).toBe(3)
    expect(onError.mock.calls).toEqual([[failure]])

    const placed = nodes.map((node, x) => ({ ...node, position: { x, y: 0 } }))
    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph: { nodes: placed },
          layout,
          rendererFactory: mounted.rendererFactory,
          onError
        })
      )
    })
    await act(async () => new Promise((resolve) => setTimeout(resolve, 60)))
    expect(places()).toEqual(['0 0', '1 0', '2 0'])
    expect(onError).toHaveBeenCalledTimes(2)
    await act(async () => mounted.root.unmount())
  })

  it('keeps a highlighted path bright through a closed group', async () => {
    const mounted = await mountGraph({
      graph: {
        nodes: ['s', 'a', 'b', 't'].map((id, x) => ({
          id,
          data: { label: id },
          position: { x: x * 100, y: 0 }
        })),
        edges: [
          { id: 'sa', source: 's', target: 'a' },
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'bt', source: 'b', target: 't' }
        ]
      },
      groups: [{ id: 'g', nodeIds: ['a', 'b'] }],
      collapsedGroupIds: ['g'],
      highlight: {
        highlightedNodeIds: ['s', 'a', 'b', 't'],
        highlightedEdgeIds: ['sa', 'ab', 'bt']
      }
    })
    mounted.ready().getEngine()!.render()
    const { nodes, edges } = vi.mocked(mounted.renderer.render).mock
      .lastCall![0]
    expect(nodes).toHaveLength(3)
    expect(edges).toHaveLength(2)
    expect([...nodes, ...edges].map(({ style }) => style.opacity)).toEqual([
      1, 1, 1, 1, 1
    ])
    await act(async () => mounted.root.unmount())
  })

  it('does not echo an equivalent controlled viewport back to its owner', async () => {
    const viewport = { center: { x: 10, y: 20 }, zoom: 1.2 }
    const graph = { nodes: [{ id: 'a', data: { label: 'Alpha' } }] }
    const viewportChange = vi.fn()
    const mounted = await mountGraph({
      graph,
      viewport,
      onViewportChange: viewportChange
    })
    viewportChange.mockClear()
    const engine = mounted.ready().getEngine()!
    const publish = vi.spyOn(engine, 'setViewport')
    const props = {
      graph,
      rendererFactory: mounted.rendererFactory,
      onViewportChange: viewportChange
    }
    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          ...props,
          viewport: { center: { ...viewport.center }, zoom: viewport.zoom }
        })
      )
    })
    expect(publish).not.toHaveBeenCalled()
    expect(viewportChange).not.toHaveBeenCalled()
    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          ...props,
          viewport: { zoom: 1.5 }
        })
      )
    })
    expect(publish.mock.calls).toEqual([[{ zoom: 1.5 }]])
    expect(viewportChange.mock.calls).toEqual([
      [expect.objectContaining({ center: viewport.center, zoom: 1.5 }), 'app']
    ])
    await act(async () => mounted.root.unmount())
  })

  it('keeps errors from a retired pending layout out of the replacement runtime', async () => {
    const onError = vi.fn()
    let rejectRetired!: (error: Error) => void
    const pending: GraphLayout<TestNodeData> = {
      name: 'retired-pending',
      run: () =>
        new Promise((_resolve, reject) => {
          rejectRetired = reject
        })
    }
    const mounted = await mountGraph({ layout: pending, onError })
    const replacementFailure = new Error('Current layout failed')
    const current: GraphLayout<TestNodeData> = {
      name: 'current-failure',
      run: () => {
        throw replacementFailure
      }
    }
    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph: { nodes: [{ id: 'a', data: { label: 'Alpha' } }] },
          rendererFactory: mounted.rendererFactory,
          layout: current,
          onError
        })
      )
    })
    // The replacement's real failure is reported; retiring the old engine is not.
    expect(onError.mock.calls).toEqual([[replacementFailure]])
    await act(async () => rejectRetired(new Error('Late retired result')))
    expect(onError.mock.calls).toEqual([[replacementFailure]])
    await act(async () => mounted.root.unmount())
  })

  it('does not report pending automatic layout cancellation after React unmounts', async () => {
    const onError = vi.fn()
    const pending: GraphLayout<TestNodeData> = {
      name: 'unmount-pending',
      run: () => new Promise(() => {})
    }
    const mounted = await mountGraph({ layout: pending, onError })
    await act(async () => mounted.root.unmount())
    expect(onError).not.toHaveBeenCalled()
  })

  it('guards a genuinely pending controlled region proposal against newer accepted React selection', async () => {
    const graph = {
      nodes: [{ id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } }]
    }
    const empty = { selectedNodeIds: [], selectedEdgeIds: [] }
    const proposalCallback = vi.fn()
    await loadRegionGesture()
    const interactive = {
      regionSelection: { activation: 'background' as const }
    }
    const mounted = await mountGraph({
      graph,
      selection: empty,
      interactive,
      onSelectionChange: proposalCallback
    })
    const div = mounted.root.root.findByType('div')
    await act(async () => {
      div.props.onPointerDown(
        pointerEvent(mounted.container, { x: 200, y: 100 })
      )
      div.props.onPointerMove(
        pointerEvent(mounted.container, { x: 440, y: 360 })
      )
      div.props.onPointerUp(pointerEvent(mounted.container, { x: 440, y: 360 }))
    })
    expect(proposalCallback).toHaveBeenCalledTimes(1)
    const [next, meta] = proposalCallback.mock.calls[0] as [
      unknown,
      GraphRegionProposal
    ]
    expect(next).toEqual({ selectedNodeIds: ['a'], selectedEdgeIds: [] })
    expect(meta.isCurrent()).toBe(true)
    expect(mounted.ready().getSelection()).toEqual(empty)
    const newer = { selectedNodeIds: ['newer'], selectedEdgeIds: [] }
    await act(async () =>
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph,
          interactive,
          rendererFactory: mounted.rendererFactory,
          selection: newer,
          onSelectionChange: proposalCallback
        })
      )
    )
    expect(meta.isCurrent()).toBe(false)
    if (meta.isCurrent()) mounted.ready().setSelection(next as typeof newer)
    expect(mounted.ready().getSelection()).toEqual(newer)
    await act(async () => mounted.root.unmount())
    expect(meta.isCurrent()).toBe(false)
  })
  it('forwards same-owner label hover changes and click metadata without changing owner selection semantics', async () => {
    const hover = vi.fn(),
      click = vi.fn()
    const mounted = await mountGraph({
      onHoverChange: hover,
      onNodeClick: click
    })
    const div = mounted.root.root.findByType('div')
    const point = { x: 100, y: 100 }
    const labelPick = (id: string): PickResult<TestNodeData> =>
      ({
        ...nodePick(point),
        label: {
          id,
          ownerType: 'node',
          ownerId: 'a',
          ownerKey: 'a',
          text: `Full ${id}`,
          position: { x: 0, y: 0 },
          style: DEFAULT_RENDER_THEME.label,
          screenCenter: point,
          bounds: { left: 80, right: 120, top: 90, bottom: 110 }
        }
      }) as PickResult<TestNodeData>
    vi.mocked(mounted.renderer.pick).mockReturnValue(labelPick('first'))
    await act(async () =>
      div.props.onPointerMove(pointerEvent(mounted.container, point))
    )
    const state = mounted.ready().getEngine()!.getInteractionState()
    vi.mocked(mounted.renderer.pick).mockReturnValue(labelPick('second'))
    await act(async () =>
      div.props.onPointerMove(pointerEvent(mounted.container, point))
    )
    expect(hover.mock.calls.map(([target]) => target.label.id)).toEqual([
      'first',
      'second'
    ])
    expect(mounted.ready().getEngine()!.getInteractionState()).toBe(state)
    await act(async () => {
      div.props.onPointerDown(pointerEvent(mounted.container, point))
      div.props.onPointerUp(pointerEvent(mounted.container, point))
    })
    expect(click).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: 'a',
        label: expect.objectContaining({ id: 'second', text: 'Full second' })
      })
    )
    expect(mounted.ready().getSelection()).toEqual({
      selectedNodeIds: ['a'],
      selectedEdgeIds: []
    })
    await act(async () => mounted.root.unmount())
  })
  it('shares anchored touch pinch and remaining-finger pan without ghost selection', async () => {
    const onViewportChange = vi.fn(),
      onSelectionChange = vi.fn(),
      onNodeClick = vi.fn()
    const mounted = await mountGraph({
      defaultViewport: {},
      onViewportChange,
      onSelectionChange,
      onNodeClick
    })
    vi.mocked(mounted.renderer.pick).mockReturnValue({
      type: 'canvas',
      screenPoint: { x: 0, y: 0 },
      worldPoint: { x: 0, y: 0 }
    })
    const div = mounted.root.root.findByType('div')
    const touch = (id: number, x: number) => ({
      ...pointerEvent(mounted.container, { x, y: 200 }),
      pointerId: id,
      pointerType: 'touch',
      isPrimary: id === 1
    })
    await act(async () => {
      div.props.onPointerDown(touch(1, 200))
      div.props.onPointerDown(touch(2, 400))
      div.props.onPointerMove(touch(2, 500))
    })
    expect(mounted.ready().getViewport()!.zoom).toBe(1.5)
    const before = mounted.ready().getViewport()!
    await act(async () => {
      div.props.onPointerUp(touch(2, 500))
      div.props.onPointerMove(touch(1, 215))
      div.props.onPointerUp(touch(1, 215))
    })
    expect(mounted.ready().getViewport()!.center.x).toBeCloseTo(
      before.center.x - 10
    )
    expect(onSelectionChange).not.toHaveBeenCalled()
    expect(onNodeClick).not.toHaveBeenCalled()
    expect(onViewportChange).toHaveBeenCalled()
    await act(async () => mounted.root.unmount())
  })
  it('leaves page-owned touches and descendant form controls outside graph gestures', async () => {
    const mounted = await mountGraph({
      interactive: { touchOwnership: 'page' }
    })
    const div = mounted.root.root.findByType('div')
    expect(div.props.style.touchAction).toBe('auto')
    const touch = {
      ...pointerEvent(mounted.container, { x: 100, y: 100 }),
      pointerType: 'touch'
    }
    await act(async () => {
      div.props.onPointerDown(touch)
      div.props.onPointerMove({ ...touch, clientX: 200 })
      div.props.onPointerUp(touch)
    })
    expect(touch.preventDefault).not.toHaveBeenCalled()
    vi.mocked(mounted.renderer.pick).mockClear()
    const form = {
      ...pointerEvent(mounted.container, { x: 100, y: 100 }),
      target: { tagName: 'INPUT' }
    }
    await act(async () => {
      div.props.onPointerDown(form)
      div.props.onPointerMove(form)
      div.props.onPointerUp(form)
    })
    expect(mounted.renderer.pick).not.toHaveBeenCalled()
    await act(async () => mounted.root.unmount())
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('mounts and destroys a GraphEngine through a renderer factory', async () => {
    const mounted = await mountGraph()

    expect(mounted.renderer.mount).toHaveBeenCalledWith(mounted.container)
    expect(mounted.renderer.resize).toHaveBeenCalledWith({
      width: 640,
      height: 480
    })
    expect(mounted.ready().getEngine()?.snapshot().nodes).toHaveLength(1)

    await act(async () => {
      mounted.root.unmount()
    })

    expect(mounted.renderer.unmount).toHaveBeenCalledTimes(1)
    expect(mounted.renderer.destroy).toHaveBeenCalledTimes(1)
    expect(mounted.ready().getEngine()).toBeNull()
  })

  it('reports teardown errors after releasing all owned React resources', async () => {
    const reported = vi.spyOn(console, 'error').mockImplementation(() => {})
    const mounted = await mountGraph()
    const engine = mounted.ready().getEngine()!
    vi.spyOn(engine, 'getInteractionState').mockImplementationOnce(() => {
      throw new Error('Gesture state read failed during cleanup')
    })

    await act(async () => mounted.root.update(null))

    expect(mounted.renderer.destroy).toHaveBeenCalledOnce()
    expect(mounted.ready().getEngine()).toBeNull()
    expect(mounted.container.removeEventListener).toHaveBeenCalledWith(
      'wheel',
      expect.any(Function)
    )
    // React 18 reports passive cleanup errors from the detached fiber.
    expect(reported.mock.calls.flat()).toContain(
      'AggregateError: Graph gesture cleanup failed.'
    )
    await act(async () => mounted.root.unmount())
  })

  it('retires the React runtime if its engine is destroyed during an active pointer gesture', async () => {
    const onError = vi.fn()
    const onLongPress = vi.fn()
    let rejectLayout!: (error: Error) => void
    const layout: GraphLayout<TestNodeData> = {
      name: 'retired-layout',
      run: () =>
        new Promise((_resolve, reject) => {
          rejectLayout = reject
        })
    }
    const mounted = await mountGraph({
      graphUpdatePolicy: 'preserve',
      layout,
      onError,
      onLongPress
    })
    const ref = mounted.ready()
    const engine = ref.getEngine()!
    const div = mounted.root.root.findByType('div')
    const touch = {
      ...pointerEvent(mounted.container, { x: 100, y: 100 }),
      pointerType: 'touch'
    }
    await act(async () => div.props.onPointerDown(touch))
    expect(mounted.container.setPointerCapture).toHaveBeenCalledWith(1)
    await act(async () => engine.destroy())
    expect(ref.getEngine()).toBeNull()
    expect(ref.getViewport()).toBeNull()
    expect(mounted.container.releasePointerCapture).toHaveBeenCalledOnce()
    expect(mounted.container.removeEventListener).toHaveBeenCalledWith(
      'wheel',
      expect.any(Function)
    )
    await act(async () => div.props.onPointerMove(touch))
    const replacement = mockRenderer<TestNodeData>()
    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph: { nodes: [{ id: 'b', data: { label: 'Beta' } }] },
          rendererFactory: () => replacement,
          onError
        })
      )
    })
    expect(ref.getEngine()).not.toBe(engine)
    expect(
      ref
        .getEngine()
        ?.snapshot()
        .nodes.map(({ id }) => id)
    ).toEqual(['b'])
    await act(async () => rejectLayout(new Error('Late layout failure')))
    expect(onError).not.toHaveBeenCalled()
    expect(onLongPress).not.toHaveBeenCalled()
    await act(async () => mounted.root.unmount())
    expect(mounted.renderer.destroy).toHaveBeenCalledOnce()
    expect(replacement.destroy).toHaveBeenCalledOnce()
    expect(mounted.container.releasePointerCapture).toHaveBeenCalledOnce()
  })

  it('does not start an automatic layout after onReady destroys its engine', async () => {
    const onError = vi.fn()
    const run = vi.fn(() => ({ positions: new Map(), bounds: null }))
    const layout = { name: 'layout-after-ready', run }
    const mounted = await mountGraph({
      graphUpdatePolicy: 'preserve',
      layout,
      onReady: (value) => {
        value.getEngine()!.destroy()
      },
      onError
    })
    expect(mounted.ready().getEngine()).toBeNull()
    expect(run).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
    await act(async () => mounted.root.unmount())
  })

  it('reloads graph data when the graph prop changes', async () => {
    const mounted = await mountGraph()

    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph: {
            nodes: [{ id: 'next', data: { label: 'Next' } }]
          },
          rendererFactory: mounted.rendererFactory
        })
      )
    })

    expect(mounted.ready().getEngine()?.snapshot().nodes).toMatchObject([
      { id: 'next' }
    ])
  })

  it.each(['edge', 'node'])(
    'publishes explicit edge identity while a %s gesture is active in preserve mode',
    async (target) => {
      const graph = {
        nodes: [
          { id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } },
          { id: 'b', data: { label: 'Beta' }, position: { x: 40, y: 20 } }
        ],
        edges: [{ source: 'a', target: 'b' }]
      }
      const onEdgeClick = vi.fn()
      const onNodeDragEnd = vi.fn()
      const props = {
        graphUpdatePolicy: 'preserve' as const,
        onEdgeClick,
        onNodeDragEnd
      }
      const mounted = await mountGraph({ ...props, graph })
      const engine = mounted.ready().getEngine()!
      engine.render()
      const edge = vi.mocked(mounted.renderer.render).mock.lastCall![0].edges[0]
      const explicit = snapshotToRawGraph(engine.snapshot())
      const point = { x: 0, y: 0 }
      const moved = { x: 40, y: 20 }
      const div = mounted.root.root.findByType('div')
      vi.mocked(mounted.renderer.pick).mockReturnValue(
        target === 'node'
          ? nodePick(point)
          : {
              type: 'edge',
              edgeId: edge.id,
              edge,
              screenPoint: point,
              worldPoint: point,
              distance: 0
            }
      )

      await act(async () => {
        div.props.onPointerDown(pointerEvent(mounted.container, point))
        if (target === 'node')
          div.props.onPointerMove(pointerEvent(mounted.container, moved))
      })
      await act(async () => {
        mounted.root.update(
          React.createElement(Graph<TestNodeData>, {
            ...props,
            graph: explicit,
            rendererFactory: mounted.rendererFactory
          })
        )
      })
      await act(async () => {
        div.props.onPointerUp(
          pointerEvent(mounted.container, target === 'node' ? moved : point)
        )
      })

      expect(engine.snapshot().edges[0]).toMatchObject({
        id: edge.id,
        generatedId: false
      })
      expect(onEdgeClick).not.toHaveBeenCalled()
      expect(onNodeDragEnd).toHaveBeenCalledTimes(target === 'node' ? 1 : 0)
      await act(async () => mounted.root.unmount())
    }
  )

  it('arranges the first data in preserve mode, then keeps those positions', async () => {
    const run = vi.fn<GraphLayout<TestNodeData>['run']>(({ nodes }) => ({
      bounds: null,
      positions: nodes.map(({ id, key }, index) => ({
        id,
        key,
        position: { x: index * 100, y: 0 }
      }))
    }))
    for (const layout of [undefined, { name: 'spy', run }]) {
      const props = (ids: readonly string[]) => ({
        graph: { nodes: ids.map((id) => ({ id })) },
        graphUpdatePolicy: 'preserve' as const,
        layout
      })
      const mounted = await mountGraph(props([]))
      const positions = () =>
        mounted
          .ready()
          .getEngine()!
          .snapshot()
          .nodes.map(({ position }) => position)
      const update = (ids: readonly string[]) =>
        act(async () => {
          mounted.root.update(
            React.createElement(Graph<TestNodeData>, {
              rendererFactory: mounted.rendererFactory,
              ...props(ids)
            })
          )
        })
      run.mockClear()
      await update(['a', 'b', 'c'])
      await vi.waitFor(() => expect(positions()).not.toContain(null))
      const first = positions()
      if (layout) {
        expect(run).toHaveBeenCalledTimes(1)
        expect(first[2]).toEqual({ x: 200, y: 0 })
      }
      await update(['a', 'b', 'c', 'd'])
      expect(positions().slice(0, 3)).toEqual(first)
      expect(positions()[3]).not.toBeNull()
      if (layout) expect(run).toHaveBeenCalledTimes(1)
      await act(async () => mounted.root.unmount())
    }
  })

  it('leaves room beside nodes that were measured in the page', async () => {
    const nodes = ['a', 'b', 'c'].map((id, i) => ({
      id,
      position: { x: i * 260, y: 0 }
    }))
    const props = { graphUpdatePolicy: 'preserve' as const }
    const mounted = await mountGraph({ graph: { nodes }, ...props })
    const engine = mounted.ready().getEngine()!
    engine.updateNodeMeasurements(
      nodes.map(({ id }) => ({ id, width: 200, height: 90 }))
    )
    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          rendererFactory: mounted.rendererFactory,
          graph: {
            nodes: [...nodes, { id: 'd' }],
            edges: [{ source: 'b', target: 'd' }]
          },
          ...props
        })
      )
    })
    const { x, y } = engine.store.getNode('d')!.position!
    expect(Math.abs(x - 260) >= 200 || Math.abs(y) >= 90).toBe(true)
    await act(async () => mounted.root.unmount())
  })

  it('preserves dragged positions, hidden nodes, and viewport across graph updates', async () => {
    const graph = {
      nodes: [
        { id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } },
        { id: 'b', data: { label: 'Beta' }, position: { x: 40, y: 20 } }
      ],
      edges: [{ source: 'a', target: 'b' }]
    }
    const mounted = await mountGraph({
      graph,
      graphUpdatePolicy: 'preserve',
      defaultViewport: {}
    })
    const api = mounted.ready()

    vi.mocked(mounted.renderer.pick).mockReturnValue(nodePick({ x: 0, y: 0 }))
    await act(async () => {
      const div = mounted.root.root.findByType('div')
      div.props.onPointerDown(pointerEvent(mounted.container, { x: 0, y: 0 }))
      div.props.onPointerMove(pointerEvent(mounted.container, { x: 75, y: 90 }))
      div.props.onPointerUp(pointerEvent(mounted.container, { x: 75, y: 90 }))
    })
    api.setViewport({ center: { x: 125, y: -40 }, zoom: 1.75 })

    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph: { nodes: [{ id: 'a', data: { label: 'Alpha' } }] },
          graphUpdatePolicy: 'preserve',
          rendererFactory: mounted.rendererFactory
        })
      )
    })
    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph: {
            nodes: [
              { id: 'a', data: { label: 'Alpha' } },
              { id: 'b', data: { label: 'Beta' } }
            ],
            edges: [{ source: 'a', target: 'b' }]
          },
          graphUpdatePolicy: 'preserve',
          rendererFactory: mounted.rendererFactory
        })
      )
    })

    expect(api.getEngine()!.snapshot().nodes).toMatchObject([
      { id: 'a', position: { x: 75, y: 90 } },
      { id: 'b', position: { x: 40, y: 20 } }
    ])
    expect(api.getViewport()).toMatchObject({
      center: { x: 125, y: -40 },
      zoom: 1.75
    })
  })

  it.each(['equivalent', 'unrelated', 'changed', 'removed'] as const)(
    'preserves input capture or cancels a drag on a %s update',
    async (change) => {
      const graph = {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 200, y: 0 } }
        ]
      }
      const onNodeDragLifecycle = vi.fn(),
        onNodeDragEnd = vi.fn()
      const props = {
        graph,
        graphUpdatePolicy: 'preserve' as const,
        defaultViewport: {},
        onNodeDragLifecycle,
        onNodeDragEnd
      }
      const mounted = await mountGraph(props)
      const engine = mounted.ready().getEngine()!
      const div = mounted.root.root.findByType('div')
      const event = (x: number) => pointerEvent(mounted.container, { x, y: 0 })
      vi.mocked(mounted.renderer.pick).mockImplementation(nodePick)
      await act(async () => {
        div.props.onPointerDown(event(0))
        div.props.onPointerMove(event(20))
      })
      const version = engine.snapshot().version
      const nodes =
        change === 'removed'
          ? [graph.nodes[1]]
          : graph.nodes.map((node) => ({
              ...node,
              ...(change === 'changed' && node.id === 'a'
                ? { position: { x: 80, y: 0 } }
                : {}),
              ...(change === 'unrelated' && node.id === 'b'
                ? { label: 'Updated' }
                : {})
            }))
      await act(async () => {
        mounted.root.update(
          React.createElement(Graph<TestNodeData>, {
            ...props,
            graph: { nodes },
            rendererFactory: mounted.rendererFactory
          })
        )
      })
      if (change === 'equivalent')
        expect(engine.snapshot().version).toBe(version)
      if (change === 'unrelated')
        expect(engine.store.getNode('b')?.label).toBe('Updated')
      await act(async () => {
        div.props.onPointerMove(event(50))
        div.props.onPointerUp(event(50))
      })
      expect(mounted.container.releasePointerCapture).toHaveBeenCalledOnce()
      const cancelled = change === 'changed' || change === 'removed'
      expect(
        onNodeDragLifecycle.mock.calls.map(([event]) => [
          event.phase,
          event.reason
        ])
      ).toEqual([
        ['started', undefined],
        cancelled ? ['cancelled', 'graph-updated'] : ['completed', undefined]
      ])
      expect(onNodeDragEnd).toHaveBeenCalledTimes(cancelled ? 0 : 1)
      expect(engine.store.getNode('a')?.position?.x).toBe(
        change === 'removed' ? undefined : change === 'changed' ? 80 : 50
      )
      await act(async () => mounted.root.unmount())
    }
  )

  it('rebases preserve comparisons and drops a queued group refresh on a direct source load', async () => {
    const graph = {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } },
        { id: 'c', position: { x: 0, y: 100 } }
      ]
    }
    const onNodeDragLifecycle = vi.fn()
    const onGraphEvent = vi.fn()
    const props = {
      graph,
      graphUpdatePolicy: 'preserve' as const,
      defaultViewport: {},
      interactive: { dragSelectedNodes: true },
      defaultSelection: { selectedNodeIds: ['a', 'b'] },
      onGraphEvent,
      onNodeDragLifecycle
    }
    const mounted = await mountGraph(props)
    const engine = mounted.ready().getEngine()!
    const update = async (next: typeof graph) => {
      await act(async () =>
        mounted.root.update(
          React.createElement(Graph<TestNodeData>, {
            ...props,
            graph: next,
            rendererFactory: mounted.rendererFactory
          })
        )
      )
    }
    const withLabel = (label: string) => ({
      nodes: [graph.nodes[0], { ...graph.nodes[1], label }, graph.nodes[2]]
    })
    await act(async () => {
      engine.loadGraph(withLabel('Direct B'))
    })
    await update({ ...graph })
    expect(engine.store.getNode('b')?.label).toBeUndefined()
    const div = mounted.root.root.findByType('div')
    const event = (x: number) => pointerEvent(mounted.container, { x, y: 0 })
    vi.mocked(mounted.renderer.pick).mockImplementation(nodePick)
    await act(async () => {
      div.props.onPointerDown(event(0))
      div.props.onPointerMove(event(20))
    })
    expect(engine.store.getNode('a')?.position?.x).toBe(20)
    expect(engine.store.getNode('b')?.position?.x).toBe(220)
    await update({
      nodes: [
        graph.nodes[0],
        graph.nodes[1],
        { ...graph.nodes[2], label: 'Queued' }
      ]
    })
    expect(engine.store.getNode('c')?.label).toBeUndefined()
    await act(async () => {
      engine.loadGraph(withLabel('New source owner'))
    })
    await act(async () => div.props.onPointerUp(event(20)))
    expect(engine.store.getNode('b')?.label).toBe('New source owner')
    expect(engine.store.getNode('c')?.label).toBeUndefined()
    expect(
      onGraphEvent.mock.calls.filter(([event]) => event.type === 'graph:loaded')
    ).toHaveLength(3)
    expect(
      onNodeDragLifecycle.mock.calls.map(([event]) => event.phase)
    ).toEqual(['started', 'cancelled'])
    await act(async () => mounted.root.unmount())
  })

  it('retains camera and selection on parent rerender and preserve-mode theme change', async () => {
    const graph = {
      nodes: [{ id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } }]
    }
    const theme = { backgroundColor: '#f8fafc' }
    const mounted = await mountGraph({
      graph,
      graphUpdatePolicy: 'preserve',
      theme
    })
    const api = mounted.ready()
    const engine = api.getEngine()
    const camera = { center: { x: 30, y: 40 }, zoom: 1.75 }
    const selection = { selectedNodeIds: ['a'], selectedEdgeIds: [] }
    api.setViewport(camera)
    api.setSelection(selection)
    const update = async (background: typeof theme) => {
      await act(async () => {
        mounted.root.update(
          React.createElement(Graph<TestNodeData>, {
            graph,
            theme: background,
            graphUpdatePolicy: 'preserve',
            rendererFactory: mounted.rendererFactory,
            onNodeClick: () => {}
          })
        )
      })
      expect(api.getViewport()).toMatchObject(camera)
      expect(api.getSelection()).toEqual(selection)
    }
    await update(theme)
    expect(api.getEngine()).toBe(engine)
    await update({ backgroundColor: '#0f172a' })
    expect(api.getEngine()).toBe(engine)
    await act(async () => mounted.root.unmount())
  })

  it('keeps a controlled viewport authoritative during runtime recreation', async () => {
    const viewport = { center: { x: 20, y: 30 }, zoom: 1.4 }
    const graph = {
      nodes: [{ id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } }]
    }
    const mounted = await mountGraph({
      graph,
      graphUpdatePolicy: 'preserve',
      viewport
    })
    mounted.ready().setViewport({ center: { x: 900, y: 800 }, zoom: 3 })

    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph,
          graphUpdatePolicy: 'preserve',
          viewport,
          rendererFactory: () => mockRenderer<TestNodeData>()
        })
      )
    })

    expect(mounted.ready().getViewport()).toMatchObject(viewport)
  })

  it('keeps controlled positions authoritative and explicit relayout available', async () => {
    const layout: GraphLayout<TestNodeData> = {
      run: vi.fn(async (input) => ({
        positions: input.nodes.map((node) => ({
          id: node.id,
          key: node.key,
          position: { x: 200 + node.index, y: 300 }
        })),
        bounds: {
          minX: 200,
          minY: 300,
          maxX: 200,
          maxY: 300,
          width: 0,
          height: 0
        }
      }))
    }
    const mounted = await mountGraph({
      graphUpdatePolicy: 'preserve',
      layout
    })
    expect(layout.run).toHaveBeenCalledTimes(1)

    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph: {
            nodes: [
              {
                id: 'a',
                data: { label: 'Alpha' },
                position: { x: 9, y: 8 }
              }
            ]
          },
          graphUpdatePolicy: 'preserve',
          layout,
          rendererFactory: mounted.rendererFactory
        })
      )
    })

    expect(layout.run).toHaveBeenCalledTimes(1)
    expect(mounted.ready().getEngine()!.snapshot().nodes[0].position).toEqual({
      x: 9,
      y: 8
    })
    await act(async () => {
      await mounted.ready().runLayout()
    })
    expect(layout.run).toHaveBeenCalledTimes(2)
    expect(mounted.ready().getEngine()!.snapshot().nodes[0].position).toEqual({
      x: 200,
      y: 300
    })
  })

  it('dispatches legacy React drag callbacks only after crossing the threshold', async () => {
    const onNodeDragStart = vi.fn(),
      onNodeDragEnd = vi.fn()
    const onNodeDragLifecycle = vi.fn(),
      onNodeClick = vi.fn()
    const mounted = await mountGraph({
      onNodeDragStart,
      onNodeDragEnd,
      onNodeDragLifecycle,
      onNodeClick
    })
    const graph = mounted.root.root.findByType('div')
    vi.mocked(mounted.renderer.pick).mockImplementation(nodePick)
    const event = (x: number) => pointerEvent(mounted.container, { x, y: 10 })
    await act(async () => {
      graph.props.onPointerDown(event(10))
      graph.props.onPointerMove(event(14))
      graph.props.onPointerUp(event(14))
    })
    expect(onNodeClick).toHaveBeenCalledOnce()
    expect(onNodeDragStart).not.toHaveBeenCalled()
    expect(onNodeDragEnd).not.toHaveBeenCalled()
    expect(onNodeDragLifecycle).not.toHaveBeenCalled()
    await act(async () => {
      graph.props.onPointerDown(event(10))
      graph.props.onPointerMove(event(20))
      graph.props.onPointerUp(event(20))
    })
    expect(onNodeDragStart).toHaveBeenCalledOnce()
    expect(onNodeDragEnd).toHaveBeenCalledOnce()
    expect(
      onNodeDragLifecycle.mock.calls.map(([event]) => event.phase)
    ).toEqual(['started', 'completed'])
    await act(async () => mounted.root.unmount())
  })

  it('maps pointer clicks to node callbacks and uncontrolled selection', async () => {
    const onNodeClick = vi.fn<void, [GraphNodeClickEvent<TestNodeData>]>()
    const onSelectionChange = vi.fn()
    const mounted = await mountGraph({ onNodeClick, onSelectionChange })
    const point = { x: 24, y: 32 }

    vi.mocked(mounted.renderer.pick).mockReturnValue(nodePick(point))

    await act(async () => {
      const div = mounted.root.root.findByType('div')

      div.props.onPointerDown(pointerEvent(mounted.container, point))
      div.props.onPointerUp(pointerEvent(mounted.container, point))
    })

    expect(onNodeClick).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: 'a',
        data: { label: 'Alpha' },
        screenPoint: point
      })
    )
    expect(onSelectionChange).toHaveBeenCalledWith({
      selectedNodeIds: ['a'],
      selectedEdgeIds: []
    })
    expect(mounted.ready().getSelection()).toEqual({
      selectedNodeIds: ['a'],
      selectedEdgeIds: []
    })
  })

  it('updates highlights without remounting or replacing pointer state', async () => {
    const mounted = await mountGraph()
    const point = { x: 24, y: 32 }
    const engine = mounted.ready().getEngine()
    vi.mocked(mounted.renderer.pick).mockReturnValue(nodePick(point))

    await act(async () => {
      const div = mounted.root.root.findByType('div')
      div.props.onPointerMove(pointerEvent(mounted.container, point))
      div.props.onPointerDown(pointerEvent(mounted.container, point))
      div.props.onPointerUp(pointerEvent(mounted.container, point))
    })

    await act(async () => {
      mounted.root.update(
        React.createElement(Graph<TestNodeData>, {
          graph: {
            nodes: [
              { id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } }
            ]
          },
          rendererFactory: mounted.rendererFactory,
          highlight: {
            highlightedNodeIds: ['a'],
            source: 'programmatic'
          }
        })
      )
    })

    expect(mounted.ready().getEngine()).toBe(engine)
    expect(engine?.getInteractionState()).toMatchObject({
      hoveredNodeId: 'a',
      selectedNodeIds: ['a'],
      highlightedNodeIds: ['a']
    })
    expect(mounted.renderer.mount).toHaveBeenCalledTimes(1)
  })
})

async function mountGraph(
  props: Partial<GraphProps<TestNodeData>> = {}
): Promise<MountedGraph> {
  const renderer = mockRenderer<TestNodeData>()
  const rendererFactory = () => renderer
  const container = testContainer()
  let graphRef: GraphRef<TestNodeData> | null = null
  let root: ReactTestRenderer | null = null

  await act(async () => {
    root = create(
      React.createElement(Graph<TestNodeData>, {
        graph: {
          nodes: [
            { id: 'a', data: { label: 'Alpha' }, position: { x: 0, y: 0 } }
          ]
        },
        rendererFactory,
        ...props,
        onReady: (api) => {
          graphRef = api
          props.onReady?.(api)
        }
      }),
      {
        createNodeMock: () => container
      }
    )
  })

  if (root === null || graphRef === null) {
    throw new Error('Graph wrapper did not mount.')
  }

  return {
    renderer,
    rendererFactory,
    container,
    ready: () => graphRef as GraphRef<TestNodeData>,
    root
  }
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

function testContainer(): HTMLDivElement {
  return {
    clientWidth: 640,
    clientHeight: 480,
    style: {
      getPropertyValue: () => '',
      getPropertyPriority: () => '',
      setProperty: vi.fn()
    },
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 640,
      height: 480
    }),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    focus: vi.fn(),
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn()
  } as unknown as HTMLDivElement
}

function pointerEvent(
  currentTarget: HTMLDivElement,
  point: { readonly x: number; readonly y: number }
): React.PointerEvent<HTMLDivElement> {
  return {
    clientX: point.x,
    clientY: point.y,
    pointerId: 1,
    button: 0,
    isPrimary: true,
    currentTarget,
    nativeEvent: {} as PointerEvent,
    preventDefault: vi.fn()
  } as unknown as React.PointerEvent<HTMLDivElement>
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
  }
}
