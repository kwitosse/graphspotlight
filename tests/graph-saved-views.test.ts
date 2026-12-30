// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphFilter,
  attachGraphHistory,
  attachGraphSavedViews,
  createGraphEngine,
  type GraphEngine,
  type GraphNamedView,
  type GraphSavedViewsHandle,
  type GraphSavedViewsOptions
} from '@graphspotlight/engine'
import {
  Graph,
  GraphSavedViews,
  type GraphRef,
  type GraphSavedViewsRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Service {
  readonly team: string
}
const services: RawGraph<Service> = {
  nodes: ['web', 'api', 'orders', 'stock'].map((id, index) => ({
    id,
    label: id[0]!.toUpperCase() + id.slice(1),
    position: { x: index * 300, y: (index % 2) * 200 },
    data: { team: index % 2 ? 'Shop' : 'Platform' }
  })),
  edges: [
    ['web', 'api'],
    ['api', 'orders'],
    ['orders', 'stock']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!
  }))
}
/** Longer than a view needs to come to rest. */
const REST = 1100
const settle = (milliseconds = REST) =>
  vi.advanceTimersByTimeAsync(milliseconds)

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
  vi.useFakeTimers()
  host = document.createElement('div')
  element = document.createElement('div')
  document.body.append(host, element)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

const button = (name: string, inside: HTMLElement = element) =>
  [...inside.querySelectorAll('button')].find(
    ({ textContent, style }) => textContent === name && style.display !== 'none'
  )!
const names = (views: readonly GraphNamedView[]) =>
  views.map(({ name }) => name).join(', ')

