// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList,
  type GraphDomInputOptions
} from '@graphspotlight/interactions'
import {
  createViewport,
  type GraphRenderer,
  type PickResult
} from '@graphspotlight/renderer'
import { loadGraphHoverDetails } from '@graphspotlight/interactions/internal'

// Tooltips and highlights load on demand. See on-demand-features.test.ts.
beforeAll(loadGraphHoverDetails)

let surface: HTMLDivElement
beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame'
    ]
  })
  surface = document.body.appendChild(document.createElement('div'))
})
afterEach(() => {
  vi.useRealTimers()
  surface.remove()
})

function attach(options: GraphDomInputOptions) {
  const engine = createGraphEngine({
    renderer: {
      mount: () => undefined,
      render: () => undefined,
      resize: () => undefined,
      unmount: () => undefined,
      pick: () => null,
      destroy: () => undefined
    } as unknown as GraphRenderer,
    graph: {
      nodes: [
        { id: 'a', label: 'Alpha', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 50, y: 0 } },
        { id: 'c', position: { x: 100, y: 0 } }
      ],
      edges: [
        { id: 'ab', source: 'a', target: 'b', label: 'calls' },
        { id: 'bc', source: 'b', target: 'c', directed: false }
      ]
    },
    viewport: createViewport({ width: 400, height: 300 })
  })
  const point = { x: 10, y: 20 }
  let target: PickResult | null = null
  vi.spyOn(engine, 'pick').mockImplementation(() => target as never)
  const renderer = { pick: () => target } as unknown as GraphRenderer
  const input = attachGraphInput(surface, engine, renderer, options)
  const pointer = (type: string) =>
    surface.dispatchEvent(
      new PointerEvent(type, {
        clientX: point.x,
        clientY: point.y,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        bubbles: true
      })
    )
  /** Puts an item under the pointer without moving the pointer. */
  const aim = (id: string | null) => {
    const { nodes, edges } = engine.viewSnapshot()
    const node = nodes.find((entry) => entry.id === id)
    const edge = edges.find((entry) => entry.id === id)
    const at = { screenPoint: point, worldPoint: point }
    target = (node
      ? { type: 'node', nodeId: node.id, nodeKey: node.key, node, ...at }
      : edge
        ? {
            type: 'edge',
            edgeId: edge.id,
            edgeKey: edge.key,
            edge: { ...edge, sourceId: edge.source, targetId: edge.target },
            ...at
          }
        : { type: 'canvas', ...at }) as unknown as PickResult
  }
  return {
    engine,
    input,
    pointer,
    aim,
    hover(id: string | null) {
      aim(id)
      pointer('pointermove')
    }
  }
}
const tooltip = () => surface.querySelector<HTMLElement>('[role=tooltip]')

it('describes nodes and edges after a short delay', () => {
  const { hover, input } = attach({ tooltip: true })
  hover('a')
  expect(tooltip()).toBeNull()
  vi.advanceTimersByTime(250)
  expect(tooltip()?.textContent).toBe('Alpha')
  hover('ab')
  expect(tooltip()?.textContent).toBe('calls\nAlpha → b')
  hover('bc')
  expect(tooltip()?.textContent).toBe('b – c')
  hover(null)
  vi.advanceTimersByTime(350)
  expect(tooltip()).toBeNull()
  hover('b')
  vi.advanceTimersByTime(250)
  expect(tooltip()?.textContent).toBe('b')
  input()
  expect(tooltip()).toBeNull()
})

it('hides the tooltip on Escape, press and camera movement', () => {
  const { hover, pointer, input } = attach({ tooltip: true })
  const show = () => {
    hover(null)
    hover('a')
    vi.advanceTimersByTime(250)
    expect(tooltip()).not.toBeNull()
  }
  show()
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(tooltip()).toBeNull()
  show()
  input.controller.wheel({ x: 10, y: 20 }, 20, false)
  expect(tooltip()).toBeNull()
  show()
  pointer('pointerdown')
  expect(tooltip()).toBeNull()
  input()
})

