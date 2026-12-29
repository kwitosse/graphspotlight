// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachGraphFilter,
  createGraphEngine,
  type GraphEngine,
  type GraphItemSelection
} from '@graphspotlight/engine'
import {
  attachGraphEventTimeline,
  type GraphEventTimelineHandle,
  type GraphEventTimelineOptions
} from '@graphspotlight/event-timeline'
import {
  Graph,
  GraphEventTimeline,
  type GraphEventTimelineRef,
  type GraphRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

interface Payment {
  readonly paid?: Date | string | null
  readonly amount?: number
}
type Person = { readonly city: string }
const day = (date: number) => new Date(Date.UTC(2025, 2, date))
const people = ['Anna', 'Ben', 'Carla', 'David', 'Nobody']
const graph = {
  nodes: people.map((id, index) => ({
    id,
    label: id,
    data: { city: index % 2 ? 'Ulm' : 'Bonn' },
    position: { x: index * 100, y: (index % 2) * 100 }
  })),
  edges: [
    ['late', 'Carla', 'Anna', day(20)],
    ['first', 'Ben', 'Carla', day(1)],
    ['second', 'Anna', 'Ben', day(4)],
    ['third', 'Ben', 'David', day(9)],
    ['undated', 'Nobody', 'Anna', null]
  ].map(([id, source, target, paid]) => ({
    id: id as string,
    source: source as string,
    target: target as string,
    directed: true,
    data: { paid: paid as Date | null, amount: 5 }
  }))
}

const settle = (milliseconds = 200) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
const all = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(selector)
]
const names = () =>
  all('[role="rowheader"] button').map(
    (button) => button.children[1]!.textContent
  )
const nameButton = (name: string) =>
  all('[role="rowheader"] button').find(
    (button) => button.children[1]!.textContent === name
  )!
const chart = () => all('[role="listbox"]')[0]!
const spoken = () =>
  document.getElementById(chart().getAttribute('aria-activedescendant') ?? '')
const press = (key: string, target: Element = chart()) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  )
const button = (label: string) =>
  all('button').find((entry) => entry.getAttribute('aria-label') === label)!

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
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
  // Camera moves and zooms end at once.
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

