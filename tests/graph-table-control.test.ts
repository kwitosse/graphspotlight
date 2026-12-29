// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachGraphFilter,
  attachGraphTable,
  createGraphEngine,
  type GraphEngine,
  type GraphItemSelection,
  type GraphTableHandle,
  type GraphTableOptions
} from '@graphspotlight/engine'
import { Graph, GraphTable, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

interface Town {
  readonly people?: number | null
  readonly river?: string
  readonly founded?: Date
  readonly tags?: readonly string[]
  readonly nested?: object
  readonly name?: string
}
const towns: readonly (readonly [string, Town])[] = [
  ['Ulm', { people: 126, river: 'Danube', name: 'Ulm' }],
  ['Bonn', { people: 9, river: 'Rhine', founded: new Date('2001-02-03') }],
  ['Köln', { people: null, river: '=Rhine', tags: ['old', 'big, wide'] }],
  ['Linz', { people: 210, river: 'Danube', nested: { a: 1 } }]
]
const graph = {
  nodes: towns.map(([id, data], index) => ({
    id,
    label: id,
    data,
    position: { x: index * 200, y: (index % 2) * 100 }
  })),
  edges: [
    { id: 'a', source: 'Ulm', target: 'Linz', data: { km: 300 } },
    { id: 'b', source: 'Bonn', target: 'Köln', data: { km: 27 } }
  ]
}
const settle = (milliseconds = 200) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
const all = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(selector)
]
const texts = (selector: string) =>
  all(selector).map(({ textContent }) => textContent)
const names = () => texts('[role="rowheader"]')
const marked = () => texts('[aria-selected="true"] [role="rowheader"]')
const heads = () => texts('[role="columnheader"] button')
const button = (start: string) =>
  all('button').find(({ textContent }) => textContent!.startsWith(start))!
const row = (name: string) =>
  all('[role="rowheader"]').find(({ textContent }) => textContent === name)!
const press = (key: string, init: KeyboardEventInit = {}) =>
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init
    })
  )
const click = (element: HTMLElement, init: MouseEventInit = {}) =>
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }))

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