it('stays open while the pointer is on it or on its way there', () => {
  const { engine, hover, pointer, input } = attach({ tooltip: true })
  const over = (element: Element) =>
    element.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
  const show = () => {
    hover('a')
    vi.advanceTimersByTime(250)
    // happy-dom has no layout, so put the tooltip next to the pointer.
    tooltip()!.getBoundingClientRect = () => new DOMRect(22, 32, 80, 30)
  }
  show()
  // The gap and an edge lie between the node and its tooltip.
  hover(null)
  vi.advanceTimersByTime(100)
  hover('ab')
  vi.advanceTimersByTime(100)
  expect(tooltip()?.textContent).toBe('Alpha')
  over(tooltip()!)
  vi.advanceTimersByTime(5000)
  expect(tooltip()?.textContent).toBe('Alpha')
  // Its text can be selected with the mouse, and the camera still zooms.
  expect(tooltip()!.style.pointerEvents).toBe('auto')
  tooltip()!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  expect(tooltip()).not.toBeNull()

  over(surface)
  vi.advanceTimersByTime(350)
  expect(tooltip()?.textContent).toBe('calls\nAlpha → b')
  hover(null)
  vi.advanceTimersByTime(350)
  expect(tooltip()).toBeNull()

  show()
  hover(null)
  over(tooltip()!)
  pointer('pointerleave')
  vi.advanceTimersByTime(350)
  expect(tooltip()).toBeNull()

  show()
  hover(null)
  over(tooltip()!)
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(tooltip()).toBeNull()

  engine.mount(surface)
  hover(null)
  show()
  hover(null)
  over(tooltip()!)
  engine.store.removeNode('a')
  vi.advanceTimersByTime(100)
  expect(tooltip()).toBeNull()
  input()
  engine.destroy()
})

it('uses custom content as text, elements or nothing', () => {
  const { hover, input } = attach({
    tooltip: (item) => {
      if (item.type === 'edge:tooltip') return null
      if (item.nodeId === 'a') return '<b>plain</b>'
      const element = document.createElement('em')
      element.textContent = String(item.nodeId)
      return element
    }
  })
  hover('a')
  vi.advanceTimersByTime(250)
  expect(tooltip()?.textContent).toBe('<b>plain</b>')
  hover('b')
  expect(tooltip()?.firstElementChild?.tagName).toBe('EM')
  hover('ab')
  expect(tooltip()).toBeNull()
  input()
})

it('highlights neighbors and restores the highlight of the app', () => {
  const { engine, hover, input } = attach({ highlightNeighbors: true })
  const ids = () => engine.getInteractionState().highlightedNodeIds
  engine.setInteractionState({ highlightedNodeIds: ['c'] })
  hover('a')
  expect(ids()).toEqual(['a', 'b'])
  hover('b')
  expect([...ids()].sort()).toEqual(['a', 'b', 'c'])
  // Other state changes do not make the highlight permanent.
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: ['a']
  })
  hover(null)
  expect(ids()).toEqual(['c'])
  expect(engine.getInteractionState().selectedNodeIds).toEqual(['a'])

  hover('a')
  engine.setInteractionState({
    ...engine.getInteractionState(),
    highlightedNodeIds: ['b']
  })
  hover(null)
  expect(ids()).toEqual(['b'])
  input()
})

