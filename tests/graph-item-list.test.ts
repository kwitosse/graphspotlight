// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  attachGraphItemList,
  type GraphInputPolicy,
  type GraphItemListOptions,
  type GraphListGroup,
  type SelectionState
} from '@graphspotlight/interactions'
import type { GraphRenderer } from '@graphspotlight/renderer'

const services: RawGraph = {
  nodes: [
    { id: 'gateway', label: 'Gateway', position: { x: 0, y: 0 } },
    { id: 'orders', label: 'Orders', position: { x: 100, y: 0 } },
    { id: 'database', position: { x: 5000, y: 0 } }
  ],
  edges: [
    { id: 'a', source: 'gateway', target: 'orders', directed: true },
    {
      id: 'b',
      source: 'orders',
      target: 'database',
      label: 'reads',
      directed: false
    }
  ]
}

let engine: GraphEngine | undefined

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  engine?.destroy()
  engine = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('graph item list', () => {
  it('names nodes and edges as options of one tab stop', () => {
    const { list, rows } = mount()
    expect(list.getAttribute('role')).toBe('listbox')
    expect(list.tabIndex).toBe(0)
    expect(rows().map((row) => row.textContent)).toEqual([
      'Gateway',
      'Orders',
      'database',
      'Gateway → Orders',
      'reads, Orders — database'
    ])
    expect(rows().map((row) => row.getAttribute('aria-posinset'))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5'
    ])
    const help = list.getAttribute('aria-describedby')!
    expect(document.getElementById(help)!.textContent).toContain('arrow keys')
  })

  describe('order', () => {
    // A top-to-bottom tree, in an order that no person would read.
    const tree: RawGraph = {
      nodes: [
        { id: 'z', position: { x: 200, y: 104 } },
        { id: 'm', position: { x: 0, y: 200 } },
        { id: 'a', position: { x: 0, y: 100 } },
        { id: 'root', position: { x: 100, y: 0 } }
      ],
      edges: [
        { source: 'a', target: 'm', directed: true },
        { source: 'root', target: 'z', directed: true },
        { source: 'root', target: 'a', directed: true }
      ]
    }
    const texts = (rows: () => readonly Element[]) =>
      rows().map((row) => row.textContent)

    it('follows the data without the option', () => {
      const { rows } = mount({ graph: tree })
      expect(texts(rows).slice(0, 5)).toEqual(['z', 'm', 'a', 'root', 'a → m'])
    })

    it('reads rows, and edges by their nodes', () => {
      const { rows } = mount({ graph: tree, options: { order: 'rows' } })
      expect(texts(rows)).toEqual([
        'root',
        'a',
        'z',
        'm',
        'root → a',
        'root → z',
        'a → m'
      ])
    })

    it('reads columns or an own order, and changes it later', () => {
      const { rows, handle } = mount({
        graph: tree,
        options: { order: 'columns' }
      })
      expect(texts(rows).slice(0, 4)).toEqual(['a', 'm', 'root', 'z'])
      handle.update({ order: (a, b) => a.key.localeCompare(b.key) })
      expect(texts(rows).slice(0, 4)).toEqual(['a', 'm', 'root', 'z'])
      handle.update({ order: (a, b) => b.key.localeCompare(a.key) })
      expect(texts(rows).slice(0, 4)).toEqual(['z', 'root', 'm', 'a'])
      handle.update()
      expect(texts(rows).slice(0, 4)).toEqual(['z', 'm', 'a', 'root'])
    })

    it('keeps its place when a node moves', () => {
      const { list, press, active, rows } = mount({
        graph: tree,
        options: { order: 'rows' }
      })
      list.focus()
      press('ArrowDown')
      expect(active()).toBe('a')
      engine!.updateNodePosition('a', { x: 0, y: 400 })
      settle()
      expect(texts(rows).slice(0, 4)).toEqual(['root', 'z', 'm', 'a'])
      expect(active()).toBe('a')
      press('ArrowUp')
      expect(active()).toBe('m')
    })

    it('puts nodes without a position last', () => {
      const { rows } = mount({
        graph: {
          nodes: [{ id: 'new' }, { id: 'old', position: { x: 0, y: 0 } }]
        },
        options: { order: 'rows' }
      })
      expect(texts(rows)).toEqual(['old', 'new'])
    })
  })

  it('names items with an empty label by their ID', () => {
    const { rows } = mount({
      graph: { nodes: [{ id: 'a', label: '' }, { id: 'b' }] }
    })
    expect(rows().map((row) => row.textContent)).toEqual(['a', 'b'])
  })

  it('scrolls the whole graph into view on focus', () => {
    const { list } = mount()
    const scroll = vi.fn()
    list.parentElement!.scrollIntoView = scroll
    list.focus()
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' })
  })

  it('moves the graph focus with arrow keys and clears it on blur', () => {
    const { list, press, active } = mount()
    list.focus()
    expect(active()).toBe('Gateway')
    expect(engine!.getInteractionState().focusedNodeId).toBe('gateway')
    press('ArrowDown')
    expect(active()).toBe('Orders')
    press('End')
    expect(engine!.getInteractionState()).toMatchObject({
      focusedNodeId: null,
      focusedEdgeId: 'b'
    })
    press('ArrowRight')
    expect(active()).toBe('reads, Orders — database')
    press('Home')
    expect(active()).toBe('Gateway')
    list.blur()
    expect(engine!.getInteractionState().focusedNodeId).toBeNull()
    expect(list.hasAttribute('aria-activedescendant')).toBe(false)
  })

  it('leaves unknown keys, shortcuts and an idle Escape to the page', () => {
    const { list, press } = mount()
    list.focus()
    expect(press('ArrowDown').defaultPrevented).toBe(true)
    expect(press('f').defaultPrevented).toBe(false)
    expect(press('Tab').defaultPrevented).toBe(false)
    expect(press('ArrowDown', { altKey: true }).defaultPrevented).toBe(false)
    expect(press('Escape').defaultPrevented).toBe(false)
    press('Enter')
    expect(press('Escape').defaultPrevented).toBe(true)
    expect(engine!.getInteractionState().selectedNodeIds).toEqual([])
  })

  it('adds with Space, replaces with Enter and reports each change', () => {
    const { list, press, selections, selected } = mount()
    list.focus()
    press(' ')
    press('ArrowDown')
    press(' ')
    expect(selected()).toEqual(['Gateway', 'Orders'])
    press('End')
    press('Enter')
    expect(selected()).toEqual(['reads, Orders — database'])
    expect(selections.at(-1)).toEqual({
      selectedNodeIds: [],
      selectedEdgeIds: ['b']
    })
    press(' ')
    expect(selected()).toEqual([])
    expect(selections).toHaveLength(4)
  })

  it('selects a row that a screen reader activates', () => {
    const { rows, selected } = mount()
    rows()[1]!.click()
    expect(selected()).toEqual(['Orders'])
    rows()[3]!.click()
    expect(selected()).toEqual(['Gateway → Orders'])
    rows()[3]!.click()
    expect(selected()).toEqual([])
  })

  it('starts at the selected item', () => {
    const { list, active } = mount()
    engine!.setInteractionState({
      ...engine!.getInteractionState(),
      selectedNodeIds: ['orders']
    })
    list.focus()
    expect(active()).toBe('Orders')
  })

  it('pans only to items outside the view', () => {
    const { list, press, onViewportChange } = mount()
    list.focus()
    press('ArrowDown')
    expect(onViewportChange).not.toHaveBeenCalled()
    press('ArrowDown')
    expect(onViewportChange).toHaveBeenCalledOnce()
    expect(engine!.getViewport().center).toEqual({ x: 5000, y: 0 })
  })

  it('shows an item that lies under a panel', () => {
    const { surface, list, press } = mount()
    const panel = surface.appendChild(document.createElement('div'))
    surface.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
    // The panel covers everything right of x = 480.
    document.elementFromPoint = (x) => (x > 480 ? panel : surface)
    list.focus()
    expect(engine!.getViewport().center).toEqual({ x: 0, y: 0 })
    press('ArrowDown')
    expect(engine!.getViewport().center).toEqual({ x: 100, y: 0 })

    // HTML nodes belong to the graph.
    press('Home')
    engine!.setViewport({ center: { x: 0, y: 0 } })
    panel.setAttribute('data-graphora-layer', 'cards')
    press('ArrowDown')
    expect(engine!.getViewport().center).toEqual({ x: 0, y: 0 })
    Reflect.deleteProperty(document, 'elementFromPoint')
  })

  it('describes the innermost group of a node', () => {
    const { rows, handle } = mount()
    const descriptions = () =>
      rows()
        .slice(0, 3)
        .map((row) => row.getAttribute('aria-description'))
    expect(descriptions()).toEqual([null, null, null])
    const groups = [
      { id: 'shop', label: 'Shop', nodeIds: ['gateway'] },
      { id: 'data', label: 'Data', parentId: 'shop', nodeIds: ['database'] }
    ]
    engine!.setViewGroups({ groups })
    settle()
    expect(descriptions()).toEqual(['In group Shop', null, 'In group Data'])

    engine!.setViewGroups({ groups, collapsedGroupIds: ['data'] })
    settle()
    expect(descriptions()).toContain('Closed group, 1 node')

    const seen: GraphListGroup[] = []
    handle.update({
      groupDescription: (group) => {
        seen.push(group)
        return group.isClosed ? '' : `Teil von ${group.label}`
      }
    })
    expect(descriptions()).toContain('Teil von Shop')
    expect(descriptions()).not.toContain('Closed group, 1 node')
    expect(seen).toContainEqual({ label: 'Data', isClosed: true, nodeCount: 1 })
    // English next to translated names would be wrong.
    handle.update({ itemLabel: () => 'Dienst' })
    expect(descriptions()).toEqual([null, null, null])
  })

  it('moves a node with Shift and an arrow key', () => {
    const { list, press, surface } = mount()
    list.focus()
    press('ArrowRight', { shiftKey: true })
    press('ArrowDown', { shiftKey: true })
    expect(engine!.snapshot().nodes[0]!.position).toEqual({ x: 10, y: 10 })
    const status = surface.querySelector('[aria-live]')!
    expect(status.textContent).toBe('Gateway moved 10 right, 10 down')
    press('ArrowLeft', { shiftKey: true })
    press('ArrowUp', { shiftKey: true })
    expect(status.textContent).toBe('Gateway is back where it was')
    press('End')
    const before = engine!.snapshot().version
    press('ArrowRight', { shiftKey: true })
    expect(engine!.snapshot().version).toBe(before)
  })

  it('moves a node from line to line of the drag grid', () => {
    const { list, press } = mount({
      policy: { snapDrag: { grid: { x: 25, y: 40 } } }
    })
    const place = () => engine!.snapshot().nodes[0]!.position
    engine!.store.updateNodePosition('gateway', { x: 3, y: -3 })
    list.focus()
    press('ArrowRight', { shiftKey: true })
    expect(place()).toEqual({ x: 25, y: -3 })
    press('ArrowRight', { shiftKey: true })
    press('ArrowDown', { shiftKey: true })
    expect(place()).toEqual({ x: 50, y: 0 })
    press('ArrowLeft', { shiftKey: true })
    press('ArrowUp', { shiftKey: true })
    expect(place()).toEqual({ x: 25, y: -40 })
  })

  it('respects switched-off selection, dragging and panning', () => {
    const { list, press, rows, selections, onViewportChange } = mount({
      policy: { selection: false, drag: false, pan: false }
    })
    const help = document.getElementById(
      list.getAttribute('aria-describedby')!
    )!
    expect(help.textContent).toBe(
      'Use the arrow keys to move through nodes and edges.'
    )
    expect(rows()[0]!.hasAttribute('aria-selected')).toBe(false)
    list.focus()
    const before = engine!.snapshot().version
    press(' ')
    press('ArrowRight', { shiftKey: true })
    press('ArrowDown')
    press('ArrowDown')
    expect(selections).toEqual([])
    expect(engine!.snapshot().version).toBe(before)
    expect(onViewportChange).not.toHaveBeenCalled()
  })

  it('follows graph changes and keeps the focused item', () => {
    const { list, press, active, rows } = mount()
    list.focus()
    press('ArrowDown')
    engine!.loadGraph({
      nodes: [
        { id: 'new', label: 'New', position: { x: 1, y: 1 } },
        ...services.nodes
      ],
      edges: []
    })
    settle()
    expect(rows()).toHaveLength(4)
    expect(active()).toBe('Orders')
    engine!.loadGraph({ nodes: [services.nodes[0]!], edges: [] })
    settle()
    expect(active()).toBe('Gateway')
    expect(engine!.getInteractionState().focusedNodeId).toBe('gateway')
  })

  it('leaves the document alone when only positions change', async () => {
    const { list } = mount()
    const changes: MutationRecord[] = []
    const observer = new MutationObserver((records) => changes.push(...records))
    observer.observe(list, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true
    })
    engine!.updateNodePosition('gateway', { x: 40, y: 40 })
    settle()
    await Promise.resolve()
    expect(changes).toEqual([])
    observer.disconnect()
  })

  it('keeps at most 100 rows for a large graph', () => {
    const { list, press, active, rows } = mount({
      graph: {
        nodes: Array.from({ length: 5000 }, (_, index) => ({
          id: index,
          position: { x: index, y: 0 }
        })),
        edges: [{ id: 'last', source: 0, target: 4999 }]
      }
    })
    list.focus()
    expect(rows()).toHaveLength(100)
    expect(rows()[0]!.getAttribute('aria-setsize')).toBe('5001')
    for (let count = 0; count < 12; count++) press('PageDown')
    expect(active()).toBe('120')
    expect(rows()).toHaveLength(100)
    press('End')
    expect(active()).toBe('0 → 4999')
    expect(rows()).toHaveLength(100)
    press('Home')
    expect(active()).toBe('0')
  })

  it('uses the texts of the app and accepts new ones', () => {
    const { list, rows, handle } = mount({
      options: {
        label: 'Dienste',
        instructions: '',
        itemLabel: (item) =>
          item.type === 'node'
            ? `Dienst ${item.node.id}`
            : `von ${item.source!.id} nach ${item.target!.id}`
      }
    })
    expect(list.getAttribute('aria-label')).toBe('Dienste')
    expect(list.hasAttribute('aria-describedby')).toBe(false)
    expect(rows()[3]!.textContent).toBe('von gateway nach orders')
    handle.update({ label: 'Services' })
    expect(list.getAttribute('aria-label')).toBe('Services')
    expect(rows()[3]!.textContent).toBe('Gateway → Orders')
  })

  it('is no tab stop without items and leaves with the engine', () => {
    const { list, surface } = mount({ graph: { nodes: [], edges: [] } })
    expect(list.tabIndex).toBe(-1)
    expect(list.hidden).toBe(true)
    engine!.destroy()
    engine = undefined
    settle()
    expect(surface.children).toHaveLength(0)
  })
})

