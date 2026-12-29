// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphLoading,
  attachGraphPopover,
  createGraphEngine,
  startInitialLayout,
  type GraphEngine,
  type GraphPopoverOptions
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  Graph,
  GraphLoading,
  GraphPopover,
  type GraphId,
  type GraphRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

interface Station {
  readonly line: number
}
const stations: RawGraph<Station> = {
  nodes: [
    { id: 'a', label: 'Harbor', position: { x: 0, y: 0 }, data: { line: 4 } },
    { id: 'b', label: 'Museum', position: { x: 200, y: 0 }, data: { line: 7 } }
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}
const WIDTH = 160
const HEIGHT = 60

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

describe('getItemPlace', () => {
  it.each([
    ['Canvas', () => new CanvasGraphRenderer()],
    ['WebGL', () => new WebGLGraphRenderer()]
  ])('tells where items and labels are on %s', (_name, createRenderer) => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          ...stations.nodes,
          { id: 'far', label: 'Far', position: { x: 5000, y: 0 } }
        ],
        edges: [...stations.edges]
      },
      renderer: createRenderer()
    })
    engine.mount(host)
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    engine.render()
    const { bounds, labels } = engine.getItemPlace({ type: 'node', id: 'a' })!
    expect((bounds.left + bounds.right) / 2).toBeCloseTo(400)
    expect((bounds.top + bounds.bottom) / 2).toBeCloseTo(300)
    expect(labels).toMatchObject([{ text: 'Harbor', complete: true }])
    expect(labels[0]!.bounds.top).toBeGreaterThan(300)
    const edge = engine.getItemPlace({ type: 'edge', id: 'ab' })!
    expect(edge.bounds.left).toBeCloseTo(500, -1)
    expect(edge.bounds.right).toBe(edge.bounds.left)
    expect(engine.getItemPlace({ type: 'node', id: 'far' })).toBeNull()
    expect(engine.getItemPlace({ type: 'node', id: 'none' })).toBeNull()

    // The visible part of a node that the edge of the graph cuts.
    engine.setViewport({ center: { x: 408, y: 0 }, zoom: 1 })
    engine.render()
    const cut = engine.getItemPlace({ type: 'node', id: 'a' })!
    expect(cut.bounds.left).toBe(0)
    expect(cut.labels[0]!.complete).toBe(false)
    engine.destroy()
    expect(engine.getItemPlace({ type: 'node', id: 'a' })).toBeNull()
  })
})

