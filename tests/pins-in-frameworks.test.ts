// @vitest-environment happy-dom
import '@angular/compiler'
import { createComponent, provideZonelessChangeDetection } from '@angular/core'
import { createApplication } from '@angular/platform-browser'
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, shallowRef } from 'vue'
import { GraphComponent } from '@graphspotlight/angular'
import type { GraphEngine } from '@graphspotlight/engine'
import { createGridLayout, createObstacleRouter } from '@graphspotlight/layouts'
import { Graph as ReactGraph } from '@graphspotlight/react'
import type { GraphProps } from '@graphspotlight/svelte'
import { Graph as VueGraph } from '@graphspotlight/vue'

import SvelteHost from './fixtures/SvelteGraphHost.svelte'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)

type Inputs = Partial<
  Pick<
    GraphProps,
    | 'graph'
    | 'graphUpdatePolicy'
    | 'groups'
    | 'layout'
    | 'layoutOptions'
    | 'makeRoom'
    | 'pinnedNodeIds'
    | 'pinOnDrag'
    | 'rerouteOnDrag'
  >
>
interface Mounted {
  readonly engine: () => GraphEngine
  update(inputs: Inputs): Promise<void>
}
type Mount = (
  inputs: Inputs,
  onPins: (ids: readonly unknown[]) => void
) => Promise<Mounted>

let container: HTMLElement
let cleanups: (() => void)[]
const settle = () => new Promise((resolve) => setTimeout(resolve, 60))

const mountReact: Mount = async (initial, onPinnedNodesChange) => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
  const root = createRoot(container)
  let engine: GraphEngine | undefined
  let props = initial
  const update = async (inputs: Inputs) => {
    props = { ...props, ...inputs }
    await React.act(async () => {
      root.render(
        React.createElement(ReactGraph, {
          graph: { nodes: [] },
          ...props,
          onPinnedNodesChange,
          onReady: (api) => (engine = api.getEngine()!)
        })
      )
      await settle()
    })
  }
  cleanups.push(() => React.act(() => root.unmount()))
  await update({})
  return { engine: () => engine!, update }
}

const mountVue: Mount = async (initial, onPins) => {
  const props = shallowRef(initial)
  let engine: GraphEngine | undefined
  const app = createApp(() =>
    h(VueGraph, {
      graph: { nodes: [] },
      ...props.value,
      'onUpdate:pinnedNodeIds': onPins,
      onReady: (api: { getEngine(): GraphEngine | null }) =>
        (engine = api.getEngine()!)
    })
  )
  app.mount(container)
  cleanups.push(() => app.unmount())
  await settle()
  return {
    engine: () => engine!,
    async update(inputs) {
      props.value = { ...props.value, ...inputs }
      await settle()
    }
  }
}

const mountSvelte: Mount = async (initial, onpinnedNodesChange) => {
  let engine: GraphEngine | undefined
  const host = mount(SvelteHost, {
    target: container,
    props: {
      initial: {
        ...initial,
        onpinnedNodesChange,
        onready: (ready: GraphEngine) => (engine = ready)
      }
    }
  }) as { update(inputs: Inputs): void }
  cleanups.push(() => void unmount(host))
  await settle()
  return {
    engine: () => engine!,
    async update(inputs) {
      host.update(inputs)
      await settle()
    }
  }
}

const mountAngular: Mount = async (initial, onPins) => {
  const app = await createApplication({
    providers: [provideZonelessChangeDetection()]
  })
  const view = createComponent(GraphComponent, {
    environmentInjector: app.injector,
    hostElement: container.appendChild(document.createElement('div'))
  })
  let engine: GraphEngine | undefined
  view.instance.ready.subscribe((ready) => (engine = ready))
  view.instance.pinnedNodeIdsChange.subscribe(onPins)
  const set = (inputs: Inputs) => {
    for (const [name, value] of Object.entries(inputs))
      view.setInput(name, value)
  }
  set(initial)
  app.attachView(view.hostView)
  cleanups.push(() => app.destroy())
  await settle()
  return {
    engine: () => engine!,
    async update(inputs) {
      set(inputs)
      await settle()
    }
  }
}

beforeEach(() => {
  cleanups = []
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
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 600, 400)
  )
  container = document.body.appendChild(document.createElement('div'))
})
afterEach(() => {
  for (const cleanup of cleanups) cleanup()
  container.remove()
  vi.restoreAllMocks()
})

const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }))
const edges = [
  { id: 'ab', source: 'a', target: 'b' },
  { id: 'cd', source: 'c', target: 'd' }
]
const placeOf = (graph: Mounted, id: string) =>
  graph.engine().store.getNode(id)!.position!

