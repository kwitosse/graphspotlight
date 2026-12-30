// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, defineComponent, h, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphLegend,
  attachGraphTimeline,
  createGraphEngine,
  type GraphEngine,
  type GraphLegendHandle,
  type GraphLegendOptions
} from '@graphspotlight/engine'
import { createGridLayout } from '@graphspotlight/layouts'
import { Graph, GraphLegend, type GraphRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createCategoricalStyleScale,
  createColorStyleScale,
  createRadiusStyleScale
} from '@graphspotlight/renderer'
import {
  Graph as VueGraph,
  GraphLegend as VueLegend
} from '@graphspotlight/vue'

interface Kind {
  readonly kind?: string
  readonly load?: number
}
const services: RawGraph<Kind, string> = {
  nodes: [
    { id: 'web', data: { kind: 'app', load: 5 }, position: { x: 0, y: 0 } },
    { id: 'api', data: { kind: 'app' }, position: { x: 90, y: 0 } },
    { id: 'db', data: { kind: 'store' }, position: { x: 0, y: 90 } },
    { id: 'old', position: { x: 90, y: 90 } }
  ],
  edges: [
    { id: 'web-api', source: 'web', target: 'api', data: 'calls' },
    { id: 'api-db', source: 'api', target: 'db', data: 'reads' }
  ]
}
const colors = createCategoricalStyleScale({
  categories: ['app', 'store'],
  colors: ['#2563eb', '#059669'],
  missing: '#64748b'
})
const byKind: GraphLegendOptions<Kind, string> = {
  sections: [{ title: 'Kind', scale: colors, nodeValue: (n) => n.data?.kind }]
}

const items = <N, E>(engine: GraphEngine<N, E>) => {
  const { nodes, edges } = engine.viewSnapshot()
  return [...nodes, ...edges].map(({ id }) => id).join(' ')
}
const highlighted = <N, E>(engine: GraphEngine<N, E>) => {
  const state = engine.getInteractionState()
  return [...state.highlightedNodeIds, ...state.highlightedEdgeIds].join(' ')
}
const buttons = (root: Element) => [...root.querySelectorAll('button')]
const entry = (root: Element, name: string) =>
  buttons(root).find(({ textContent }) => textContent === name)!
