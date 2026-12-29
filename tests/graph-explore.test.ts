// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphContextMenu,
  attachGraphDetails,
  attachGraphFilter,
  attachGraphSearch,
  attachGraphTimeline,
  createGraphEngine,
  type GraphEngine,
  type GraphFilterOptions,
  type GraphItem,
  type GraphMenuTarget
} from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphAnalysis,
  GraphContextMenu,
  GraphDetails,
  getHideMenuItems,
  GraphFilter,
  GraphHiddenNote,
  GraphSearch,
  GraphGroupPicker,
  GraphStylePicker,
  type GraphAnalysisRef,
  type GraphProps,
  type GraphRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer, worldToScreen } from '@graphspotlight/renderer'

interface Person {
  readonly team?: string
  readonly cities?: readonly string[]
  readonly since?: number
}
interface Link {
  readonly kind: string
}
const people: RawGraph<Person, Link> = {
  nodes: [
    {
      id: 'mueller',
      label: 'Jürgen Müller',
      data: { team: 'Sales', cities: ['Köln', 'Bonn'], since: 2001 },
      position: { x: 0, y: 0 }
    },
    {
      id: 'ada',
      label: 'Ada',
      data: { team: 'Research', cities: ['Bonn'], since: 2005 },
      position: { x: 200, y: 0 }
    },
    {
      id: 'sal',
      label: 'Sal',
      data: { team: 'Research', since: 2009 },
      position: { x: 0, y: 150 }
    },
    { id: 'guest', label: 'Guest', position: { x: 200, y: 150 } }
  ],
  edges: [
    {
      id: 'm-a',
      source: 'mueller',
      target: 'ada',
      directed: true,
      label: 'pays',
      data: { kind: 'money' }
    },
    { id: 'a-s', source: 'ada', target: 'sal', data: { kind: 'mail' } }
  ]
}
const byTeam: GraphFilterOptions<Person, Link> = {
  facets: [{ label: 'Team', nodeValue: ({ data }) => data?.team }]
}

const settle = (milliseconds = 60) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
const items = (engine: GraphEngine<Person, Link>) => {
  const { nodes, edges } = engine.viewSnapshot()
  return [...nodes, ...edges].map(({ id }) => id).join(' ')
}
const press = (target: Element, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init
  })
  target.dispatchEvent(event)
  return event
}
const pointer = (
  target: Element,
  type: string,
  x: number,
  y: number,
  init: PointerEventInit = {}
) => {
  const event = new PointerEvent(type, {
    clientX: x,
    clientY: y,
    bubbles: true,
    cancelable: true,
    isPrimary: true,
    pointerId: 7,
    ...init
  })
  target.dispatchEvent(event)
  return event
}
const optionsIn = (root: Element) =>
  Array.from(root.querySelectorAll('[role="search"] [role="option"]')).map(
    ({ textContent }) => textContent
  )
const type = (root: Element, text: string) => {
  const input = root.querySelector<HTMLInputElement>('[role="combobox"]')!
  input.focus()
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
  return input
}
const box = (root: Element, name: string) =>
  Array.from(root.querySelectorAll('label'))
    .find(({ textContent }) => textContent!.startsWith(name))!
    .querySelector('input')!
const buttonIn = (root: Element, name: string) =>
  Array.from(root.querySelectorAll('button')).find(
    (button) =>
      (button.getAttribute('aria-label') ?? button.textContent!) === name
  )!
