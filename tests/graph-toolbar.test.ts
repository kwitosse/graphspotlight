// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphContextMenu,
  attachGraphToolbar,
  createGraphEngine,
  type GraphEngine,
  type GraphItem,
  type GraphMenuEntry,
  type GraphToolbarOptions
} from '@graphspotlight/engine'
import {
  Graph,
  GraphToolbar,
  type GraphId,
  type GraphRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const stations: RawGraph = {
  nodes: [
    { id: 'a', label: 'Harbor', position: { x: -100, y: 0 } },
    { id: 'b', label: 'Museum', position: { x: 100, y: 40 } },
    { id: 'c', label: 'Zoo', position: { x: 5000, y: 0 } }
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}
const WIDTH = 120
const HEIGHT = 40

const settle = (milliseconds = 60) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
/** The corner of an element that a transform moved. */
const at = (element: HTMLElement) =>
  /translate\((-?\d+)px, (-?\d+)px\)/
    .exec(element.style.transform)
    ?.slice(1)
    .map(Number) ?? [0, 0]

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
    (type) => (type === '2d' ? context : null) as never
  )
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(
    function (this: HTMLElement) {
      return this === host ? 800 : WIDTH
    }
  )
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(
    function (this: HTMLElement) {
      return this === host ? 600 : HEIGHT
    }
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      return this.style.transform
        ? new DOMRect(...at(this), WIDTH, HEIGHT)
        : new DOMRect(0, 0, 800, 600)
    }
  )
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