it('pans or leaves the wheel to the page', () => {
  let wheelAction: 'zoom' | 'pan' | 'page' = 'pan'
  const { engine, input } = attach({ policy: () => ({ wheelAction }) })
  const wheel = (init: WheelEventInit) => {
    const before = engine.getViewport()
    const event = new WheelEvent('wheel', { cancelable: true, ...init })
    // happy-dom drops modifier keys and positions of wheel events.
    for (const key of ['ctrlKey', 'metaKey'] as const)
      Object.defineProperty(event, key, { value: init[key] ?? false })
    for (const key of ['clientX', 'clientY'] as const)
      Object.defineProperty(event, key, { value: 10 })
    surface.dispatchEvent(event)
    const after = engine.getViewport()
    return {
      x: after.center.x - before.center.x,
      y: after.center.y - before.center.y,
      zoomed: after.zoom !== before.zoom,
      page: !event.defaultPrevented
    }
  }
  const still = { x: 0, y: 0, zoomed: false }
  expect(wheel({ deltaX: 30, deltaY: 10 })).toEqual({
    x: 30,
    y: 10,
    zoomed: false,
    page: false
  })
  expect(wheel({ deltaY: 1, deltaMode: 1 })).toMatchObject({ y: 16 })
  expect(wheel({ deltaY: 10, ctrlKey: true })).toMatchObject({ zoomed: true })
  expect(wheel({ deltaY: 10, metaKey: true })).toMatchObject({ zoomed: true })
  wheelAction = 'page'
  expect(wheel({ deltaY: 10 })).toEqual({ ...still, page: true })
  expect(wheel({ deltaY: 10, ctrlKey: true })).toMatchObject({
    zoomed: true,
    page: false
  })
  wheelAction = 'zoom'
  expect(wheel({ deltaY: 10 })).toMatchObject({ zoomed: true, page: false })
  wheelAction = 'sideways' as 'zoom'
  expect(() => input.controller.wheel({ x: 0, y: 0 }, 1, false)).toThrow(
    TypeError
  )
  wheelAction = 'zoom'
  input()
})

it('gives an item focused in the item list the same feedback', () => {
  const { engine, hover } = attach({
    highlightNeighbors: true,
    tooltip: true,
    cursorFeedback: true
  })
  engine.mount(surface)
  const list = attachGraphItemList(surface, engine, {
    onSelectionChange: () => undefined
  })
  const element = surface.querySelector<HTMLElement>('[role=listbox]')!
  const settle = () => vi.advanceTimersByTime(300)
  const press = (key: string) => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    settle()
  }
  engine.setInteractionState({
    ...engine.getInteractionState(),
    focusedNodeId: 'b'
  })
  settle()
  expect(tooltip()).toBeNull()

  element.focus()
  settle()
  expect(tooltip()?.textContent).toBe('b')
  expect(engine.getInteractionState().highlightedNodeIds).toEqual(
    expect.arrayContaining(['a', 'b', 'c'])
  )
  expect(surface.style.cursor).toBe('')

  press('ArrowLeft')
  expect(tooltip()?.textContent).toBe('Alpha')
  const place = tooltip()!.style.transform
  engine.updateNodePosition('a', { x: 40, y: 40 })
  settle()
  expect(tooltip()?.textContent).toBe('Alpha')
  expect(tooltip()!.style.transform).not.toBe(place)

  hover('c')
  settle()
  expect(tooltip()?.textContent).toBe('c')
  // A resting mouse does not block the keyboard.
  press('ArrowRight')
  expect(tooltip()?.textContent).toBe('b')
  press('ArrowLeft')
  hover(null)
  settle()
  expect(tooltip()?.textContent).toBe('Alpha')

  press('Escape')
  expect(tooltip()).toBeNull()
  press('ArrowRight')
  expect(tooltip()?.textContent).toBe('b')
  element.blur()
  settle()
  expect(tooltip()).toBeNull()
  expect(engine.getInteractionState().highlightedNodeIds).toEqual([])
  list()
  engine.destroy()
})

it('keeps the neighbors of the selected node highlighted on request', () => {
  const options = {
    highlightNeighbors: true,
    highlightNeighborsOn: 'both' as 'both' | 'selection'
  }
  const { engine, hover, input } = attach(options)
  engine.mount(surface)
  const settle = () => void vi.runAllTimers()
  const select = (...selectedNodeIds: string[]) => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds
    })
    settle()
  }
  const highlighted = () =>
    [...engine.getInteractionState().highlightedNodeIds].sort()

  select('a')
  expect(highlighted()).toEqual(['a', 'b'])
  hover('c')
  expect(highlighted()).toEqual(['b', 'c'])
  hover(null)
  expect(highlighted()).toEqual(['a', 'b'])

  options.highlightNeighborsOn = 'selection'
  hover('c')
  expect(highlighted()).toEqual(['a', 'b'])
  select('a', 'c')
  expect(highlighted()).toEqual(['a', 'b', 'c'])

  // Neighbors that a filter hides are left out.
  engine.setViewFilters([
    { id: 'f', kind: 'node-filter', predicate: ({ id }) => id !== 'b' }
  ])
  settle()
  expect(highlighted()).toEqual(['a', 'c'])

  select()
  expect(highlighted()).toEqual([])
  input()
  engine.destroy()
})