const menuEntries = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))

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
  // Animations end at once.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion')
  }))
  host = document.createElement('div')
  host.tabIndex = 0
  document.body.append(host)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('controls without a framework', () => {
  let engine: GraphEngine<Person, Link>
  let element: HTMLElement
  beforeEach(() => {
    engine = createGraphEngine({
      graph: people,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
    element = document.createElement('div')
    host.append(element)
  })
  afterEach(() => engine.destroy())
  const selected = () => {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    return [...selectedNodeIds, ...selectedEdgeIds].join(' ')
  }
  const select = async (
    selectedNodeIds: string[],
    selectedEdgeIds: string[] = []
  ) => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds,
      selectedEdgeIds
    })
    await settle()
  }

  describe('search', () => {
    it('ignores accents and finds the data of an item', () => {
      attachGraphSearch(element, engine)
      type(host, 'muller')
      expect(optionsIn(host)).toEqual(['Jürgen Müller'])
      // The value that matched stands beside the name.
      type(host, 'koln')
      expect(optionsIn(host)).toEqual(['Jürgen MüllerKöln, Bonn'])
      type(host, 'bonn research')
      expect(optionsIn(host)).toEqual(['Ada'])
    })

    it('lists names before other text and matches words from their start', () => {
      attachGraphSearch(element, engine)
      type(host, 'sal')
      expect(optionsIn(host)).toEqual(['Sal', 'Jürgen MüllerSales'])
      type(host, 'ales')
      expect(optionsIn(host)).toEqual([])
      expect(host.querySelector('[role="status"]')!.textContent).toBe(
        'No results'
      )
    })

    it('keeps the focus on a press without cancelling the tap', () => {
      attachGraphSearch(element, engine)
      type(host, 'ada')
      const row = host.querySelector('[role="option"]')!
      const press = (type: string) =>
        row.dispatchEvent(
          new PointerEvent(type, { bubbles: true, cancelable: true })
        )
      // WebKit sends no click for a touch whose pointerdown is prevented.
      expect(press('pointerdown')).toBe(true)
      expect(press('mousedown')).toBe(false)
    })

    it('chooses with the arrow keys and moves the camera there', () => {
      const found: GraphItem<Person, Link>[] = []
      attachGraphSearch(element, engine, {
        zoom: 2,
        onResult: (item) => found.push(item)
      })
      const input = type(host, 'sal')
      expect(input.getAttribute('aria-expanded')).toBe('true')
      expect(press(input, 'ArrowDown').defaultPrevented).toBe(true)
      const active = document.getElementById(
        input.getAttribute('aria-activedescendant')!
      )!
      expect(active.textContent).toContain('Müller')
      expect(active.getAttribute('aria-selected')).toBe('true')
      press(input, 'ArrowDown')
      press(input, 'Enter')
      expect(selected()).toBe('sal')
      expect(engine.getViewport()).toMatchObject({
        center: { x: 0, y: 150 },
        zoom: 2
      })
      expect(found).toMatchObject([{ type: 'node', node: { id: 'sal' } }])
      expect(input.value).toBe('Sal')
      expect(input.getAttribute('aria-expanded')).toBe('false')
    })

    it('empties the field with Escape, then leaves Escape to the app', () => {
      const search = attachGraphSearch(element, engine)
      const input = type(host, 'a')
      expect(press(input, 'Escape').defaultPrevented).toBe(true)
      expect(input.value).toBe('')
      expect(press(input, 'Escape').defaultPrevented).toBe(false)
      search()
      expect(element.outerHTML).toBe('<div></div>')
    })

    it('shows a filtered node as hidden and does not choose it', () => {
      const filter = document.createElement('div')
      host.append(filter)
      attachGraphFilter(filter, engine, {
        ...byTeam,
        defaultHidden: { Team: ['Research'] }
      })
      attachGraphSearch(element, engine)
      const input = type(host, 'ada')
      expect(optionsIn(host)).toEqual(['Adahidden'])
      press(input, 'Enter')
      expect(selected()).toBe('')
    })

    it('finds edges on request and new data without an update', () => {
      const search = attachGraphSearch(element, engine)
      type(host, 'money')
      expect(optionsIn(host)).toEqual([])
      search.update({ edges: true })
      const input = type(host, 'money')
      expect(optionsIn(host)).toEqual(['paysmoney'])
      press(input, 'Enter')
      expect(selected()).toBe('m-a')
      engine.store.addNode({ id: 'zoe', label: 'Zoë' })
      type(host, 'zoe')
      expect(optionsIn(host)).toEqual(['Zoë'])
    })
  })

  describe('filter', () => {
    it('hides values, keeps places and shows everything once removed', () => {
      const hidden = vi.fn()
      const filter = attachGraphFilter(element, engine, {
        ...byTeam,
        onHiddenChange: hidden
      })
      const button = element.querySelector('button')!
      button.click()
      expect(button.getAttribute('aria-expanded')).toBe('true')
      box(element, 'Research').click()
      // A node without a team always shows.
      expect(items(engine)).toBe('mueller guest')
      expect(hidden).toHaveBeenLastCalledWith({ Team: ['Research'] })
      expect(button.textContent).toBe('Filter, 1 off')
      expect(box(element, 'Team').indeterminate).toBe(true)
      box(element, 'Team').click()
      expect(items(engine)).toBe('mueller ada sal guest m-a a-s')
      expect(hidden).toHaveBeenLastCalledWith({})
      filter.setHidden({ Team: ['Sales'] })
      expect(box(element, 'Sales').checked).toBe(false)
      expect(items(engine)).toBe('ada sal guest a-s')
      expect(engine.viewSnapshot().nodes[0]!.position).toEqual({ x: 200, y: 0 })
      filter()
      expect(items(engine)).toBe('mueller ada sal guest m-a a-s')
      expect(element.outerHTML).toBe('<div></div>')
    })

    it('shows an item with several values while one of them is on', () => {
      const filter = attachGraphFilter(element, engine, {
        facets: [
          { label: 'City', nodeValue: ({ data }) => data?.cities },
          { label: 'Kind', edgeValue: ({ data }) => data?.kind }
        ],
        defaultHidden: { City: ['Bonn'], Kind: ['mail'] }
      })
      expect(items(engine)).toBe('mueller sal guest')
      filter.setHidden({ Kind: ['mail'] })
      expect(items(engine)).toBe('mueller ada sal guest m-a')
    })

    it('covers nodes and edges with one list', () => {
      const filter = attachGraphFilter(element, engine, {
        facets: [
          {
            label: 'Topic',
            nodeValue: ({ data }) => data?.team,
            edgeValue: ({ data }) => (data?.kind === 'mail' ? 'Sales' : null)
          }
        ],
        defaultOpen: true
      })
      expect(box(element, 'Sales').parentElement!.textContent).toBe('Sales2')
      filter.setHidden({ Topic: ['Sales'] })
      expect(items(engine)).toBe('ada sal guest')
    })

    it('combines with view filters and a timeline', () => {
      const slider = document.createElement('div')
      host.append(slider)
      const timeline = attachGraphTimeline(slider, engine, {
        nodeTime: ({ data }) => data?.since
      })
      const filter = attachGraphFilter(element, engine, byTeam)
      engine.setViewFilters([
        {
          id: 'app',
          kind: 'node-filter',
          predicate: ({ id }) => id !== 'guest'
        }
      ])
      timeline.setTime(2005)
      expect(items(engine)).toBe('mueller ada m-a')
      filter.setHidden({ Team: ['Sales'] })
      expect(items(engine)).toBe('ada')
      timeline.setTime(2009)
      expect(items(engine)).toBe('ada sal a-s')
      timeline()
      filter()
      expect(items(engine)).toBe('mueller ada sal m-a a-s')
    })

    it('lets a layout place the hidden items too', async () => {
      attachGraphFilter(element, engine, {
        ...byTeam,
        defaultHidden: { Team: ['Research'] }
      })
      await engine.startLayout(createCircularLayout({ radius: 500 })).finished
      await settle()
      expect(items(engine)).toBe('mueller guest')
      for (const { position } of engine.snapshot().nodes)
        expect(Math.hypot(position!.x, position!.y)).toBeGreaterThan(300)
    })

    it('lists values that arrive while it is open, and closes with Escape', async () => {
      attachGraphFilter(element, engine, { ...byTeam, defaultOpen: true })
      box(element, 'Sales').focus()
      engine.store.addNode({ id: 'zoe', data: { team: 'Legal' } })
      await settle(150)
      expect(box(element, 'Legal').checked).toBe(true)
      press(document.activeElement!, 'Escape')
      expect(document.activeElement).toBe(element.querySelector('button'))
      expect(
        element.querySelector('button')!.getAttribute('aria-expanded')
      ).toBe('false')
    })

    it('allows one filter per graph and reports a failing function', () => {
      attachGraphFilter(element, engine, byTeam)
      const second = document.createElement('div')
      expect(() => attachGraphFilter(second, engine, byTeam)).toThrow(
        'already has a filter'
      )
    })
  })

  describe('details', () => {
    const attach = (
      options: Parameters<typeof attachGraphDetails<Person, Link>>[2] = {}
    ) => attachGraphDetails(element, engine, options)

    it('opens for one item and closes with the selection', async () => {
      const seen: (string | null)[] = []
      const details = attach({
        onItemChange: (item) =>
          seen.push(item?.type === 'node' ? String(item.node.id) : null)
      })
      expect(element.style.display).toBe('none')
      await select(['mueller'])
      expect(element.getAttribute('aria-label')).toBe('Jürgen Müller')
      expect(element.querySelector('dl')!.textContent).toBe(
        'TeamSalesCitiesKöln, BonnSince2001'
      )
      expect(element.textContent).toContain('Connected to (1)')
      await select(['mueller', 'ada'])
      expect(element.style.display).toBe('none')
      await select(['ada'])
      buttonIn(element, 'Close').click()
      await settle()
      expect(selected()).toBe('')
      expect(element.style.display).toBe('none')
      expect(seen).toEqual(['mueller', null, 'ada', null])
      details()
      expect(element.outerHTML).toBe('<div></div>')
    })

    it('leads to a neighbor and keeps the focus in the panel', async () => {
      attach()
      await select(['mueller'])
      const neighbor = buttonIn(element, '→Adapays')
      neighbor.focus()
      neighbor.click()
      await settle()
      expect(selected()).toBe('ada')
      expect(element.getAttribute('aria-label')).toBe('Ada')
      expect(document.activeElement).toBe(element)
      expect(engine.getViewport().center).toEqual({ x: 200, y: 0 })
      press(element, 'Escape')
      await settle()
      expect(selected()).toBe('')
      expect(document.activeElement).toBe(host)
    })

    it('shows both ends of an edge and new data', async () => {
      attach()
      await select([], ['m-a'])
      expect(element.getAttribute('aria-label')).toBe('pays')
      expect(element.querySelectorAll('li')).toHaveLength(2)
      await select(['sal'])
      engine.store.updateNodeData('sal', { team: 'Legal' })
      await settle()
      expect(element.querySelector('dl')!.textContent).toBe('TeamLegal')
    })
  })

  describe('context menu', () => {
    const at = (id: string) =>
      worldToScreen(engine.getViewport(), engine.store.getNode(id)!.position!)
    let targets: string[]
    let chosen: string[]
    const attach = () => {
      targets = []
      chosen = []
      engine.fitToView()
      return attachGraphContextMenu<Person, Link>(engine, {
        items: (target: GraphMenuTarget<Person, Link>) => {
          targets.push(
            target.type === 'node' ? String(target.node.id) : target.type
          )
          return target.type === 'canvas'
            ? []
            : [
                { label: 'Open', onSelect: () => chosen.push('open') },
                'separator',
                false,
                { label: 'Pin', onSelect: () => chosen.push('pin') },
                {
                  label: 'Delete',
                  disabled: true,
                  onSelect: () => chosen.push('delete')
                }
              ]
        }
      })
    }

    it('opens on a right click and is used with the keyboard', () => {
      attach()
      const { x, y } = at('ada')
      host.focus()
      const event = pointer(host, 'contextmenu', x, y, { button: 2 })
      expect(event.defaultPrevented).toBe(true)
      expect(targets).toEqual(['ada'])
      const [open, pin, remove] = menuEntries()
      expect(document.activeElement).toBe(open)
      press(open!, 'ArrowUp')
      expect(document.activeElement).toBe(remove)
      remove!.click()
      expect(chosen).toEqual([])
      press(remove!, 'p')
      expect(document.activeElement).toBe(pin)
      pin!.click()
      expect(chosen).toEqual(['pin'])
      expect(menuEntries()).toEqual([])
      expect(document.activeElement).toBe(host)
    })

    it('leaves the background to the browser without entries', () => {
      const menu = attach()
      expect(pointer(host, 'contextmenu', 600, 300).defaultPrevented).toBe(
        false
      )
      expect(targets).toEqual(['canvas'])
      menu()
      const { x, y } = at('ada')
      expect(pointer(host, 'contextmenu', x, y).defaultPrevented).toBe(false)
      expect(targets).toHaveLength(1)
    })

    it('opens for the selected node with Shift+F10', async () => {
      attach()
      await select(['sal'])
      host.focus()
      const event = press(host, 'F10', { shiftKey: true })
      expect(event.defaultPrevented).toBe(true)
      expect(targets).toEqual(['sal'])
      press(document.activeElement!, 'Escape')
      expect(menuEntries()).toEqual([])
      expect(document.activeElement).toBe(host)
    })

    it('opens on a long press, but not while a finger moves', () => {
      vi.useFakeTimers()
      try {
        attach()
        const cancelled = vi.fn()
        host.addEventListener('pointercancel', cancelled)
        const { x, y } = at('ada')
        const touch = { pointerType: 'touch' }
        pointer(host, 'pointerdown', x, y, touch)
        pointer(host, 'pointermove', x + 30, y, touch)
        vi.advanceTimersByTime(600)
        expect(menuEntries()).toEqual([])
        pointer(host, 'pointerup', x + 30, y, touch)
        pointer(host, 'pointerdown', x, y, touch)
        vi.advanceTimersByTime(600)
        expect(menuEntries()).toHaveLength(3)
        // The graph must not take the same touch for a drag.
        expect(cancelled).toHaveBeenCalledOnce()
      } finally {
        vi.useRealTimers()
      }
    })

    it('closes when the camera moves or a person presses elsewhere', async () => {
      attach()
      const { x, y } = at('ada')
      pointer(host, 'contextmenu', x, y)
      engine.setViewport({ zoom: 0.5 })
      await settle()
      expect(menuEntries()).toEqual([])
      engine.fitToView()
      pointer(host, 'contextmenu', x, y)
      expect(menuEntries()).toHaveLength(3)
      pointer(document.body, 'pointerdown', 0, 0)
      expect(menuEntries()).toEqual([])
    })
  })
})