const pointer = (target: Element, type: string, pointerType = 'mouse') =>
  target.dispatchEvent(new PointerEvent(type, { pointerType }))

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
  host = document.createElement('div')
  Object.defineProperties(host, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 }
  })
  document.body.append(host)
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe('attachGraphLegend', () => {
  let engine: GraphEngine<Kind, string>
  let legend: GraphLegendHandle<Kind, string>
  let element: HTMLElement
  function attach(options = byKind) {
    engine = createGraphEngine({
      graph: services,
      renderer: new CanvasGraphRenderer(),
      layout: createGridLayout()
    })
    engine.mount(host)
    element = document.createElement('div')
    host.append(element)
    legend = attachGraphLegend(element, engine, options)
  }
  afterEach(() => engine.destroy())

  it('hides the nodes of an entry and shows them again', () => {
    attach()
    expect(element.getAttribute('aria-label')).toBe('Legend')
    expect(buttons(element).map(({ textContent }) => textContent)).toEqual([
      'app',
      'store',
      'Other'
    ])
    entry(element, 'app').click()
    expect(entry(element, 'app').getAttribute('aria-pressed')).toBe('false')
    expect(items(engine)).toBe('db old')
    entry(element, 'Other').click()
    expect(items(engine)).toBe('db')
    entry(element, 'app').click()
    expect(items(engine)).toBe('web api db web-api api-db')
    // Removing the legend shows everything it has hidden.
    legend()
    expect(items(engine)).toBe('web api db old web-api api-db')
    expect(element.outerHTML).toBe('<div></div>')
  })

  /** A graph of 350 by 460 pixels, where the open legend takes this much. */
  function attachOnPhone(width: number, height: number) {
    host = document.createElement('div')
    Object.defineProperties(host, {
      clientWidth: { value: 350 },
      clientHeight: { value: 460 }
    })
    document.body.append(host)
    const size = (value: number) =>
      function (this: HTMLElement) {
        return this.style.display === 'none' ? 0 : value
      }
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(
      size(width)
    )
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(
      size(height)
    )
    attach()
  }

  it('starts closed where it would cover much of a phone', () => {
    attachOnPhone(140, 230)
    const [toggle] = buttons(element)
    const isShown = () => entry(element, 'app').parentElement!.parentElement!
    expect(toggle.textContent).toBe('Legend▾')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(isShown().style.display).toBe('none')
    toggle.click()
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(isShown().style.display).toBe('block')
    // New entries do not close it again.
    legend.update({ ...byKind, label: 'Kinds' })
    expect(toggle.textContent).toBe('Kinds▴')
    expect(isShown().style.display).toBe('block')
    legend()
    expect(element.outerHTML).toBe('<div></div>')
  })

  it('stays open on a phone when it is small', () => {
    attachOnPhone(120, 90)
    expect(buttons(element)).toHaveLength(3)
  })

  it('highlights the items of an entry while the pointer is on it', () => {
    attach()
    engine.setInteractionState({ highlightedNodeIds: ['old'] })
    pointer(entry(element, 'app'), 'pointerenter')
    expect(highlighted(engine)).toBe('web api web-api')
    entry(element, 'app').click()
    expect(highlighted(engine)).toBe('old')
    entry(element, 'app').click()
    expect(highlighted(engine)).toBe('web api web-api')
    pointer(entry(element, 'app'), 'pointerleave')
    expect(highlighted(engine)).toBe('old')
    // A finger has no way to leave.
    pointer(entry(element, 'app'), 'pointerenter', 'touch')
    expect(highlighted(engine)).toBe('old')
    // What the app highlights in the meantime stays.
    pointer(entry(element, 'app'), 'pointerenter')
    engine.setInteractionState({ highlightedNodeIds: ['db'] })
    pointer(entry(element, 'app'), 'pointerleave')
    expect(highlighted(engine)).toBe('db')
  })

  it('works for edges and explains entries without a function', () => {
    attach({
      label: 'Legende',
      sections: [
        {
          items: [
            { label: 'Calls', edge: ({ data }) => data === 'calls' },
            { label: 'Planned', color: 'gray', dashed: true }
          ]
        }
      ]
    })
    expect(element.getAttribute('aria-label')).toBe('Legende')
    expect(element.textContent).toBe('CallsPlanned')
    expect(buttons(element)).toHaveLength(1)
    pointer(entry(element, 'Calls'), 'pointerenter')
    expect(highlighted(engine)).toBe('web api web-api')
    entry(element, 'Calls').click()
    expect(items(engine)).toBe('web api db old api-db')
  })

  it('explains numbers and offers those without a value', () => {
    const range = { domain: [0, 1000] as const, missing: 4 }
    attach({
      sections: [
        {
          title: 'Load',
          scale: createRadiusStyleScale({ ...range, range: [4, 48] }),
          nodeValue: ({ data }) => data?.load,
          format: (value) => (value === null ? 'Unknown' : `${value} %`)
        },
        {
          title: 'Risk',
          scale: createColorStyleScale({
            ...range,
            range: ['#ffffff', '#000000'],
            missing: '#ff0000'
          })
        }
      ]
    })
    expect(element.textContent).toBe(
      'Load0 %500 %1000 %UnknownRisk0500' + (1000).toLocaleString()
    )
    // The largest circle fits, and the others keep their proportion to it.
    const radii = [...element.querySelectorAll('circle')].map((circle) =>
      Number(circle.getAttribute('r'))
    )
    expect(radii[2]).toBe(12)
    expect(radii[0]).toBe(1)
    entry(element, 'Unknown').click()
    expect(items(engine)).toBe('web')
  })

  it('keeps entries hidden while data, options and other filters change', () => {
    attach()
    entry(element, 'app').click()
    const before = engine.viewSnapshot()
    // New functions that mean the same do not evaluate the view again.
    legend.update({
      sections: [
        { title: 'Kind', scale: colors, nodeValue: (n) => n.data?.kind }
      ]
    })
    expect(engine.viewSnapshot()).toBe(before)
    engine.store.addNode({ id: 'new', data: { kind: 'app' } })
    engine.store.addNode({ id: 'cache', data: { kind: 'store' } })
    expect(items(engine)).toBe('db old cache')
    engine.setViewFilters([
      { id: 'mine', kind: 'node-filter', predicate: ({ id }) => id !== 'old' }
    ])
    expect(items(engine)).toBe('db cache')
    expect(engine.getViewConfiguration().filters).toHaveLength(1)
    entry(element, 'app').click()
    expect(items(engine)).toBe('web api db new cache web-api api-db')
    legend.update({
      sections: [{ items: [{ label: 'DB', node: ({ id }) => id === 'db' }] }]
    })
    expect(element.textContent).toBe('DB')
  })

  it('offers "Other" as soon as the data has one', () => {
    attach()
    engine.store.removeNode('old')
    expect(element.textContent).toBe('Kindappstore')
    const store = entry(element, 'store')
    store.focus()
    engine.store.addNode({ id: 'odd', data: { kind: 'new' } })
    expect(element.textContent).toBe('KindappstoreOther')
    expect(document.activeElement).toBe(entry(element, 'store'))
  })

  it('lets a layout place hidden nodes too', async () => {
    attach()
    entry(element, 'app').click()
    engine.store.addNode({ id: 'new', data: { kind: 'app' } })
    await engine.runLayout()
    await Promise.resolve()
    expect(items(engine)).toBe('db old')
    expect(engine.snapshot().nodes.every(({ position }) => position)).toBe(true)
  })

  it('works next to a timeline and a second legend', () => {
    attach()
    const [bar, second] = [0, 1].map(() => {
      const extra = document.createElement('div')
      host.append(extra)
      return extra
    }) as [HTMLElement, HTMLElement]
    const timeline = attachGraphTimeline(bar, engine, {
      nodeTime: ({ id }) => (id === 'db' ? 2 : 1)
    })
    const other = attachGraphLegend(second, engine, {
      sections: [{ items: [{ label: 'Old', node: ({ id }) => id === 'old' }] }]
    })
    timeline.setTime(1)
    entry(element, 'app').click()
    expect(items(engine)).toBe('old')
    entry(second, 'Old').click()
    expect(items(engine)).toBe('')
    timeline()
    other()
    expect(items(engine)).toBe('db old')
  })

  it('reports an error of the app and keeps the entry', () => {
    const onError = vi.fn()
    let broken = false
    const node = () => {
      if (broken) throw new Error('No data')
      return true
    }
    attach({ sections: [{ items: [{ label: 'All', node }] }], onError })
    broken = true
    entry(element, 'All').click()
    expect(onError).toHaveBeenCalledWith(new Error('No data'))
    expect(entry(element, 'All').getAttribute('aria-pressed')).toBe('true')
    expect(engine.viewSnapshot().nodes).toHaveLength(4)
  })
})