describe('attachGraphEventTimeline', () => {
  let engine: GraphEngine<Person, Payment>
  let timeline: GraphEventTimelineHandle<Person, Payment>
  let element: HTMLElement
  const attach = (options?: GraphEventTimelineOptions<Person, Payment>) => {
    timeline = attachGraphEventTimeline(element, engine, options)
  }
  const click = (x: number, y: number, init: MouseEventInit = {}) =>
    chart().dispatchEvent(
      new MouseEvent('click', {
        clientX: x,
        clientY: y,
        bubbles: true,
        ...init
      })
    )
  /** Where an event lies. The names take 190 of 800 pixels. */
  const placeOf = (date: number, row: number) => {
    const [start, end] = timeline.getRange()!
    return [
      ((day(date).getTime() - start) / (end - start)) * 610,
      row * 30 + 15
    ] as const
  }
  beforeEach(() => {
    engine = createGraphEngine<Person, Payment>({
      graph,
      renderer: new CanvasGraphRenderer()
    })
    const surface = document.createElement('div')
    element = document.createElement('div')
    host.append(surface, element)
    engine.mount(surface)
    engine.render()
  })
  afterEach(() => engine.destroy())

  it('finds the dates itself, and orders the rows by their first event', () => {
    attach()
    expect(names()).toEqual(['Ben', 'Carla', 'Anna', 'David'])
    expect(nameButton('Ben').textContent).toBe('Ben33 events')
    const [start, end] = timeline.getRange()!
    expect(start).toBeLessThan(day(1).getTime())
    expect(end).toBeGreaterThan(day(20).getTime())
  })

  it('reads dates that are texts, and takes a function for other data', async () => {
    engine.store.updateEdgeData('undated', { paid: '2025-02-01' })
    attach()
    expect(names()[0]).toBe('Anna')
    timeline.update({
      edgeTime: (edge) => (edge.id === 'third' ? { from: 1, to: 5 } : null)
    })
    await settle()
    expect(names()).toEqual(['Ben', 'David'])
    expect(timeline.getRange()).toEqual([1 - 0.12, 5 + 0.12])
  })

  it('names the edge with a time that is not valid', () => {
    expect(() => attach({ edgeTime: () => '2025-01-01' as never })).toThrow(
      'The time of edge "late" is not a valid number or Date. Pass new Date(text) for a text.'
    )
    // The element is as it was before.
    expect(element.outerHTML).toBe('<div></div>')
  })

  it('says when there is nothing to show', async () => {
    attach({ edgeTime: () => null })
    expect(element.textContent).toContain('No events to show')
    expect(timeline.getRange()).toBeNull()
    expect(button('Zoom in').hasAttribute('disabled')).toBe(true)
    timeline.setRange([day(1), day(3)])
    timeline.update({})
    await settle()
    expect(timeline.getRange()).toEqual([+day(1), +day(3)])
  })

  it('sorts, pins and groups the rows', () => {
    const onPinnedChange = vi.fn()
    attach({
      defaultSort: 'name',
      defaultPinned: ['David'],
      groupBy: (node) => node.data?.city,
      onPinnedChange
    })
    expect(names()).toEqual(['David', 'Bonn', 'Anna', 'Carla', 'Ulm', 'Ben'])
    // The payment between Anna and Carla counts once.
    expect(nameButton('Bonn').textContent).toBe('▾Bonn33 events')

    nameButton('Bonn').click()
    expect(names()).toEqual(['David', 'Bonn', 'Ulm', 'Ben'])
    expect(nameButton('Bonn').getAttribute('aria-expanded')).toBe('false')
    nameButton('Bonn').click()

    button('Pin Carla').click()
    expect(names().slice(0, 3)).toEqual(['David', 'Carla', 'Bonn'])
    expect(onPinnedChange).toHaveBeenLastCalledWith(['David', 'Carla'])
    button('Pin David').click()
    expect(onPinnedChange).toHaveBeenLastCalledWith(['Carla'])

    const select = all('select')[0] as HTMLSelectElement
    select.value = 'events'
    select.dispatchEvent(new Event('change'))
    expect(names()).toEqual(['Carla', 'Ulm', 'Ben', 'David', 'Bonn', 'Anna'])
  })

  it('shares the selection in both directions', async () => {
    attach()
    nameButton('Anna').click()
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['Anna'])
    click(...placeOf(9, 0))
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: [],
      selectedEdgeIds: ['third']
    })
    click(...placeOf(4, 0), { shiftKey: true })
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([
      'third',
      'second'
    ])
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['Carla'],
      selectedEdgeIds: []
    })
    await settle()
    const selected = all('[role="row"][aria-selected="true"]')
    expect(selected.map((row) => row.dataset['row'])).toEqual(['node Carla'])
  })

  it('leads to an event that someone selects in the graph', async () => {
    attach({ defaultRange: [day(1), day(5)] })
    expect(timeline.getRange()).toEqual([+day(1), +day(5)])
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedEdgeIds: ['late']
    })
    await settle()
    const [start, end] = timeline.getRange()!
    expect(start).toBeLessThan(+day(20))
    expect(end).toBeGreaterThan(+day(20))
    expect(end - start).toBe(4 * 86_400_000)
  })

  it('joins a crowd, and opens it with a double click', async () => {
    for (let index = 0; index < 12; index++)
      engine.store.addEdge({
        id: `burst ${index}`,
        source: 'Anna',
        target: 'Ben',
        data: { paid: new Date(+day(9) + index * 600_000) }
      })
    attach()
    const before = timeline.getRange()!
    const [x, y] = placeOf(9, 0)
    let hit = 0
    // The number stands in the middle of its part of the time.
    for (let offset = -40; offset <= 40 && hit === 0; offset += 4) {
      click(x + offset, y)
      if (engine.getInteractionState().selectedEdgeIds.length > 11)
        hit = x + offset
      await settle(0)
    }
    expect(hit).toBeGreaterThan(0)
    click(hit, y)
    await settle()
    const after = timeline.getRange()!
    expect(after[1] - after[0]).toBeLessThan((before[1] - before[0]) / 50)
    expect(after[0]).toBeLessThanOrEqual(+day(9))
    timeline.showAll()
    expect(timeline.getRange()).toEqual(before)
  })

  it('reaches every event by keyboard and says it', () => {
    attach()
    vi.spyOn(chart(), 'matches').mockReturnValue(true)
    chart().focus()
    expect(spoken()!.textContent).toBe('Ben: Ben → Carla, Mar 1, 2025')
    expect(spoken()!.getAttribute('aria-setsize')).toBe('3')
    press('ArrowRight')
    expect(spoken()!.textContent).toBe('Anna → Ben, Mar 4, 2025')
    // The same time in the next row.
    press('ArrowDown')
    expect(spoken()!.textContent).toBe('Carla: Ben → Carla, Mar 1, 2025')
    press('End')
    expect(spoken()!.textContent).toBe('Carla → Anna, Mar 20, 2025')
    press(' ')
    expect(spoken()!.getAttribute('aria-selected')).toBe('true')
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['late'])
    press(' ')
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([])

    const [start, end] = timeline.getRange()!
    press('+')
    const [from, to] = timeline.getRange()!
    expect(to - from).toBeCloseTo((end - start) / 2, -3)
    press('0')
    expect(timeline.getRange()).toEqual([start, end])
  })

  it('moves through the names by keyboard', () => {
    attach()
    const stops = () => all('[role="grid"] [tabindex="0"]')
    expect(stops()).toEqual([nameButton('Ben')])
    stops()[0]!.focus()
    press('ArrowDown', stops()[0]!)
    expect(document.activeElement).toBe(nameButton('Carla'))
    press('ArrowRight', stops()[0]!)
    expect(document.activeElement).toBe(button('Pin Carla'))
    button('Pin Carla').click()
    // The row has moved to the top, and the keyboard went with it.
    expect(document.activeElement).toBe(button('Pin Carla'))
    expect(names()[0]).toBe('Carla')
  })

  it('shows what the graph shows, and keeps the time in sight', async () => {
    attach()
    const time = timeline.getRange()
    const filter = document.createElement('div')
    host.append(filter)
    const control = attachGraphFilter(filter, engine, {
      facets: [{ label: 'City', nodeValue: (node) => node.data?.city }],
      defaultHidden: { City: ['Ulm'] }
    })
    engine.render()
    await settle()
    expect(names()).toEqual(['Anna', 'Carla'])
    expect(timeline.getRange()).toEqual(time)
    control()
    engine.render()
    await settle()
    expect(names()).toHaveLength(4)
  })

  it('lets a closed group stand for its nodes', async () => {
    const group = { id: 'ulm', label: 'Ulm', nodeIds: ['Ben', 'David'] }
    engine.setViewGroups({ groups: [group] })
    attach()
    expect(names()).toEqual(['Ulm', 'Ben', 'David', 'Carla', 'Anna'])
    engine.setViewGroups({ groups: [group], collapsedGroupIds: ['ulm'] })
    engine.render()
    await settle()
    expect(names()).toEqual(['Carla', 'Ulm', 'Anna'])
    // The payment inside the group selects the group.
    click(...placeOf(9, 1))
    expect(engine.getInteractionState().selectedNodeIds).toHaveLength(1)
  })

  it('fades the rest of the graph when the app wants it', async () => {
    const onRangeChange = vi.fn()
    attach({ fadeOutside: true, onRangeChange })
    const clear = () => {
      const render = vi.spyOn(CanvasGraphRenderer.prototype, 'render')
      engine.render()
      const { interaction } = render.mock.lastCall![0]
      render.mockRestore()
      return interaction.highlightedEdgeIds
    }
    expect(clear()).toEqual([])
    timeline.setRange([day(2), day(10)])
    expect(onRangeChange).toHaveBeenLastCalledWith([+day(2), +day(10)])
    await settle()
    expect(clear()).toEqual(['second', 'third'])
    // The timeline itself keeps all events.
    expect(names()).toHaveLength(4)
    timeline.update({})
    expect(clear()).toEqual([])
    timeline.update({ fadeOutside: true })
    expect(clear()).toHaveLength(2)
    timeline()
    expect(clear()).toEqual([])
  })

  it('stays at the end while new events come', async () => {
    attach()
    timeline.setRange([day(16), timeline.getRange()![1]])
    const [start, end] = timeline.getRange()!
    engine.store.addEdge({
      id: 'new',
      source: 'Ben',
      target: 'Anna',
      data: { paid: day(25) }
    })
    await settle()
    const [from, to] = timeline.getRange()!
    expect(to).toBeGreaterThan(+day(25))
    expect(to - from).toBeCloseTo(end - start, 0)
  })

  it('stays quiet after the graph is gone, and gives the element back', () => {
    element.setAttribute('style', 'margin: 4px')
    attach()
    engine.destroy()
    nameButton('Anna').click()
    press('ArrowRight')
    click(300, 15)
    button('Zoom in').click()
    timeline.update({ labels: { zoomIn: 'Größer' } })
    timeline.setRange([day(1), day(2)])
    timeline()
    expect(element.outerHTML).toBe('<div style="margin: 4px"></div>')
  })

  it('refuses a range without numbers', () => {
    attach()
    expect(() => timeline.setRange([Number.NaN, 5])).toThrow(RangeError)
  })
})