describe('attachGraphSavedViews', () => {
  let engine: GraphEngine<Service>
  let views: GraphSavedViewsHandle
  const createEngine = (graph = services) => {
    const made = createGraphEngine({
      graph,
      renderer: new CanvasGraphRenderer(),
      viewport: createViewport(size)
    })
    made.mount(host)
    made.render()
    return made
  }
  const attach = (options: GraphSavedViewsOptions = {}) => {
    views = attachGraphSavedViews(element, engine, options)
    return views
  }
  const select = (...ids: string[]) =>
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ids
    })
  const placeOf = (id: string) => engine.store.getNode(id)?.position
  beforeEach(() => {
    engine = createEngine()
  })

  it('brings back the filter, hidden items, selection, places and camera', async () => {
    const filter = document.createElement('div')
    host.append(filter)
    attachGraphFilter(filter, engine, {
      facets: [{ label: 'Team', nodeValue: ({ data }) => data?.team }]
    })
    engine.render()
    attach()
    engine.setViewport({ center: { x: 100, y: 50 }, zoom: 1.5 })
    engine.hideItems({ nodeIds: ['stock'] })
    engine.pinNodes(['api'])
    select('api')
    const filterPart = () =>
      engine['state'].viewParts.get('filter') as unknown as {
        read(): object
        write(value: object): void
      }
    const everything = filterPart().read()
    filterPart().write({ ...everything, hidden: { Team: ['Platform'] } })
    const chosen = filterPart().read()
    const saved = views.save('Shop')!
    // The app stores text, not objects.
    const stored = JSON.parse(JSON.stringify(saved)) as GraphNamedView
    expect(stored).toEqual(saved)

    filterPart().write(everything)
    engine.showAllItems()
    engine.unpinNodes()
    select()
    engine.store.updateNodePosition('api', { x: -900, y: 12 })
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 0.5 })
    expect(views.open(saved.id)).toBe(true)
    await settle()
    expect(filterPart().read()).toEqual(chosen)
    expect(engine.getHiddenItems().nodeIds).toEqual(['stock'])
    expect(engine.getPinnedNodeIds()).toEqual(['api'])
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['api'])
    expect(placeOf('api')).toEqual({ x: 300, y: 200 })
    expect(engine.getViewport()).toMatchObject({
      center: { x: 100, y: 50 },
      zoom: 1.5
    })
  })

  it('leaves nodes where they are without positions', async () => {
    attach({ positions: false })
    const saved = views.save()!
    expect(saved.view).not.toHaveProperty('nodes')
    engine.store.updateNodePosition('api', { x: 5, y: 6 })
    views.open(saved.id)
    await settle()
    expect(placeOf('api')).toEqual({ x: 5, y: 6 })
  })

  it('keeps new nodes and ignores those that are gone', async () => {
    attach()
    select('api', 'web')
    const saved = views.save()!
    engine.store.applyBatch([
      { type: 'remove-edge', id: 'web-api' },
      { type: 'remove-node', id: 'web' },
      { type: 'add-node', node: { id: 'mail', position: { x: 7, y: 8 } } }
    ])
    select()
    views.open(saved.id)
    await settle()
    expect(placeOf('mail')).toEqual({ x: 7, y: 8 })
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['api'])
  })

  it('shows the same part of the graph on a smaller screen', async () => {
    attach()
    engine.setViewport({ center: { x: 100, y: 0 }, zoom: 1 })
    const saved = views.save()!
    views()
    engine.destroy()
    size = { width: 400, height: 600 }
    engine = createEngine()
    attach({ defaultViews: [saved], defaultViewId: saved.id })
    await settle()
    expect(engine.getViewport()).toMatchObject({
      center: { x: 100, y: 0 },
      zoom: 0.5
    })
  })

  it('waits for the first layout before it opens a view from a link', async () => {
    attach()
    select('orders')
    const saved = views.save()!
    views()
    engine.destroy()
    engine = createEngine({ nodes: [], edges: [] })
    attach({ defaultViews: [saved], defaultViewId: saved.id })
    expect(views.save()).toBeNull()
    engine.store.loadGraph(services)
    engine.render()
    await settle()
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['orders'])
    // It says nothing about a view that nobody has pressed.
    expect(element.textContent).not.toContain('Go back')
  })

  it('saves a view that someone names before the graph is ready', async () => {
    engine.destroy()
    engine = createEngine({ nodes: [], edges: [] })
    const onViewsChange = vi.fn()
    attach({ onViewsChange, defaultOpen: true })
    ;[...element.querySelectorAll('button')]
      .find(({ textContent }) => textContent === '+ Save view')!
      .click()
    element.querySelector('input')!.value = 'Early'
    element
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(onViewsChange).not.toHaveBeenCalled()
    engine.store.loadGraph(services)
    engine.render()
    await settle()
    expect(onViewsChange).toHaveBeenCalledOnce()
    expect(views.getViews()).toMatchObject([{ name: 'Early' }])
  })

  it('stops as soon as a person takes over', async () => {
    attach()
    const saved = views.save()!
    engine.setViewport({ center: { x: 900, y: 0 }, zoom: 2 })
    select('api')
    views.open(saved.id)
    host.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await settle()
    expect(engine.getViewport().zoom).toBe(2)
  })

  it('lets people save, rename, update, delete and take it back', async () => {
    const onViewsChange = vi.fn()
    attach({ onViewsChange, defaultOpen: true })
    expect(element.textContent).toContain('Save how the graph looks now')
    const field = element.querySelector('input')!
    const submit = (name: string) => {
      field.value = name
      element
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    }
    button('+ Save view').click()
    expect(field.value).toBe('View 1')
    expect(document.activeElement).toBe(field)
    submit('  ')
    expect(views.getViews()).toHaveLength(0)
    submit(' First ')
    expect(names(onViewsChange.mock.lastCall![0])).toBe('First')
    expect(document.activeElement).toBe(button('First'))
    views.save()
    expect(names(views.getViews())).toBe('First, View 2')

    button('First').click()
    await settle()
    expect(button('First').getAttribute('aria-current')).toBe('true')
    button('Rename').click()
    expect(field.value).toBe('First')
    submit('Start')
    expect(names(views.getViews())).toBe('Start, View 2')

    const before = views.getViews()[0]!.view
    select('stock')
    button('Update').click()
    expect(views.getViews()[0]!.view).not.toEqual(before)
    button('Undo').click()
    expect(views.getViews()[0]!.view).toEqual(before)

    button('Delete').click()
    expect(names(views.getViews())).toBe('View 2')
    expect(document.activeElement).toBe(button('Undo'))
    button('Undo').click()
    expect(names(views.getViews())).toBe('Start, View 2')
    expect(names(onViewsChange.mock.lastCall![0])).toBe('Start, View 2')
  })

  it('goes back to what was there before a view', async () => {
    attach({ defaultOpen: true })
    const saved = views.save()!
    select('stock')
    engine.setInteractionState({
      ...engine.getInteractionState(),
      focusedNodeId: 'stock'
    })
    engine.store.updateNodePosition('api', { x: 1, y: 2 })
    views.open(saved.id)
    await settle()
    expect(engine.getInteractionState().focusedNodeId).toBeNull()
    expect(placeOf('api')).toEqual({ x: 300, y: 200 })
    button('Go back').click()
    await settle()
    expect(placeOf('api')).toEqual({ x: 1, y: 2 })
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['stock'])
  })

  it('is one step of a history', async () => {
    const steps = document.createElement('div')
    host.append(steps)
    const history = attachGraphHistory(steps, engine)
    engine.render()
    await settle()
    attach()
    engine.hideItems({ nodeIds: ['web'] })
    select('api')
    engine.render()
    const saved = views.save('Without web')!
    await settle()
    engine.showAllItems()
    select()
    engine.setViewport({ center: { x: 900, y: 0 }, zoom: 2 })
    engine.render()
    await settle()
    const count = history.getState().steps.length
    views.open(saved.id)
    engine.render()
    await settle()
    expect(
      history
        .getState()
        .steps.slice(count)
        .map(({ name }) => name)
    ).toEqual(['Opened the view Without web'])
    history.back()
    await settle()
    expect(engine.getHiddenItems().nodeIds).toEqual([])
    expect(element.querySelector('[aria-current]')).toBeNull()
    history.forward()
    await settle()
    expect(engine.getHiddenItems().nodeIds).toEqual(['web'])
    expect(element.querySelector('[aria-current]')?.textContent).toBe(
      'Without web'
    )
  })

  it('only opens views when it is read only', () => {
    attach()
    const saved = views.save('Tour')!
    views()
    expect(element.children).toHaveLength(0)
    attach({ defaultViews: [saved], defaultOpen: true, readOnly: true })
    button('Tour').click()
    for (const name of ['+ Save view', 'Update', 'Rename', 'Delete'])
      expect(button(name)).toBeUndefined()
  })

  it('says what is wrong with stored views', () => {
    attach()
    const saved = views.save('Shop')!
    expect(() => views.setViews([saved, saved])).toThrow(/each with its own id/)
    expect(() => views.setViews({} as never)).toThrow(/list of views/)
    const onError = vi.fn()
    views.update({ onError })
    views.setViews([{ ...saved, view: { version: 2 } }])
    expect(views.open(saved.id)).toBe(false)
    expect(String(onError.mock.lastCall![0])).toMatch(
      /The saved view "Shop" cannot be read/
    )
    expect(views.open('unknown')).toBe(false)
  })
})