describe('React components', () => {
  let root: Root
  const ref = React.createRef<GraphRef<Person, Link>>()
  const engine = () => ref.current!.getEngine()!
  async function render(
    children: React.ReactNode,
    props: Partial<GraphProps<Person, Link>> = {}
  ) {
    await act(async () =>
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(
            Graph<Person, Link>,
            { graph: people, ref, ...props },
            children
          )
        )
      )
    )
    await act(() => settle())
  }
  const run = async (action: () => void) => {
    await act(async () => action())
    await act(() => settle())
  }
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    root = createRoot(host)
  })
  afterEach(() => act(async () => root.unmount()))

  it('searches, reports the selection and shows own details', async () => {
    const onSelectionChange = vi.fn()
    const onViewportChange = vi.fn()
    await render(
      [
        React.createElement(GraphSearch<Person, Link>, { key: 'search' }),
        React.createElement(GraphDetails<Person, Link>, {
          key: 'details',
          children: (item) =>
            item.type === 'node' && `Works in ${item.node.data?.team}`
        })
      ],
      { onSelectionChange, onViewportChange }
    )
    await run(() => press(type(host, 'ada'), 'Enter'))
    expect(onSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ selectedNodeIds: ['ada'] }),
      ...onSelectionChange.mock.lastCall!.slice(1)
    )
    expect(onViewportChange).toHaveBeenCalled()
    const panel = host.querySelector('[role="region"][aria-label="Ada"]')!
    expect(panel.textContent).toContain('Works in Research')
    expect(panel.querySelector('dl')!.childElementCount).toBe(0)
  })

  it('leaves a controlled selection to the app', async () => {
    const onSelectionChange = vi.fn()
    await render(React.createElement(GraphSearch), {
      selection: { selectedNodeIds: ['sal'], selectedEdgeIds: [] },
      onSelectionChange
    })
    await run(() => press(type(host, 'ada'), 'Enter'))
    expect(onSelectionChange).toHaveBeenCalled()
    expect(engine().getInteractionState().selectedNodeIds).toEqual(['sal'])
  })

  it('filters with inline functions and gives the graph back', async () => {
    const onHiddenChange = vi.fn()
    const filter = () =>
      React.createElement(GraphFilter<Person, Link>, {
        facets: [{ label: 'Team', nodeValue: ({ data }) => data?.team }],
        defaultHidden: { Team: ['Sales'] },
        defaultOpen: true,
        onHiddenChange
      })
    await render(filter())
    expect(items(engine())).toBe('ada sal guest a-s')
    const before = box(host, 'Sales')
    await render(filter())
    // Nothing changed, so the list stays the same.
    expect(box(host, 'Sales')).toBe(before)
    await run(() => before.click())
    expect(onHiddenChange.mock.calls).toEqual([[{}]])
    await run(() => box(host, 'Research').click())
    await render(null)
    expect(items(engine())).toBe('mueller ada sal guest m-a a-s')
  })

  it('limits a range, hides from the menu and colors by a field', async () => {
    const onRangesChange = vi.fn()
    const onHiddenItemsChange = vi.fn()
    const onChoiceChange = vi.fn()
    // New functions with each render, as in an app that writes them inline.
    const parts = () => [
      React.createElement(GraphFilter<Person, Link>, {
        key: 'filter',
        facets: [
          { label: 'Letters', range: true, nodeValue: ({ id }) => id.length }
        ],
        defaultRanges: { Letters: [4, null] },
        onRangesChange
      }),
      React.createElement(GraphContextMenu<Person, Link>, {
        key: 'menu',
        items: (target, engine) => getHideMenuItems(engine, target)
      }),
      React.createElement(GraphHiddenNote, {
        key: 'note',
        onHiddenItemsChange
      }),
      React.createElement(GraphStylePicker<Person, Link>, {
        key: 'picker',
        fields: [{ label: 'Team', nodeValue: ({ data }) => data?.team }],
        onChoiceChange
      })
    ]
    await render(parts())
    expect(items(engine())).toBe('mueller guest')
    await render(parts())
    expect(onRangesChange).not.toHaveBeenCalled()
    await run(() => engine().hideItems({ nodeIds: ['guest'] }))
    expect(items(engine())).toBe('mueller')
    expect(onHiddenItemsChange).toHaveBeenCalledWith({
      nodeIds: ['guest'],
      edgeIds: []
    })
    await run(() =>
      [...host.querySelectorAll('button')]
        .find(({ textContent }) => textContent === 'Show all')!
        .click()
    )
    const menu = host.querySelector('select')!
    await run(() => {
      menu.value = 'Team'
      menu.dispatchEvent(new Event('change'))
    })
    expect(onChoiceChange).toHaveBeenCalledOnce()
    expect(onChoiceChange).toHaveBeenCalledWith({
      colorBy: 'Team',
      sizeBy: null
    })
    await render(null)
    expect(items(engine())).toBe('mueller ada sal guest m-a a-s')
  })

  it('groups by a field and gives the graph back', async () => {
    const onGroupingChange = vi.fn()
    const part = (label: string) =>
      React.createElement(GraphGroupPicker<Person, Link>, {
        fields: [{ label: 'Team', nodeValue: ({ data }) => data?.team }],
        labels: { groupBy: label },
        onGroupingChange
      })
    await render(part('Group by'))
    const menu = host.querySelector('select')!
    await run(() => {
      menu.value = 'Team'
      menu.dispatchEvent(new Event('change'))
    })
    const groups = () =>
      engine()
        .getViewConfiguration()
        .grouping?.groups.map(({ id }) => id) ?? []
    expect(groups().length).toBeGreaterThan(0)
    expect(groups().every((id) => id.startsWith('Team='))).toBe(true)
    expect(onGroupingChange).toHaveBeenCalledOnce()
    // New texts keep the choice.
    await render(part('Sort into'))
    expect(host.querySelector('select')!.value).toBe('Team')
    expect(host.textContent).toContain('Sort into')
    await render(null)
    expect(groups()).toEqual([])
  })

  it('answers a question and opens the group around a node', async () => {
    const analysis = React.createRef<GraphAnalysisRef>()
    const onAnswerChange = vi.fn()
    const onError = vi.fn()
    const error = new Error('No answer')
    // A new list with each render, as in an app that writes it inline.
    const panel = () =>
      React.createElement(GraphAnalysis<Person, Link>, {
        ref: analysis,
        questions: [
          {
            id: 'since',
            label: 'Since',
            question: 'Who came last?',
            run: ({ nodes }) => ({
              nodeValues: nodes.map(({ id, data }) => [id, data?.since ?? 0]),
              meaning: 'The first year.',
              certainty: 'exact',
              formatValue: String
            })
          },
          {
            id: 'fails',
            label: 'Fails',
            question: 'What fails?',
            run: () => Promise.reject(error)
          }
        ],
        defaultQuestion: 'since',
        openGroups: true,
        onAnswerChange
      })
    const props = {
      groups: [{ id: 'research', label: 'Research', nodeIds: ['ada', 'sal'] }],
      defaultCollapsedGroupIds: ['research'],
      onError
    }
    await render(panel(), props)
    await act(() => settle(300))
    await render(panel(), props)
    expect(analysis.current!.getQuestion()).toBe('since')
    expect(onAnswerChange).toHaveBeenCalledOnce()
    const first = host.querySelector<HTMLButtonElement>('li button')!
    expect(first.textContent).toBe('Sal2009')
    await run(() => first.click())
    await act(() => settle(600))
    expect(engine().getInteractionState().selectedNodeIds).toEqual(['sal'])
    expect(items(engine())).toContain('ada sal')

    await run(() => analysis.current!.ask('fails'))
    await act(() => settle(300))
    expect(onError).toHaveBeenCalledWith(error)
    expect(host.textContent).toContain('The analysis failed.')
    await render(null, props)
    expect(host.querySelector('li button')).toBeNull()
  })

  it('reports a failing value function through the graph', async () => {
    const onError = vi.fn()
    await render(
      React.createElement(GraphFilter<Person, Link>, {
        facets: [
          {
            label: 'Team',
            nodeValue: () => {
              throw new Error('no team')
            }
          }
        ],
        defaultOpen: true
      }),
      { onError }
    )
    expect(String(onError.mock.calls[0]![0])).toContain('no team')
  })

  it('opens a menu whose entries see the latest props', async () => {
    const chosen: number[] = []
    const menu = (count: number) =>
      React.createElement(GraphContextMenu<Person, Link>, {
        items: () => [
          { label: `Entry ${count}`, onSelect: () => chosen.push(count) }
        ]
      })
    await render(menu(1))
    await render(menu(2))
    const surface = host.querySelector('canvas')!.parentElement!
    await run(() => pointer(surface, 'contextmenu', 5, 5))
    expect(menuEntries().map(({ textContent }) => textContent)).toEqual([
      'Entry 2'
    ])
    await run(() => menuEntries()[0]!.click())
    expect(chosen).toEqual([2])
  })
})