it('decides the hover again when the graph has moved under a resting mouse', () => {
  const changes: unknown[] = []
  const { engine, hover, aim, pointer, input } = attach({
    onHoverChange: (pick) =>
      changes.push(pick?.type === 'node' ? pick.nodeId : null)
  })
  engine.mount(surface)
  const hovered = () => engine.getInteractionState().hoveredNodeId
  const move = (x: number) => {
    engine.updateNodePosition('c', { x, y: 0 })
    vi.advanceTimersByTime(20)
  }
  hover('a')
  const picks = vi.mocked(engine.pick)
  picks.mockClear()
  aim('b')
  for (let x = 0; x < 5; x++) move(x)
  // Not with every frame.
  expect(picks).not.toHaveBeenCalled()
  expect(hovered()).toBe('a')
  vi.advanceTimersByTime(100)
  expect(picks).toHaveBeenCalledTimes(1)
  expect(hovered()).toBe('b')
  expect(changes).toEqual(['a', 'b'])

  // What the app hovers stays.
  engine.setInteractionState({
    ...engine.getInteractionState(),
    hoveredNodeId: 'c'
  })
  move(10)
  vi.advanceTimersByTime(200)
  expect(hovered()).toBe('c')

  // A pointer that has left hovers nothing.
  pointer('pointerleave')
  aim('a')
  move(20)
  vi.advanceTimersByTime(200)
  expect(hovered()).toBe(null)
  input()
  engine.destroy()
})

it('updates the hover in a graph that never stands still', () => {
  const { engine, hover, aim, input } = attach({})
  engine.mount(surface)
  const clock = vi.spyOn(Date, 'now')
  let now = 1000
  clock.mockImplementation(() => now)
  hover('a')
  aim('b')
  for (let step = 0; step < 60; step++) {
    engine.updateNodePosition('c', { x: step, y: 0 })
    vi.advanceTimersByTime(20)
    now += 20
  }
  clock.mockRestore()
  expect(engine.getInteractionState().hoveredNodeId).toBe('b')
  input()
  engine.destroy()
})

it('leaves the focus of the keyboard alone when the graph moves', () => {
  const { engine, hover, aim, input } = attach({})
  engine.mount(surface)
  const list = attachGraphItemList(surface, engine, {})
  hover('a')
  surface.querySelector<HTMLElement>('[role=listbox]')!.focus()
  aim('b')
  engine.updateNodePosition('c', { x: 1, y: 0 })
  vi.advanceTimersByTime(200)
  expect(engine.getInteractionState().hoveredNodeId).toBe(null)
  list()
  input()
  engine.destroy()
})

it('opens no menu when Windows asks for it after a drag', () => {
  const onContextMenu = vi.fn(() => true)
  const { engine, aim, input } = attach({ onContextMenu })
  aim('a')
  const send = (type: string, button: number, buttons: number) => {
    const event = new PointerEvent(type, {
      button,
      buttons,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      bubbles: true,
      cancelable: true
    })
    surface.dispatchEvent(event)
    return event
  }
  send('pointerdown', 0, 1)
  send('pointermove', 2, 3)
  send('pointerup', 2, 0)
  expect(send('contextmenu', 2, 0).defaultPrevented).toBe(true)
  expect(onContextMenu).not.toHaveBeenCalled()

  send('pointerdown', 2, 2)
  send('contextmenu', 2, 2)
  expect(onContextMenu).toHaveBeenCalledOnce()
  input()
  engine.destroy()
})

it('leaves the menu of the browser alone once the graph is gone', () => {
  const { engine, aim, input } = attach({})
  aim('a')
  const send = (type: string, button: number, buttons: number) => {
    const event = new PointerEvent(type, {
      button,
      buttons,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      bubbles: true,
      cancelable: true
    })
    surface.dispatchEvent(event)
    return event
  }
  send('pointerdown', 0, 1)
  send('pointermove', 2, 3)
  input()
  expect(send('contextmenu', 2, 0).defaultPrevented).toBe(false)
  engine.destroy()
})