it('closes and opens the groups of a React graph', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const root = createRoot(host)
  const panel = React.createRef<GraphSavedViewsRef>()
  let graph: GraphRef<Service> | null = null
  const onViewsChange = vi.fn()
  await act(async () => {
    root.render(
      React.createElement(
        Graph<Service>,
        {
          graph: services,
          groups: [{ id: 'shop', label: 'Shop', nodeIds: ['orders', 'stock'] }],
          defaultCollapsedGroupIds: ['shop'],
          onReady: (ready) => void (graph = ready)
        },
        React.createElement(GraphSavedViews, { ref: panel, onViewsChange })
      )
    )
    await settle()
  })
  const engine = graph!.getEngine()
  const shown = () => engine.viewSnapshot().nodes.length
  expect(shown()).toBe(3)
  let closed: GraphNamedView | null = null
  await act(async () => {
    closed = panel.current!.save('Closed')
    const groups = engine['state'].viewParts.get('groups')!
    groups.write([])
    await settle()
  })
  expect(shown()).toBe(4)
  expect(panel.current!.getViews()).toEqual([closed])
  await act(async () => {
    panel.current!.open(closed!.id)
    await settle()
  })
  expect(shown()).toBe(3)
  await act(async () => {
    panel.current!.setViews([])
  })
  expect(onViewsChange).toHaveBeenLastCalledWith([])
  await act(async () => root.unmount())
})
