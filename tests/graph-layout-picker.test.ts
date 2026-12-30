// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphHistory,
  attachGraphLayoutPicker,
  attachGraphSavedViews,
  createGraphEngine,
  startInitialLayout,
  type GraphEngine,
  type GraphLayoutPickerHandle,
  type GraphLayoutPickerOptions
} from '@graphspotlight/engine'
import {
  createGridLayout,
  type CustomGraphLayout
} from '@graphspotlight/layouts'
import {
  Graph,
  GraphLayoutPicker,
  type GraphLayoutPickerRef,
  type GraphRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const links = [
  ['web', 'api'],
  ['app', 'api'],
  ['api', 'orders'],
  ['api', 'stock'],
  ['orders', 'mail']
] as const
const services: RawGraph = {
  nodes: ['web', 'app', 'api', 'orders', 'stock', 'mail'].map((id, index) => ({
    id,
    label: id[0]!.toUpperCase() + id.slice(1),
    position: { x: index * 100, y: (index % 2) * 70 }
  })),
  edges: links.map(([source, target]) => ({
    id: `${source}-${target}`,
    source,
    target,
    directed: true
  }))
}
const withMore: RawGraph = {
  nodes: [
    ...services.nodes.map(({ id, label }) => ({ id, label })),
    { id: 'archive', label: 'Archive' }
  ],
  edges: [
    ...services.edges,
    { id: 'mail-archive', source: 'mail', target: 'archive', directed: true }
  ]
}

let host: HTMLElement
let element: HTMLElement
let size = { width: 800, height: 600 }
beforeEach(() => {
  size = { width: 800, height: 600 }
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
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion')
  }))
  host = document.createElement('div')
  element = document.createElement('div')
  document.body.append(host, element)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

const rowNames = () =>
  [...element.querySelectorAll('li')].map(
    (row) => row.querySelector('span > span')!.textContent
  )
const click = (name: string) =>
  [...element.querySelectorAll('li button')]
    .find((row) => row.querySelector('span > span')!.textContent === name)!
    .dispatchEvent(new MouseEvent('click', { bubbles: true }))

/** A tiny layout that puts everything into one line. */
const inLine = (gap = 50): CustomGraphLayout => ({
  name: 'line',
  run: ({ nodes }) => ({
    positions: nodes.map(({ id, key }, index) => ({
      id,
      key,
      position: { x: index * gap, y: 0 }
    }))
  })
})
const line = { id: 'line', label: 'Line', layout: inLine() }