describe('attachGraphPopover', () => {
  let engine: GraphEngine<Station>
  let element: HTMLElement
  beforeEach(() => {
    engine = createGraphEngine({
      graph: stations,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    element = document.createElement('div')
    element.append(document.createElement('p'))
    host.append(element)
  })
  afterEach(() => engine.destroy())
  const attach = (options?: GraphPopoverOptions<Station>) =>
    attachGraphPopover(element, engine, options)
  const select = (...selectedNodeIds: GraphId[]) =>
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds
    })
  const isOpen = () =>
    element.style.display !== 'none' && element.style.visibility === 'visible'
  const closeButton = () => element.querySelector('button')!
  const boxOf = (id: string) =>
    engine.getItemPlace({ type: 'node', id })!.bounds

  it('opens at the selected item with its name and data', async () => {
    const onItemChange = vi.fn()
    const remove = attach({ onItemChange })
    await settle()
    expect(isOpen()).toBe(false)
    select('a')
    await settle()
    expect(isOpen()).toBe(true)
    expect(element.getAttribute('aria-label')).toBe('Harbor')
    expect(element.querySelector('dl')!.textContent).toBe('Line4')
    expect(onItemChange.mock.lastCall![0]).toMatchObject({
      type: 'node',
      node: { id: 'a' }
    })
    // Centered above the node.
    expect(at(element)).toEqual([
      400 - WIDTH / 2,
      Math.round(boxOf('a').top - 10 - HEIGHT)
    ])
    select('a', 'b')
    await settle()
    expect(isOpen()).toBe(false)
    expect(onItemChange).toHaveBeenLastCalledWith(null)
    remove()
    expect(element.outerHTML).toBe('<div><p></p></div>')
  })

  it('follows the camera and the node, and hides while its item is away', async () => {
    attach({ nodeId: 'a' })
    await settle()
    const [x, y] = at(element)
    engine.setViewport({ center: { x: -50, y: 20 } })
    await settle()
    expect(at(element)).toEqual([x! + 50, y! - 20])
    engine.updateNodePosition('a', { x: 30, y: 10 })
    await settle()
    expect(at(element)).toEqual([x! + 80, y! - 10])
    engine.setViewport({ center: { x: 3000, y: 0 } })
    await settle()
    expect(isOpen()).toBe(false)
    engine.setViewport({ center: { x: 0, y: 0 } })
    await settle()
    expect(isOpen()).toBe(true)
    // It stays while a person types in it.
    closeButton().focus()
    engine.setViewport({ center: { x: 3000, y: 0 } })
    await settle()
    expect(isOpen()).toBe(true)
    expect(document.activeElement).toBe(closeButton())
  })

  it('takes another side without room, and stays inside the graph', async () => {
    const popover = attach({ nodeId: 'a' })
    // The node is at the top, so its name decides how far down it goes.
    engine.setViewport({ center: { x: 0, y: 260 } })
    await settle()
    const { labels } = engine.getItemPlace({ type: 'node', id: 'a' })!
    expect(at(element)[1]).toBe(Math.round(labels[0]!.bounds.bottom + 10))
    popover.update({ nodeId: 'a', side: 'left' })
    expect(at(element)[0]! + WIDTH).toBeLessThan(boxOf('a').left)
    engine.setViewport({ center: { x: 380, y: 0 } })
    await settle()
    expect(at(element)[0]).toBeGreaterThan(boxOf('a').right)
    popover.update({ nodeId: 'a', side: 'top' })
    expect(at(element)[0]).toBe(8)
  })

  it('closes with its button and Escape', async () => {
    const onClose = vi.fn()
    const popover = attach({ onClose, labels: { close: 'Schließen' } })
    select('a')
    await settle()
    expect(closeButton().getAttribute('aria-label')).toBe('Schließen')
    closeButton().focus()
    closeButton().click()
    await settle()
    expect(engine.getInteractionState().selectedNodeIds).toEqual([])
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(host)
    expect(onClose).toHaveBeenCalledTimes(1)

    // The options still name the node, so it waits for another one.
    popover.update({ nodeId: 'a', onClose })
    expect(isOpen()).toBe(true)
    const escape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true
    })
    closeButton().dispatchEvent(escape)
    expect(escape.defaultPrevented).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(2)
    popover.update({ nodeId: 'a', onClose })
    expect(isOpen()).toBe(false)
    popover.update({ nodeId: null, onClose })
    popover.update({ nodeId: 'a', onClose })
    expect(isOpen()).toBe(true)
  })

  it('belongs to an edge, without its own header and fields', async () => {
    const popover = attach({ edgeId: 'ab', header: false, fields: false })
    await settle()
    expect(isOpen()).toBe(true)
    expect(element.getAttribute('aria-label')).toBe('Harbor → Museum')
    const [header, fields] = Array.from(element.children) as HTMLElement[]
    expect(header!.style.display).toBe('none')
    expect(fields!.style.display).toBe('none')
    popover.update({ edgeId: null })
    expect(isOpen()).toBe(false)
    popover.update({ nodeId: 'a' })
    engine.store.removeNode('a')
    await settle()
    expect(isOpen()).toBe(false)
  })
})