describe('GraphEventTimeline', () => {
  it('works next to a graph and follows a selection that the app keeps', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const onSelectionChange = vi.fn<(selection: GraphItemSelection) => void>()
    const ref = React.createRef<GraphEventTimelineRef>()
    function App() {
      const [view, setView] = React.useState<GraphRef<Person, Payment> | null>(
        null
      )
      return React.createElement(
        React.Fragment,
        null,
        React.createElement(Graph<Person, Payment>, {
          graph,
          selection: { selectedNodeIds: [], selectedEdgeIds: [] },
          onSelectionChange: onSelectionChange as never,
          onReady: setView
        }),
        React.createElement(GraphEventTimeline<Person, Payment>, {
          ref,
          view,
          // New with every render, like in many apps.
          edgeTime: (edge) => edge.data?.paid as Date | null
        })
      )
    }
    const root = createRoot(host)
    await act(async () => {
      root.render(React.createElement(App))
      await settle()
    })
    expect(names()).toEqual(['Ben', 'Carla', 'Anna', 'David'])
    await act(async () => nameButton('Anna').click())
    expect(onSelectionChange).toHaveBeenCalledTimes(1)
    expect(onSelectionChange.mock.calls[0]![0]).toMatchObject({
      selectedNodeIds: ['Anna']
    })
    // The app has not taken it over, so nothing is selected.
    expect(all('[role="row"][aria-selected="true"]')).toEqual([])
    act(() => ref.current!.setRange([day(1), day(5)]))
    expect(ref.current!.getRange()).toEqual([+day(1), +day(5)])
    await act(async () => root.unmount())
    expect(ref.current).toBeNull()
  })
})
