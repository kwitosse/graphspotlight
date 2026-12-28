// @vitest-environment happy-dom
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, shallowRef } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createGraphStore } from '@graphspotlight/core'
import { createForceLayout } from '@graphspotlight/layouts'
import { Graph as ReactGraph } from '@graphspotlight/react'
import { Graph as VueGraph } from '@graphspotlight/vue'

import '../docs/recipes/fake-canvas'

const nodes = [{ id: 'a' }, { id: 'b' }]
const edges = [{ source: 'a', target: 'b' }]
const services = { nodes, edges }

let warn: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())
const warnings = () => warn.mock.calls.map(([message]) => String(message))

describe('data that people bring from other places', () => {
  it.each<[string, unknown, RegExp]>([
    ['no data', null, /object with nodes and edges, not null.*nodes: \[\]/],
    ['a list', nodes, /object with nodes and edges, not a list/],
    [
      'another list name',
      { vertices: nodes },
      /nodes array\. It has "vertices"/
    ],
    ['no id', { nodes: [{ name: 'A' }] }, /index 0 .* id\. It has "name"/],
    ['Cytoscape elements', { nodes: [{ data: { id: 'a' } }] }, /It has "data"/],
    ['an empty node', { nodes: [{}] }, /id\. It is empty/],
    [
      'other names for the ends',
      { nodes, edges: [{ from: 'a', to: 'b' }] },
      /source id\. It has "from", "to"/
    ],
    [
      'the same id twice',
      { nodes: [...nodes, { id: 'a' }] },
      /"a" duplicates .* Give every node its own id/
    ],
    [
      'a position as a list',
      { nodes: [{ id: 'a', position: [0, 1] }] },
      /finite x and y values\. Check node "a"/
    ]
  ])('names the mistake: %s', (_name, graph, message) => {
    expect(() => createGraphStore(graph as never)).toThrow(message)
  })
})

interface View {
  show(props: object): Promise<void>
  names(): number
  close(): void
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 80))

function openReact(onError?: (error: unknown) => void): View {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  return {
    async show(props) {
      root.render(
        React.createElement(ReactGraph, { onError, ...props } as never)
      )
      await settle()
    },
    names: () => container.querySelectorAll('[role="option"]').length,
    close: () => root.unmount()
  }
}

function openVue(onError?: (error: unknown) => void): View {
  const container = document.body.appendChild(document.createElement('div'))
  const props = shallowRef<object>({})
  let app: ReturnType<typeof createApp> | undefined
  return {
    async show(next) {
      props.value = next
      if (!app) {
        app = createApp({
          render: () => h(VueGraph as never, { onError, ...props.value })
        })
        app.config.warnHandler = () => {}
        app.mount(container)
      }
      await settle()
    },
    names: () => container.querySelectorAll('[role="option"]').length,
    close: () => app?.unmount()
  }
}

describe.each([
  ['React', openReact],
  ['Vue', openVue]
])('%s', (_name, open) => {
  it.each([undefined, null])('waits for data that is %s', async (loading) => {
    const onError = vi.fn()
    const view = open(onError)
    await view.show({ graph: loading })
    expect(onError).not.toHaveBeenCalled()
    expect(view.names()).toBe(0)
    await view.show({ graph: services })
    await vi.waitFor(() => expect(view.names()).toBe(3))
    view.close()
  })

  it.each([[[]], [{ edges }], [{ nodes: {} }]])(
    'reports %j and draws the next graph',
    async (wrong) => {
      const onError = vi.fn()
      const view = open(onError)
      await view.show({ graph: wrong })
      expect(onError.mock.calls[0]?.[0]).toMatchObject({ name: 'GraphError' })
      await view.show({ graph: services })
      await vi.waitFor(() => expect(view.names()).toBe(3))
      view.close()
    }
  )

  it.each<[unknown, RegExp]>([
    ['force', /such as createForceLayout\(\), not "force"/],
    [createForceLayout, /not a function\. Call it first/]
  ])('explains the layout %s', async (layout, message) => {
    const onError = vi.fn()
    const view = open(onError)
    await view.show({ graph: services, layout })
    expect(String(onError.mock.calls[0]?.[0])).toMatch(message)
    view.close()
  })
})

it('explains a layout object that refers to itself', async () => {
  const { createGraphEngine } = await import('@graphspotlight/engine')
  const layout: Record<string, unknown> = { name: 'mine' }
  layout.self = layout
  const engine = createGraphEngine({
    graph: services,
    layout: layout as never
  })
  await expect(async () => engine.runLayout()).rejects.toThrow(
    'A layout must be an object such as createForceLayout(), not an object without run().'
  )
  engine.destroy()
})

// Every warning appears once per page, so all of them share one test.
it('warns about input that has no effect', async () => {
  vi.resetModules()
  const { createGraphEngine } = await import('@graphspotlight/engine')
  const { resolveRenderTheme } = await import('@graphspotlight/renderer')
  createGraphEngine({}).destroy()
  // The store of the app holds the graph.
  createGraphEngine({
    graph: undefined,
    store: createGraphStore({ nodes })
  }).destroy()
  expect(warnings()).toEqual([])
  createGraphEngine({ graph: undefined }).destroy()
  createGraphEngine({ graph: { nodes, links: edges } as never }).destroy()
  createGraphEngine({
    graph: { nodes: [{ id: 'a', name: 'Orders' } as never] }
  }).destroy()
  createGraphEngine({
    graph: { nodes: [{ id: 'a', label: 'A', name: 'Orders' } as never] }
  }).destroy()
  // The texts load on demand.
  await vi.dynamicImportSettled()
  resolveRenderTheme('dark' as never)
  await vi.dynamicImportSettled()
  expect(warnings()).toEqual([
    expect.stringMatching(/got no graph.*while data loads/),
    expect.stringMatching(/"links" of the graph.*"edges"/),
    expect.stringMatching(/"name" of a node.*"label"/),
    expect.stringMatching(/theme "dark".*GRAPHORA_DARK_THEME/)
  ])
})