describe('attachGraphLoading', () => {
  const unplaced = {
    nodes: ['a', 'b', 'c'].map((id) => ({ id })),
    edges: []
  }
  const slowLayout = () => {
    let finish!: () => void
    const done = new Promise<void>((resolve) => (finish = resolve))
    return {
      finish,
      layout: {
        name: 'slow',
        run: async (input: {
          nodes: readonly { id: GraphId; key: string }[]
        }) => {
          await done
          return {
            positions: input.nodes.map(({ id, key }, index) => ({
              id,
              key,
              position: { x: index * 50, y: 0 }
            })),
            bounds: null
          }
        }
      }
    }
  }

  it('appears after a delay, until the nodes have their places', async () => {
    const engine = createGraphEngine({
      graph: unplaced,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
    const element = document.createElement('div')
    host.append(element)
    const loading = attachGraphLoading(element, engine, { delayMs: 40 })
    const isShown = () => element.style.visibility === 'visible'
    const { layout, finish } = slowLayout()
    const run = engine.startLayout(layout).finished
    expect(isShown()).toBe(false)
    await settle(80)
    expect(isShown()).toBe(true)
    // All nodes would lie on one point below the text.
    const canvas = host.querySelector('canvas')!
    expect(canvas.style.visibility).toBe('hidden')
    expect(element.getAttribute('role')).toBe('status')
    expect(element.textContent).toBe('Arranging the graph')
    loading.update({ labels: { loading: 'Ordne an' } })
    expect(element.textContent).toBe('Ordne an')
    finish()
    await run
    await settle(80)
    expect(isShown()).toBe(false)
    expect(canvas.style.visibility).toBe('')
    expect(element.textContent).toBe('')

    // Later layouts change a picture that is already there.
    const next = slowLayout()
    const again = engine.startLayout(next.layout).finished
    await settle(80)
    expect(isShown()).toBe(false)
    next.finish()
    await again
    loading()
    expect(element.outerHTML).toBe('<div></div>')
    engine.destroy()
  })

  it('covers the automatic layout and keeps own content', async () => {
    const engine = createGraphEngine({
      graph: unplaced,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
    const element = document.createElement('div')
    element.textContent = 'Please wait'
    host.append(element)
    const job = startInitialLayout(engine)!
    const loading = attachGraphLoading(element, engine, { delayMs: 0 })
    await vi.waitFor(() => expect(element.style.visibility).toBe('visible'), {
      interval: 1
    })
    expect(element.textContent).toBe('Please wait')
    await job.finished
    await settle(80)
    expect(element.style.visibility).toBe('hidden')
    loading()
    expect(element.outerHTML).toBe('<div>Please wait</div>')
    engine.destroy()
  })

  it('offers a faster layout when the chosen one takes long', async () => {
    const engine = createGraphEngine({
      graph: unplaced,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(host)
    const element = document.createElement('div')
    host.append(element)
    const loading = attachGraphLoading(element, engine, {
      delayMs: 0,
      cancelAfterMs: 50
    })
    const button = () => element.querySelector('button')
    const { layout, finish } = slowLayout()
    const run = engine.startLayout(layout).finished
    const stopped = expect(run).rejects.toThrow('cancelled')
    await settle(20)
    expect(button()).toBeNull()
    await settle(80)
    expect(button()!.textContent).toBe('Use a faster layout')
    loading.update({ cancelAfterMs: 50, labels: { cancel: 'Schneller' } })
    expect(button()!.textContent).toBe('Schneller')
    button()!.click()
    await stopped
    // The automatic layout has no button, and the slow one changes nothing.
    expect(button()).toBeNull()
    finish()
    const places = () =>
      engine.viewSnapshot().nodes.map(({ position }) => position)
    await vi.waitFor(() => expect(places()).not.toContain(null), 8_000)
    expect(places()).not.toContainEqual({ x: 50, y: 0 })

    engine.loadGraph(unplaced)
    const next = slowLayout()
    const again = engine.startLayout(next.layout).finished
    loading.update({ delayMs: 0 })
    await settle(80)
    expect(button()).toBeNull()
    next.finish()
    await again
    loading()
    engine.destroy()
  })
})

describe('tooltip beside a node', () => {
  const point = { x: 400, y: 300 }
  const setup = (tooltip: true | (() => string), label = 'Harbor') => {
    const renderer = new CanvasGraphRenderer<Station, unknown>()
    const engine = createGraphEngine<Station>({
      graph: {
        nodes: [{ id: 'a', label, position: { x: 0, y: 0 } }],
        edges: []
      },
      renderer,
      viewport: createViewport({ width: 800, height: 600 })
    })
    engine.mount(host)
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    engine.render()
    const input = attachGraphInput(host, engine, renderer, { tooltip })
    host.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: point.x,
        clientY: point.y,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        bubbles: true
      })
    )
    return {
      engine,
      end() {
        input()
        engine.destroy()
      }
    }
  }
  const tooltip = () => host.querySelector<HTMLElement>('[role=tooltip]')

  it('stays away from a name that is on screen', async () => {
    const { end } = setup(true)
    await settle(280)
    expect(tooltip()).toBeNull()
    end()
  })

  it('covers neither the node nor its name', async () => {
    const { engine, end } = setup(() => 'Line 4')
    await settle(280)
    const [x, y] = at(tooltip()!)
    const place = engine.getItemPlace({ type: 'node', id: 'a' })!
    expect(x).toBe(Math.round(place.bounds.right + 12))
    for (const { bounds } of place.labels)
      expect(
        x! >= bounds.right || y! + HEIGHT <= bounds.top || y! >= bounds.bottom
      ).toBe(true)
    end()
  })
})

describe('in React', () => {
  it('renders own content at the item that the app names', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const root = createRoot(host)
    const view = React.createRef<GraphRef<Station>>()
    const onClose = vi.fn()
    const render = (nodeId: GraphId | null | undefined) =>
      act(async () => {
        root.render(
          React.createElement(
            Graph<Station>,
            { graph: stations, ref: view, style: { width: 800, height: 600 } },
            React.createElement(GraphPopover<Station>, {
              nodeId,
              onClose,
              className: 'station',
              children: (item) =>
                item.type === 'node' && `Line ${item.node.data?.line}`
            }),
            React.createElement(GraphLoading, null)
          )
        )
        await settle()
      })
    await render('b')
    const popover = host.querySelector<HTMLElement>('.station > div')!
    expect(popover.textContent).toBe('Museum×Line 7')
    await render('a')
    expect(popover.textContent).toBe('Harbor×Line 4')
    await render(null)
    expect(popover.style.display).toBe('none')
    await render(undefined)
    await act(async () => {
      view.current!.getEngine().setInteractionState({ selectedNodeIds: ['b'] })
      await settle()
    })
    expect(popover.textContent).toBe('Museum×Line 7')
    await act(async () => root.unmount())
  })
})