describe('attachGraphToolbar', () => {
  let engine: GraphEngine
  let element: HTMLElement
  beforeEach(() => {
    engine = createGraphEngine({
      graph: stations,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    element = document.createElement('div')
    host.append(element)
  })
  afterEach(() => engine.destroy())

  const attach = (options?: GraphToolbarOptions) =>
    attachGraphToolbar(element, engine, options)
  const select = async (nodeIds: GraphId[], edgeIds: GraphId[] = []) => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: nodeIds,
      selectedEdgeIds: edgeIds
    })
    await settle()
  }
  const isOpen = () =>
    element.style.display !== 'none' && element.style.visibility === 'visible'
  const buttons = () => Array.from(element.querySelectorAll('button'))
  const button = (name: string) =>
    buttons().find((one) => one.getAttribute('aria-label') === name)!
  const press = (
    target: Element,
    key: string,
    init: KeyboardEventInit = {}
  ) => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      composed: true,
      ...init
    })
    target.dispatchEvent(event)
    return event
  }
  const names = (items: readonly GraphItem[]) =>
    items.map((item) => (item.type === 'node' ? item.node.id : item.edge.id))
  const entry = (
    label: string,
    more: Partial<Extract<GraphMenuEntry, { onSelect: unknown }>> = {}
  ) => ({ label, onSelect: vi.fn(), ...more })

  it('belongs to everything that is selected', async () => {
    const onItemsChange = vi.fn()
    const items = vi.fn<(items: readonly GraphItem[]) => GraphMenuEntry[]>(
      () => [entry('Hide')]
    )
    const remove = attach({ items, onItemsChange })
    await settle()
    expect(isOpen()).toBe(false)
    expect(items).not.toHaveBeenCalled()

    await select(['a'])
    expect(isOpen()).toBe(true)
    expect(element.getAttribute('role')).toBe('toolbar')
    expect(element.getAttribute('aria-label')).toBe('Actions for Harbor')
    const box = engine.getItemPlace({ type: 'node', id: 'a' })!.bounds
    expect(at(element)).toEqual([
      Math.round((box.left + box.right - WIDTH) / 2),
      Math.round(box.top - 10 - HEIGHT)
    ])

    // Between both, above the upper one.
    await select(['b', 'a'], ['ab'])
    expect(names(items.mock.lastCall![0])).toEqual(['a', 'b', 'ab'])
    expect(element.getAttribute('aria-label')).toBe('Actions for 3 items')
    const [x, y] = at(element)
    expect(x).toBe(400 - WIDTH / 2)
    // Without the line around a node, which only the renderer knows.
    expect(Math.abs(y! - (box.top - 10 - HEIGHT))).toBeLessThan(2)

    // Only the edge.
    await select([], ['ab'])
    expect(isOpen()).toBe(true)
    expect(at(element)[0]).toBe(400 - WIDTH / 2)

    // Out of view, and gone.
    await select(['c'])
    expect(isOpen()).toBe(false)
    await select([])
    expect(isOpen()).toBe(false)
    expect(onItemsChange).toHaveBeenLastCalledWith([])
    remove()
    expect(element.outerHTML).toBe('<div></div>')
  })

  it('belongs to the items that the app names', async () => {
    const remove_ = entry('Remove', { shortcut: 'Delete' })
    const toolbar = attach({
      nodeIds: ['b'],
      items: () => [remove_],
      labels: { toolbar: (items) => `${items.length} Element` }
    })
    await settle()
    expect(isOpen()).toBe(true)
    expect(element.getAttribute('aria-label')).toBe('1 Element')
    // The key belongs to what is selected, which is something else.
    await select(['a'])
    press(host, 'Delete')
    expect(remove_.onSelect).not.toHaveBeenCalled()
    toolbar.update({ nodeIds: [], items: () => [remove_] })
    expect(isOpen()).toBe(false)
  })

  it('stays away without buttons and content', async () => {
    const own = element.appendChild(document.createElement('div'))
    attach({ items: () => [] })
    await select(['a'])
    expect(isOpen()).toBe(false)
    own.textContent = 'Two selected'
    await settle()
    expect(isOpen()).toBe(true)
    own.textContent = ''
    await settle()
    expect(isOpen()).toBe(false)
  })

  it('keeps its buttons while entries change', async () => {
    let pinned = false
    attach({
      items: () => [
        entry('Pin', {
          icon: 'M0 0h24v24z',
          checked: pinned,
          onSelect: () => (pinned = !pinned)
        }),
        entry('Off', { disabled: true, description: 'Not now' })
      ]
    })
    await select(['a'])
    const pin = button('Pin')
    expect(pin.getAttribute('aria-pressed')).toBe('false')
    expect(pin.querySelector('svg')).not.toBeNull()
    pin.focus()
    pin.click()
    await settle()
    expect(button('Pin')).toBe(pin)
    expect(pin.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(pin)
    expect(button('Off').getAttribute('aria-disabled')).toBe('true')
    expect(button('Off').getAttribute('aria-description')).toBe('Not now')
  })

  it('does not run a disabled button', async () => {
    const off = entry('Off', { disabled: true, shortcut: 'o' })
    attach({ items: () => [off] })
    await select(['a'])
    button('Off').click()
    press(host, 'o')
    expect(off.onSelect).not.toHaveBeenCalled()
  })

  it('is reachable by keyboard and gives the focus back', async () => {
    const all = [entry('One'), 'separator' as const, entry('Two'), entry('Six')]
    attach({ items: () => all })
    await select(['a'])
    expect(buttons().map(({ tabIndex }) => tabIndex)).toEqual([0, -1, -1])
    host.focus()
    expect(press(host, 'F10', { altKey: true }).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(button('One'))
    const reachedGraph = vi.fn()
    host.addEventListener('keydown', reachedGraph)
    press(button('One'), 'ArrowRight')
    expect(document.activeElement).toBe(button('Two'))
    expect(buttons().map(({ tabIndex }) => tabIndex)).toEqual([-1, 0, -1])
    press(button('Two'), 'End')
    press(button('Six'), 'ArrowRight')
    expect(document.activeElement).toBe(button('One'))
    press(button('One'), 'ArrowLeft')
    expect(document.activeElement).toBe(button('Six'))
    // The graph would move with the arrow keys.
    expect(reachedGraph).not.toHaveBeenCalled()
    press(button('Six'), 'Escape')
    expect(document.activeElement).toBe(host)

    // The last item goes away while a button has the focus.
    button('Two').focus()
    await select([])
    expect(document.activeElement).toBe(host)
  })

  it('runs a shortcut once, also next to a menu with the same entries', async () => {
    const remove = entry('Remove', { shortcut: 'Delete' })
    attachGraphContextMenu(engine, { items: () => [remove] })
    attach({ items: () => [remove] })
    await select(['a', 'b'])
    host.focus()
    press(host, 'Delete')
    expect(remove.onSelect).toHaveBeenCalledTimes(1)
    button('Remove').focus()
    press(button('Remove'), 'Delete')
    expect(remove.onSelect).toHaveBeenCalledTimes(2)
  })

  it('opens a menu that can load its entries', async () => {
    const chosen = entry('Ada')
    attach({
      items: () => [{ label: 'Assign', items: () => Promise.resolve([chosen]) }]
    })
    await select(['a'])
    const assign = button('Assign')
    expect(assign.getAttribute('aria-haspopup')).toBe('menu')
    assign.focus()
    press(assign, 'ArrowDown')
    expect(assign.getAttribute('aria-expanded')).toBe('true')
    await settle()
    const row = host.querySelector<HTMLElement>('[role="menuitem"]')!
    expect(row.textContent).toBe('Ada')
    row.click()
    await settle()
    expect(chosen.onSelect).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[role="menu"]')).toBeNull()
    expect(document.activeElement).toBe(assign)

    // A moved camera closes it, and so does another selection.
    assign.click()
    engine.setViewport({ center: { x: 5, y: 0 } })
    await settle()
    expect(assign.getAttribute('aria-expanded')).toBe('false')
  })

  it('reports entries that fail and leaves the graph alone', async () => {
    const onError = vi.fn()
    attach({
      onError,
      items() {
        throw new Error('No')
      }
    })
    await select(['a'])
    expect(onError).toHaveBeenCalledWith(new Error('No'))
    expect(isOpen()).toBe(false)
  })

  it('lets the pointer through while someone drags in the graph', async () => {
    const items = vi.fn(() => [entry('Hide')])
    attach({ items })
    await select(['a'])
    host.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(element.style.pointerEvents).toBe('none')
    const calls = items.mock.calls.length
    const [x, y] = at(element)
    engine.updateNodePosition('a', { x: -80, y: 10 })
    await settle()
    expect(at(element)).toEqual([x! + 20, y! + 10])
    expect(items.mock.calls.length).toBe(calls)
    window.dispatchEvent(new PointerEvent('pointerup'))
    expect(element.style.pointerEvents).toBe('auto')
  })

  it('cleans up icons that it draws with a function', async () => {
    const end = vi.fn()
    const icon = vi.fn(() => end)
    const remove = attach({ items: () => [entry('Own', { icon })] })
    await select(['a'])
    await select(['b'])
    expect(icon).toHaveBeenCalledTimes(1)
    remove()
    expect(end).toHaveBeenCalledTimes(1)
  })
})