/** Draws the pending frame and lets the list refresh. */
function settle() {
  engine?.render()
  vi.advanceTimersByTime(500)
}

function mount({
  graph = services,
  policy,
  options
}: {
  graph?: RawGraph
  policy?: GraphInputPolicy
  options?: GraphItemListOptions
} = {}) {
  const surface = document.createElement('div')
  document.body.append(surface)
  const renderer = {
    mount: vi.fn(),
    unmount: vi.fn(),
    render: vi.fn(),
    resize: vi.fn(),
    pick: vi.fn(() => null),
    destroy: vi.fn()
  } as unknown as GraphRenderer
  const current = createGraphEngine({
    graph,
    renderer,
    viewport: {
      width: 800,
      height: 600,
      center: { x: 0, y: 0 },
      zoom: 1,
      minZoom: 0.1,
      maxZoom: 4
    },
    resizeObserverFactory: null
  })
  engine = current
  current.mount(surface)
  const selections: SelectionState[] = []
  const onViewportChange = vi.fn()
  const handle = attachGraphItemList(
    surface,
    current,
    {
      policy: () => policy ?? {},
      onSelectionChange(selection) {
        selections.push(selection)
        current.setInteractionState({
          ...current.getInteractionState(),
          ...selection
        })
      },
      onViewportChange
    },
    options
  )
  const list = surface.querySelector<HTMLElement>('[role="listbox"]')!
  const rows = () => [...list.querySelectorAll<HTMLElement>('[role="option"]')]
  return {
    surface,
    list,
    rows,
    handle,
    selections,
    onViewportChange,
    active: () =>
      document.getElementById(list.getAttribute('aria-activedescendant')!)
        ?.textContent,
    selected: () =>
      rows()
        .filter((row) => row.getAttribute('aria-selected') === 'true')
        .map((row) => row.textContent),
    press(key: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...init
      })
      list.dispatchEvent(event)
      return event
    }
  }
}