describe('attachGraphTable', () => {
  let engine: GraphEngine<Town, { km: number }>
  let table: GraphTableHandle<Town, { km: number }>
  let element: HTMLElement
  const attach = (options?: GraphTableOptions<Town, { km: number }>) => {
    table = attachGraphTable(element, engine, options)
  }
  beforeEach(() => {
    engine = createGraphEngine<Town, { km: number }>({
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

  it('can be scrolled after its graph is gone', () => {
    attach()
    const grid = document.querySelector<HTMLElement>('[role="grid"]')!
    let scrollTop = 100_000
    Object.defineProperty(grid, 'scrollTop', { get: () => scrollTop })
    grid.dispatchEvent(new Event('scroll'))
    engine.destroy()
    // The rows at the start have to be made again.
    scrollTop = 0
    const errors: unknown[] = []
    const onError = (event: ErrorEvent) => {
      event.preventDefault()
      errors.push(event.error)
    }
    addEventListener('error', onError)
    grid.dispatchEvent(new Event('scroll'))
    removeEventListener('error', onError)
    expect(errors).toEqual([])
  })

  it('draws in the frame after its size has changed', async () => {
    const Original = window.ResizeObserver
    const callbacks: (() => void)[] = []
    window.ResizeObserver = class {
      constructor(callback: () => void) {
        callbacks.push(callback)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
    attach()
    window.ResizeObserver = Original
    const grid = document.querySelector<HTMLElement>('[role="grid"]')!
    Object.defineProperty(grid, 'scrollTop', { value: 100_000 })
    // Drawing at once can change the size again, which browsers report.
    for (const callback of callbacks) callback()
    expect(names()).toHaveLength(4)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(names().length).toBeLessThan(4)
  })

  it('takes the columns from the data', () => {
    attach()
    // `name` says the same as the label, and an object has no text.
    expect(heads()).toEqual(['Name', 'People', 'River', 'Founded', 'Tags'])
    expect(texts('[role="gridcell"]').filter(Boolean)).toEqual([
      '126',
      'Danube',
      '9',
      'Rhine',
      '2001-02-03',
      '=Rhine',
      'old, big, wide',
      '210',
      'Danube'
    ])
    click(button('Edges'))
    expect(heads()).toEqual(['From', 'To', 'Km'])
    expect(names()).toEqual(['Ulm', 'Bonn'])
  })

  it('sorts numbers and texts, with empty cells last', () => {
    attach()
    const people = () => button('People')
    click(people())
    expect(names()).toEqual(['Bonn', 'Ulm', 'Linz', 'Köln'])
    expect(people().parentElement!.getAttribute('aria-sort')).toBe('ascending')
    click(people())
    expect(names()).toEqual(['Linz', 'Ulm', 'Bonn', 'Köln'])
    click(people())
    expect(names()).toEqual(['Ulm', 'Bonn', 'Köln', 'Linz'])
    expect(people().parentElement!.getAttribute('aria-sort')).toBe('none')
  })

  it('shares the selection in both directions', async () => {
    attach()
    click(row('Bonn'))
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['Bonn'])
    click(row('Linz'), { ctrlKey: true })
    expect(marked()).toEqual(['Bonn', 'Linz'])
    click(row('Ulm'), { shiftKey: true })
    expect(marked()).toEqual(['Ulm', 'Bonn', 'Köln', 'Linz'])
    ;(document.activeElement as HTMLElement).blur()
    engine.setInteractionState({ selectedNodeIds: ['Köln'] })
    engine.render()
    await settle()
    expect(marked()).toEqual(['Köln'])
    // The Tab key now leads to that row.
    expect(
      element
        .querySelector('[role="grid"] [tabindex="0"]')!
        .closest('[role="row"]')!.textContent
    ).toContain('Köln')
  })

  it('lets the app decide about the selection', () => {
    const onSelectionChange = vi.fn<(next: GraphItemSelection) => void>()
    attach({ onSelectionChange })
    click(row('Bonn').parentElement!.querySelector('input')!)
    expect(onSelectionChange.mock.lastCall![0].selectedNodeIds).toEqual([
      'Bonn'
    ])
    expect(marked()).toEqual([])
    expect(row('Bonn').parentElement!.querySelector('input')!.checked).toBe(
      false
    )
  })

  it('works with the keyboard', () => {
    attach()
    element.querySelector<HTMLElement>('[role="grid"] [tabindex="0"]')!.focus()
    press('ArrowRight')
    press('ArrowDown')
    expect(document.activeElement!.textContent).toBe('Bonn')
    press(' ')
    press('ArrowDown', { shiftKey: true })
    expect(marked()).toEqual(['Bonn', 'Köln'])
    press('End')
    expect(document.activeElement!.textContent).toBe('old, big, wide')
    press('a', { ctrlKey: true })
    expect(marked()).toHaveLength(4)
    press('ArrowUp', { ctrlKey: true })
    press('ArrowUp')
    expect(document.activeElement!.textContent).toBe('Tags')
    // Nothing is above the heading or beside the last column.
    press('ArrowUp')
    press('ArrowRight')
    expect(document.activeElement!.textContent).toBe('Tags')
    press('ArrowDown')
    press('Enter')
    expect(marked()).toEqual(['Ulm'])
    expect(engine.getViewport().center).toEqual({ x: 0, y: 0 })
  })

  it('follows filters, hidden nodes and new data', async () => {
    attach()
    const bar = host.appendChild(document.createElement('div'))
    const filter = attachGraphFilter(bar, engine, {
      facets: [{ label: 'River', nodeValue: (node) => node.data?.river }],
      defaultHidden: { River: ['Rhine'] }
    })
    await settle()
    expect(names()).toEqual(['Ulm', 'Köln', 'Linz'])
    expect(button('Nodes').textContent).toBe('Nodes 3 of 4')
    expect(button('Edges').textContent).toBe('Edges 1 of 2')
    filter.update({
      facets: [{ label: 'River', nodeValue: (node) => node.data?.river }],
      others: 'fade'
    })
    await settle()
    // Faded nodes are in the graph, but not in the table.
    expect(names()).toEqual(['Ulm', 'Köln', 'Linz'])
    filter()
    engine.hideItems({ nodeIds: ['Ulm'] })
    await settle()
    expect(names()).toEqual(['Bonn', 'Köln', 'Linz'])
    engine.showAllItems()
    engine.store.addNode({ id: 'Graz', label: 'Graz', data: { people: 1 } })
    engine.store.updateNodeData('Ulm', { people: 127 })
    await settle()
    expect(names()).toContain('Graz')
    expect(texts('[role="gridcell"]')).toContain('127')
  })

  it('keeps the focus in the table when its row goes away', async () => {
    attach()
    row('Bonn').focus()
    engine.hideItems({ nodeIds: ['Bonn'] })
    await settle()
    expect(document.activeElement!.textContent).toBe('Köln')
  })

  it('copies the rows for a spreadsheet and saves them as CSV', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })
    let saved: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved = blob as Blob
      return 'blob:table'
    })
    let fileName = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      fileName = this.download
    })
    attach({ defaultSort: { column: 'people', direction: 'descending' } })
    click(button('Copy'))
    await settle(0)
    expect(writeText.mock.lastCall![0].split('\r\n')).toEqual([
      'Name\tPeople\tRiver\tFounded\tTags',
      'Linz\t210\tDanube\t\t',
      'Ulm\t126\tDanube\t\t',
      'Bonn\t9\tRhine\t2001-02-03\t',
      "Köln\t\t'=Rhine\t\told, big, wide",
      ''
    ])
    expect(texts('[role="status"]')).toContain('4 rows copied')
    click(button('Save'))
    expect(fileName).toBe('nodes.csv')
    expect(await saved!.text()).toContain('Köln,,\'=Rhine,,"old, big, wide"')
  })

  it('takes own columns and reports their errors', async () => {
    const onError = vi.fn()
    attach({
      nodeColumns: false,
      edgeColumns: [
        {
          label: 'Way',
          value: (_edge, source, target) => `${source.id}-${target.id}`
        },
        {
          id: 'length',
          label: 'Length',
          width: 90,
          value: (edge) => edge.data?.km,
          text: (edge) => `${edge.data?.km} km`
        }
      ],
      defaultSort: { column: 'length' },
      onError
    })
    expect(names()).toEqual(['Bonn-Köln', 'Ulm-Linz'])
    expect(texts('[role="gridcell"]').filter(Boolean)).toEqual([
      '27 km',
      '300 km'
    ])
    const error = new Error('No value')
    table.update({
      nodeColumns: false,
      edgeColumns: [
        {
          label: 'Way',
          value: () => {
            throw error
          }
        }
      ],
      onError
    })
    await settle()
    expect(onError).toHaveBeenCalledWith(error)
    expect(() =>
      attachGraphTable(document.createElement('div'), engine, {
        nodeColumns: false,
        edgeColumns: false
      })
    ).toThrow('needs nodes, edges or both')
  })

  it('keeps only the rows in sight in the page', () => {
    for (let id = 0; id < 5000; id++)
      engine.store.addNode({ id: `n${id}`, position: { x: id, y: 0 } })
    attach()
    const grid = element.querySelector<HTMLElement>('[role="grid"]')!
    expect(grid.getAttribute('aria-rowcount')).toBe('5005')
    expect(names().length).toBeLessThan(60)
    grid.scrollTop = 3000 * 30
    grid.dispatchEvent(new Event('scroll'))
    expect(names().length).toBeLessThan(60)
    expect(names()).toContain('n3000')
    // The cell with the Tab stop stays, at the start of the page.
    expect(names()[0]).toBe('Ulm')
  })

  it('gives the element back as it was', () => {
    element.style.color = 'red'
    attach()
    table()
    expect(element.children).toHaveLength(0)
    expect(element.getAttribute('style')).toBe('color: red;')
  })
})