it('GraphLegend sits in a corner of the React graph', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const ref = React.createRef<GraphRef<Kind, string>>()
  const root = createRoot(host)
  const render = (label?: string) =>
    act(async () =>
      root.render(
        React.createElement(
          Graph<Kind, string>,
          { ref, graph: services },
          React.createElement(GraphLegend<Kind, string>, {
            sections: byKind.sections,
            ...(label && { label })
          })
        )
      )
    )
  await render()
  const engine = ref.current!.getEngine()!
  const legend = host.querySelector('[aria-label="Legend"]')!
  expect((legend.parentElement as HTMLElement).style.right).toBe('12px')
  act(() => entry(legend, 'app').click())
  expect(items(engine)).toBe('db old')
  await render('Kinds')
  expect(legend.getAttribute('aria-label')).toBe('Kinds')
  expect(items(engine)).toBe('db old')
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})

it('GraphLegend works in Vue', async () => {
  const app = createApp(
    defineComponent({
      render: () =>
        h(VueGraph, { graph: services }, () =>
          h(VueLegend, { sections: byKind.sections, position: 'top-left' })
        )
    })
  )
  app.mount(host)
  await nextTick()
  await nextTick()
  const legend = host.querySelector('[aria-label="Legend"]')!
  expect(legend.textContent).toBe('KindappstoreOther')
  expect((legend.parentElement as HTMLElement).style.left).toBe('12px')
  entry(legend, 'app').click()
  expect(entry(legend, 'app').getAttribute('aria-pressed')).toBe('false')
  app.unmount()
})
