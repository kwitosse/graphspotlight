// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphDescription,
  createGraphEngine,
  type GraphDescriptionHandle,
  type GraphDescriptionOptions,
  type GraphEngine,
  type GraphSummary
} from '@graphspotlight/engine'
import { Graph, GraphDescription } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const line = (
  ids: readonly string[],
  edges: readonly (readonly [string, string])[]
): RawGraph => ({
  nodes: ids.map((id, index) => ({
    id,
    label: id,
    position: { x: index * 300, y: (index % 2) * 40 }
  })),
  edges: edges.map(([source, target]) => ({
    id: `${source}-${target}`,
    source,
    target,
    directed: true
  }))
})
/** a hub with three targets, one of them leads on, and one node on its own. */
const services = line(
  ['web', 'api', 'orders', 'stock', 'mail', 'lonely'],
  [
    ['web', 'api'],
    ['api', 'orders'],
    ['api', 'stock'],
    ['orders', 'mail']
  ]
)
const settle = (milliseconds = 60) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
/** What a screen reader reads after the name of the graph. */
const described = () => {
  const surface = document.querySelector('[aria-describedby]')
  return (surface?.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
}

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

describe('attachGraphDescription', () => {
  let engine: GraphEngine
  const start = async (
    graph: RawGraph,
    options: GraphDescriptionOptions = {},
    element: HTMLElement | null = null
  ): Promise<GraphDescriptionHandle> => {
    engine = createGraphEngine({ graph, renderer: new CanvasGraphRenderer() })
    engine.mount(host)
    engine.render()
    const handle = attachGraphDescription(element, engine, options)
    await settle(350)
    return handle
  }
  afterEach(() => engine.destroy())

  it('does not start when the graph goes away before', async () => {
    engine = createGraphEngine({
      graph: services,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
    attachGraphDescription(null, engine)
    engine.destroy()
    // It throws now, and nobody could catch that.
    const listen = vi.spyOn(engine, 'onAnyLifecycle')
    await settle(350)
    expect(listen).not.toHaveBeenCalled()
  })

  it('describes the graph and follows it', async () => {
    const remove = await start(services)
    expect(described()).toBe(
      '6 nodes and 4 edges. 1 node has no edges. Most connected: api (3 edges). ' +
        'Most arrows point right. The longest chain has 3 steps, from web to mail.'
    )
    engine.setHiddenItems({ nodeIds: ['mail', 'lonely'], edgeIds: [] })
    engine.render()
    await settle(500)
    expect(described()).toContain('4 nodes and 3 edges.')
    expect(described()).toContain('2 nodes are hidden.')
    remove()
    expect(host.hasAttribute('aria-describedby')).toBe(false)
  })

  it('waits until a graph in motion rests', async () => {
    const text = vi.fn(() => 'text')
    await start(services, { text })
    expect(text).toHaveBeenCalledTimes(1)
    for (const ids of [['mail'], ['api'], ['web'], ['lonely']]) {
      engine.setHiddenItems({ nodeIds: ids, edgeIds: [] })
      engine.render()
      await settle(150)
    }
    expect(text).toHaveBeenCalledTimes(1)
    await settle(500)
    expect(text).toHaveBeenCalledTimes(2)
  })

  it.each<[string, RawGraph, Partial<GraphSummary>]>([
    [
      'loops',
      line(
        ['a', 'b', 'c', 'd'],
        [
          ['a', 'b'],
          ['b', 'a'],
          ['c', 'd']
        ]
      ),
      { hasLoops: true, longestChain: null, partCount: 2, mostConnected: [] }
    ],
    [
      'no nodes',
      { nodes: [], edges: [] },
      { nodeCount: 0, longestChain: null, direction: null }
    ]
  ])('knows %s', async (_, graph, expected) => {
    let summary: GraphSummary | undefined
    await start(graph, {
      text: (given) => {
        summary = given
        return `${given.nodeCount} Knoten`
      }
    })
    expect(summary).toMatchObject(expected)
    expect(described()).toBe(`${graph.nodes.length} Knoten`)
  })

  it('keeps other descriptions of the app and shows itself', async () => {
    const own = document.createElement('p')
    own.id = 'own'
    own.textContent = 'Our services.'
    const shown = document.createElement('p')
    document.body.append(own, shown)
    host.setAttribute('aria-describedby', 'own')
    const hidden = await start(services, { text: () => 'hidden' })
    expect(described()).toBe('Our services. hidden')
    const remove = attachGraphDescription(shown, engine, {
      text: () => 'shown'
    })
    await settle(350)
    // Nobody hears it twice.
    expect(described()).toBe('Our services. shown')
    remove.update({ text: () => 'gezeigt' })
    expect(shown.textContent).toBe('gezeigt')
    remove()
    expect(shown.textContent).toBe('')
    expect(described()).toBe('Our services. hidden')
    hidden()
    expect(described()).toBe('Our services.')
  })

  it('catches up in the hidden text once nobody shows one', async () => {
    await start(services)
    const shown = host.appendChild(document.createElement('p'))
    const remove = attachGraphDescription(shown, engine)
    await settle(350)
    engine.setHiddenItems({ nodeIds: ['mail'], edgeIds: [] })
    engine.render()
    await settle(500)
    expect(shown.textContent).toContain('5 nodes and 3 edges.')
    remove()
    engine.render()
    await settle(500)
    expect(described()).toContain('5 nodes and 3 edges.')
  })

  it('reports an error of the app', async () => {
    const onError = vi.fn<(error: unknown) => void>()
    await start(services, {
      text: () => {
        throw new Error('no text')
      },
      onError
    })
    expect(onError).toHaveBeenCalledWith(new Error('no text'))
  })
})

describe('Graph', () => {
  it('describes itself, and GraphDescription shows the text', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const root = createRoot(host)
    const render = async (
      props: Record<string, unknown>,
      ...children: React.ReactNode[]
    ) => {
      await act(async () => {
        root.render(
          React.createElement(
            Graph,
            { graph: services, ...props } as never,
            ...children
          )
        )
      })
      await act(() => settle(900))
    }
    const groups = [{ id: 'shop', label: 'Shop', nodeIds: ['orders', 'stock'] }]
    await render({ groups, collapsedGroupIds: ['shop'] })
    expect(described()).toContain('5 nodes and')
    expect(described()).toContain('1 group: Shop (closed, 2 nodes).')
    await render({ groups, collapsedGroupIds: [] })
    expect(described()).toContain('1 group: Shop (2 nodes).')
    await render(
      { description: { text: () => 'hidden' } },
      React.createElement(GraphDescription, {
        key: 'shown',
        text: ({ nodeCount }: GraphSummary) => `${nodeCount} Dienste`
      })
    )
    expect(described()).toBe('6 Dienste')
    await render({ description: { text: () => 'Dienste' } })
    expect(described()).toBe('Dienste')
    await render({ description: false })
    expect(described()).not.toContain('Dienste')
    await act(async () => root.unmount())
  })
})