it('stands next to a React graph and knows closed groups', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const root = createRoot(host)
  const onSelectionChange = vi.fn()
  function App() {
    const [view, setView] = React.useState<GraphRef<Town> | null>(null)
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(Graph<Town>, {
        graph,
        groups: [{ id: 'west', label: 'West', nodeIds: ['Bonn', 'Köln'] }],
        defaultCollapsedGroupIds: ['west'],
        onSelectionChange,
        onReady: setView
      }),
      React.createElement(GraphTable<Town>, { view, openGroups: true })
    )
  }
  await act(async () => {
    root.render(React.createElement(App))
    await settle(400)
  })
  expect(names()).toEqual(['Ulm', 'Bonn', 'Köln', 'Linz'])
  await act(async () => {
    click(row('Bonn'))
    await settle()
  })
  // The row stands for its group, and so do the others in it.
  expect(onSelectionChange.mock.lastCall![0].selectedNodeIds).toHaveLength(1)
  expect(marked()).toEqual(['Bonn', 'Köln'])
  await act(async () => {
    row('Bonn').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await settle(50)
  })
  // React renders the open group when the first `act` ends.
  await act(async () => void (await settle(600)))
  expect(onSelectionChange.mock.lastCall![0].selectedNodeIds).toEqual(['Bonn'])
  expect(marked()).toEqual(['Bonn'])
  await act(async () => root.unmount())
})