describe('in React', () => {
  it('draws icons and content for the selection', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const errors = vi.spyOn(console, 'error')
    const root = createRoot(host)
    const view = React.createRef<GraphRef>()
    const Lock = ({ open }: { open: boolean }) =>
      React.createElement('i', { 'data-open': String(open) })
    const drawn = vi.fn()
    const App = () => {
      drawn()
      const [open, setOpen] = React.useState(true)
      return React.createElement(
        Graph,
        { graph: stations, ref: view, style: { width: 800, height: 600 } },
        React.createElement(GraphToolbar, {
          className: 'tools',
          items: () => [
            {
              label: 'Lock',
              icon: React.createElement(Lock, { open }),
              onSelect: () => setOpen(!open)
            }
          ],
          children: (items) => `${items.length} selected`
        })
      )
    }
    await act(async () => {
      root.render(React.createElement(App))
      await settle()
    })
    const toolbar = host.querySelector<HTMLElement>('.tools [role="toolbar"]')!
    expect(toolbar.style.display).toBe('none')
    await act(async () => {
      view
        .current!.getEngine()
        .setInteractionState({ selectedNodeIds: ['a', 'b'] })
      await settle()
    })
    expect(toolbar.textContent).toContain('2 selected')
    const button = toolbar.querySelector('button')!
    expect(button.querySelector('i')!.dataset.open).toBe('true')
    await act(async () => {
      button.click()
      await settle()
    })
    expect(toolbar.querySelector('button')).toBe(button)
    expect(button.querySelectorAll('i')).toHaveLength(1)
    expect(button.querySelector('i')!.dataset.open).toBe('false')
    expect(drawn.mock.calls.length).toBeLessThan(6)
    await act(async () => root.unmount())
    expect(errors).not.toHaveBeenCalled()
  })
})