describe('attachGraphLayoutPicker', () => {
  let engine: GraphEngine
  let picker: GraphLayoutPickerHandle
  const createEngine = (
    graph: RawGraph = services,
    layout?: CustomGraphLayout
  ) => {
    engine = createGraphEngine({
      graph,
      layout,
      renderer: new CanvasGraphRenderer(),
      viewport: createViewport(size)
    })
    engine.mount(host)
    engine.render()
  }
  const attach = (options: GraphLayoutPickerOptions = {}) => {
    picker = attachGraphLayoutPicker(element, engine, options)
  }
  const places = () =>
    Object.fromEntries(
      engine.snapshot().nodes.map(({ id, position }) => [id, position])
    )
  const y = (id: string) => engine.store.getNode(id)!.position!.y
  const x = (id: string) => engine.store.getNode(id)!.position!.x
  beforeEach(() => createEngine())
  afterEach(() => engine.destroy())

  it.each([
    [800, 'true'],
    [360, 'false']
  ])('with a width of %i, defaultOpen opens it: %s', (width, isOpen) => {
    size = { width, height: 600 }
    host.append(element)
    attach({ defaultOpen: true })
    expect(element.querySelector('button')!.getAttribute('aria-expanded')).toBe(
      isOpen
    )
  })

  it('offers a few layouts and says which one is chosen', () => {
    attach()
    const [toggle] = element.querySelectorAll('button')
    expect(toggle!.getAttribute('aria-expanded')).toBe('false')
    toggle!.click()
    expect(rowNames()).toEqual([
      'Original',
      'Top to bottom',
      'Left to right',
      'Rings',
      'Circle'
    ])
    expect(element.querySelector('[aria-current]')!.textContent).toContain(
      'Original'
    )
    expect(picker.getChoice()).toBeNull()
  })

  it('arranges along the arrows, down or to the right', async () => {
    const onChoiceChange = vi.fn()
    attach({ defaultOpen: true, onChoiceChange })
    click('Top to bottom')
    expect(onChoiceChange).toHaveBeenLastCalledWith('top-down')
    await vi.waitFor(() => {
      expect(y('web')).toBeLessThan(y('api'))
      expect(y('api')).toBeLessThan(y('orders'))
      expect(y('orders')).toBeLessThan(y('mail'))
    })
    await picker.setChoice('left-right')
    expect(x('web')).toBeLessThan(x('api'))
    expect(x('orders')).toBeLessThan(x('mail'))
    expect(element.querySelector('[role=status]')!.textContent).toBe(
      'Left to right'
    )
  })

  it('puts the selected node in the middle of the rings', async () => {
    attach()
    const select = (id: string) =>
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: [id]
      })
    const distance = (a: string, b: string) =>
      Math.hypot(x(a) - x(b), y(a) - y(b))
    select('orders')
    await picker.setChoice('rings')
    expect(distance('orders', 'mail')).toBeCloseTo(distance('orders', 'api'))
    expect(distance('orders', 'web')).toBeGreaterThan(distance('orders', 'api'))
    // Another selection and another click move the middle.
    select('web')
    await picker.setChoice('rings')
    expect(distance('web', 'mail')).toBeGreaterThan(distance('web', 'orders'))
    expect(distance('web', 'orders')).toBeCloseTo(distance('web', 'stock'))
  })

  it('keeps the middle of the rings when another node gets more edges', async () => {
    attach()
    const distances = (middle: string, ids: readonly string[]) =>
      ids.map((id) => Math.hypot(x(middle) - x(id), y(middle) - y(id)))
    await picker.setChoice('rings')
    const neighbors = ['web', 'app', 'orders', 'stock']
    const [first, ...rest] = distances('api', neighbors)
    for (const distance of rest) expect(distance).toBeCloseTo(first!)
    const added = ['a1', 'a2', 'a3', 'a4', 'a5']
    engine.loadGraph({
      nodes: [
        ...services.nodes.map(({ id, label }) => ({ id, label })),
        ...added.map((id) => ({ id }))
      ],
      edges: [
        ...services.edges,
        ...added.map((id) => ({ id, source: 'orders', target: id }))
      ]
    })
    await startInitialLayout(engine)!.finished
    const [next, ...others] = distances('api', neighbors)
    for (const distance of others) expect(distance).toBeCloseTo(next!)
  })

  it('brings back what people moved by hand', async () => {
    attach()
    engine.store.updateNodePosition('web', { x: -321, y: 45 })
    const before = places()
    await picker.setChoice('circle')
    expect(places()).not.toEqual(before)
    await picker.setChoice(null)
    expect(places()).toEqual(before)
    // The same goes for each of the choices.
    await picker.setChoice('top-down')
    engine.store.updateNodePosition('stock', { x: 999, y: 9 })
    const moved = places()
    await picker.setChoice(null)
    await picker.setChoice('top-down')
    expect(places()).toEqual(moved)
    // The current choice arranges anew.
    await picker.setChoice('top-down')
    expect(x('stock')).not.toBe(999)
  })

  it('brings back the lines of a layout', async () => {
    engine.destroy()
    // These edges have to go around the nodes between their ends.
    createEngine({
      ...services,
      edges: [
        ...services.edges,
        ...['web', 'app', 'api'].map((source) => ({
          id: `${source}-mail`,
          source,
          target: 'mail',
          directed: true
        }))
      ]
    })
    attach()
    await picker.setChoice('top-down')
    const routes = () =>
      engine
        .getLayoutArtifacts()
        .edgeRoutes!.map(({ id, points }) => ({ id, points }))
    const before = routes()
    expect(before).not.toEqual([])
    await picker.setChoice('circle')
    expect(engine.getLayoutArtifacts().edgeRoutes ?? []).toEqual([])
    await picker.setChoice('top-down')
    expect(routes()).toEqual(before)
  })

  it('runs in place of the layout of the app until people go back', async () => {
    engine.destroy()
    createEngine(services, inLine(10))
    attach({ defaultOpen: true })
    expect(rowNames()).toContain('Organic')
    await engine.runLayout()
    expect(x('app')).toBe(10)
    await picker.setChoice('organic')
    expect(
      new Set(Object.values(places()).map((place) => place!.y)).size
    ).toBeGreaterThan(1)
    await picker.setChoice('left-right')
    engine.loadGraph(withMore)
    await engine.runLayout()
    expect(x('mail')).toBeLessThan(x('archive'))
    // The graph has changed, so the layout of the app arranges it anew.
    await picker.setChoice(null)
    expect(x('archive')).toBe(60)
  })

  it('keeps the choice when new data has no places', async () => {
    attach()
    await picker.setChoice('top-down')
    engine.loadGraph(withMore)
    await startInitialLayout(engine)!.finished
    expect(y('mail')).toBeLessThan(y('archive'))
  })

  it('starts with a stored choice', async () => {
    engine.destroy()
    createEngine(withMore)
    const onChoiceChange = vi.fn()
    const first = startInitialLayout(engine)!
    attach({ defaultChoice: 'left-right', onChoiceChange })
    expect(picker.getChoice()).toBe('left-right')
    await first.finished
    await vi.waitFor(() => expect(x('mail')).toBeLessThan(x('archive')))
    expect(x('web')).toBeLessThan(x('api'))
    expect(onChoiceChange).not.toHaveBeenCalled()
  })

  it('takes own layouts, which can load later', async () => {
    const load = vi.fn(() => Promise.resolve(inLine(20)))
    attach({
      defaultOpen: true,
      layouts: [
        'circle',
        line,
        { id: 'late', label: 'Late', hint: 'Slowly', layout: load }
      ]
    })
    expect(rowNames()).toEqual(['Original', 'Circle', 'Line', 'Late'])
    await picker.setChoice('line')
    expect(x('app')).toBe(50)
    expect(load).not.toHaveBeenCalled()
    await picker.setChoice('late')
    expect(x('app')).toBe(20)
    expect(element.textContent).toContain('Slowly')
  })

  it('stays with the choice before when a layout fails', async () => {
    const onError = vi.fn()
    const onChoiceChange = vi.fn()
    attach({
      layouts: [
        line,
        {
          id: 'broken',
          label: 'Broken',
          layout: () => Promise.reject(new Error('offline'))
        }
      ],
      onError,
      onChoiceChange
    })
    await picker.setChoice('line')
    const before = places()
    await picker.setChoice('broken')
    expect(onError).toHaveBeenCalledWith(new Error('offline'))
    expect(picker.getChoice()).toBe('line')
    expect(onChoiceChange.mock.calls).toEqual([['line'], ['broken'], ['line']])
    expect(places()).toEqual(before)
  })

  it('lets the last of several quick choices win', async () => {
    let finish!: (layout: CustomGraphLayout) => void
    attach({
      layouts: [
        line,
        {
          id: 'slow',
          label: 'Slow',
          layout: () =>
            new Promise<CustomGraphLayout>((resolve) => (finish = resolve))
        }
      ]
    })
    const slow = picker.setChoice('slow')
    await picker.setChoice('line')
    finish(inLine(7))
    await slow
    expect(picker.getChoice()).toBe('line')
    expect(x('app')).toBe(50)
  })

  it('says that a slow layout is still at work', async () => {
    vi.useFakeTimers()
    attach({
      layouts: [
        { id: 'slow', label: 'Slow', layout: () => new Promise(() => {}) }
      ]
    })
    void picker.setChoice('slow')
    expect(element.querySelector('[role=status]')!.textContent).toBe('Slow')
    vi.advanceTimersByTime(400)
    expect(element.querySelector('[role=status]')!.textContent).toBe(
      'Arranging…'
    )
    vi.useRealTimers()
  })

  it('names what is wrong', async () => {
    attach()
    await expect(picker.setChoice('spiral')).rejects.toThrow(
      /no layout "spiral".*"top-down"/
    )
    expect(() => attachGraphLayoutPicker(host, engine)).toThrow(/already/)
    expect(() =>
      picker.update({ layouts: ['tree' as 'rings'], defaultOpen: true })
    ).toThrow(/Unknown layout "tree"/)
  })

  it('leaves out layers for very large graphs', () => {
    engine.destroy()
    createEngine({
      nodes: Array.from({ length: 5001 }, (_, id) => ({
        id,
        position: { x: id, y: 0 }
      })),
      edges: []
    })
    attach({ defaultOpen: true })
    expect(rowNames()).toEqual(['Original', 'Rings', 'Circle'])
  })

  it('speaks another language', () => {
    attach({
      defaultOpen: true,
      labels: {
        title: 'Anordnung',
        original: 'Ursprung',
        originalHint: '',
        names: { rings: 'Ringe' },
        hints: { rings: 'Abstand' }
      },
      layouts: ['rings']
    })
    expect(rowNames()).toEqual(['Ursprung', 'Ringe'])
    expect(element.getAttribute('aria-label')).toBe('Anordnung')
    expect(element.querySelectorAll('li')[1]!.textContent).toBe('RingeAbstand')
  })

  it('keeps the boxes of open groups apart', async () => {
    engine.setViewGroups({
      groups: [
        { id: 'front', nodeIds: ['web', 'app'] },
        { id: 'back', nodeIds: ['orders', 'mail'] }
      ]
    })
    engine.render()
    attach()
    for (const choice of ['rings', 'circle', 'organic']) {
      picker.update({ layouts: ['rings', 'circle', 'organic'] })
      await picker.setChoice(choice)
      const [front, back] = [
        ['web', 'app'],
        ['orders', 'mail']
      ].map((ids) => ({
        left: Math.min(...ids.map(x)),
        right: Math.max(...ids.map(x)),
        top: Math.min(...ids.map(y)),
        bottom: Math.max(...ids.map(y))
      }))
      expect(
        front!.right < back!.left ||
          back!.right < front!.left ||
          front!.bottom < back!.top ||
          back!.bottom < front!.top,
        choice
      ).toBe(true)
    }
  })

  it('is a step of the history and a part of a saved view', async () => {
    const [bar, list] = [
      document.createElement('div'),
      document.createElement('div')
    ]
    document.body.append(bar, list)
    attach({ layouts: ['circle', line] })
    const history = attachGraphHistory(bar, engine)
    const views = attachGraphSavedViews(list, engine)
    engine.render()
    const before = places()
    await picker.setChoice('line')
    engine.render()
    const inOneLine = places()
    expect(history.getState().steps.map(({ name }) => name)).toEqual([
      'Start',
      'Layout: Line'
    ])
    const saved = views.save('Line')!
    history.back()
    expect(picker.getChoice()).toBeNull()
    await vi.waitFor(() => expect(places()).toEqual(before))
    await picker.setChoice('circle')
    views.open(saved.id)
    expect(picker.getChoice()).toBe('line')
    await vi.waitFor(() => expect(places()).toEqual(inOneLine))
  })

  it('leaves the nodes in place when it is removed', async () => {
    attach({ layouts: [line] })
    await picker.setChoice('line')
    const before = places()
    picker()
    expect(places()).toEqual(before)
    expect(element.childElementCount).toBe(0)
    expect(engine['state'].chosenLayout).toBeUndefined()
    // Another one can take its place.
    attach()
    expect(element.childElementCount).toBeGreaterThan(0)
  })
})

describe('GraphLayoutPicker', () => {
  it('keeps the choice while the data and the layout prop change', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const root = createRoot(host)
    const picker = React.createRef<GraphLayoutPickerRef>()
    let view: GraphRef | undefined
    const show = (graph: RawGraph, layout?: CustomGraphLayout) =>
      act(async () =>
        root.render(
          React.createElement(
            Graph,
            { graph, layout, onReady: (ready) => (view = ready) },
            React.createElement(GraphLayoutPicker, { ref: picker })
          )
        )
      )
    const x = (id: string) => view!.getEngine()!.store.getNode(id)!.position!.x
    await show(services, createGridLayout())
    await act(() => picker.current!.setChoice('left-right'))
    expect(picker.current!.getChoice()).toBe('left-right')
    await show(withMore, createGridLayout({ columns: 2 }))
    await act(() =>
      vi.waitFor(() => expect(x('mail')).toBeLessThan(x('archive')))
    )
    expect(x('web')).toBeLessThan(x('api'))
    await act(async () => root.unmount())
  })
})