describe.each<[string, Mount]>([
  ['React', mountReact],
  ['Vue', mountVue],
  ['Svelte', mountSvelte],
  ['Angular', mountAngular]
])('pins in %s', (_name, mountGraph) => {
  it('follows the prop and reports what people pin', async () => {
    const onPins = vi.fn()
    const graph = await mountGraph(
      {
        graph: { nodes, edges },
        layout: createGridLayout(),
        pinnedNodeIds: ['a']
      },
      onPins
    )
    expect(graph.engine().getPinnedNodeIds()).toEqual(['a'])
    expect(onPins).not.toHaveBeenCalled()
    graph.engine().pinNodes(['b'])
    expect(onPins).toHaveBeenLastCalledWith(['a', 'b'])
    // The same ids in a new array say nothing new.
    await graph.update({ pinnedNodeIds: ['a'] })
    expect(graph.engine().getPinnedNodeIds()).toEqual(['a', 'b'])
    await graph.update({ pinnedNodeIds: ['c'] })
    expect(graph.engine().getPinnedNodeIds()).toEqual(['c'])
    expect(onPins).toHaveBeenCalledOnce()
  })

  it('keeps a pinned node in place through new data and layouts', async () => {
    const graph = await mountGraph(
      { graph: { nodes, edges }, layout: createGridLayout(), pinOnDrag: true },
      () => {}
    )
    graph.engine().updateNodePosition('c', { x: -400, y: 90 })
    graph.engine().nodesMoved(['c'])
    await graph.update({ graph: { nodes: [...nodes, { id: 'g' }], edges } })
    expect(placeOf(graph, 'c')).toEqual({ x: -400, y: 90 })
    await graph.update({ layout: createGridLayout({ columns: 2 }) })
    expect(placeOf(graph, 'c')).toEqual({ x: -400, y: 90 })
    await graph.update({ pinOnDrag: false })
    graph.engine().nodesMoved(['a'])
    expect(graph.engine().getPinnedNodeIds()).toEqual(['c'])
  })

  it('routes edges again after a drag when asked to', async () => {
    const chain = ['a', 'b', 'c', 'd'].map((id, index) => ({
      id,
      position: { x: index * 150, y: 0 }
    }))
    const graph = await mountGraph(
      {
        graph: {
          nodes: chain,
          edges: [{ id: 'ac', source: 'a', target: 'c' }]
        },
        layout: createObstacleRouter(),
        rerouteOnDrag: true
      },
      () => {}
    )
    const start = () =>
      graph.engine().getLayoutArtifacts().edgeRoutes?.[0]?.points[0]
    const drag = async (y: number) => {
      graph.engine().updateNodePosition('a', { x: 0, y })
      graph.engine().nodesMoved(['a'])
      await settle()
    }
    await vi.waitFor(() => expect(start()).toEqual({ x: 0, y: 0 }))
    await drag(80)
    await vi.waitFor(() => expect(start()).toEqual({ x: 0, y: 80 }))
    await graph.update({ rerouteOnDrag: false })
    await drag(160)
    expect(start()).toBeUndefined()
  })

  it('makes room for a new node, but not with pinned nodes', async () => {
    const block = Array.from({ length: 81 }, (_, index) => ({
      id: `g${index}`
    }))
    const graph = await mountGraph(
      {
        graph: { nodes: block },
        graphUpdatePolicy: 'preserve',
        layout: createGridLayout({ columns: 9, cellWidth: 70, cellHeight: 70 }),
        pinnedNodeIds: ['g0'],
        makeRoom: true
      },
      () => {}
    )
    const before = block.map(({ id }) => placeOf(graph, id))
    await graph.update({
      graph: {
        nodes: [...block, { id: 'new' }],
        edges: [{ id: 'e', source: 'g40', target: 'new' }]
      }
    })
    const moved = block.filter(({ id }, index) => {
      const now = placeOf(graph, id)
      return now.x !== before[index]!.x || now.y !== before[index]!.y
    })
    expect(moved.length).toBeGreaterThan(0)
    const own = placeOf(graph, 'new')
    const hub = placeOf(graph, 'g40')
    expect(Math.hypot(own.x - hub.x, own.y - hub.y)).toBeLessThan(120)
  })

  it.each([
    ['preserved data', { graphUpdatePolicy: 'preserve' }],
    ['an animated layout', { layoutOptions: { animate: true } }],
    ['new positions', {}]
  ] as const)(
    'arranges the graph again without a layout, with %s',
    async (_case, inputs) => {
      const graph = await mountGraph(
        {
          graph: { nodes, edges },
          groups: [
            { id: 'one', nodeIds: ['a', 'c', 'e'] },
            { id: 'two', nodeIds: ['b', 'd', 'f'] }
          ],
          layout: createGridLayout({ columns: 2 }),
          ...inputs
        },
        () => {}
      )
      await graph.update({ layout: undefined })
      await settle()
      const reach = (ids: readonly string[], axis: 'x' | 'y') => {
        const values = ids.map((id) => placeOf(graph, id)[axis])
        return [Math.min(...values), Math.max(...values)] as const
      }
      const apart = (['x', 'y'] as const).some((axis) => {
        const one = reach(['a', 'c', 'e'], axis)
        const two = reach(['b', 'd', 'f'], axis)
        return one[1] + 60 < two[0] || two[1] + 60 < one[0]
      })
      expect(apart).toBe(true)
    }
  )
})
