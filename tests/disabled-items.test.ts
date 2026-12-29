// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { attachDisabledItems, createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphItemList,
  createGraphInputController
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const viewport = {
  width: 600,
  height: 400,
  center: { x: 0, y: 0 },
  zoom: 1,
  minZoom: 0.1,
  maxZoom: 4
}
/** Three rooms in a row, with 200 between them. */
const createHotel = () => {
  // Measures text, and paints nowhere.
  const context = new Proxy({} as Record<string, unknown>, {
    get: (values, name: string) =>
      name === 'measureText'
        ? (text: string) => ({ width: text.length * 7 })
        : (values[name] ?? (() => undefined)),
    set: (values, name: string, value) => {
      values[name] = value
      return true
    }
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as never
  )
  const surface = document.createElement('div')
  // A browser measures the surface and places the pointer by its corner.
  surface.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'
  document.body.append(surface)
  const renderer = new CanvasGraphRenderer<{ isFree: boolean }>()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 1, label: 'Lobby', position: { x: -200, y: 0 } },
        { id: 2, label: 'Cellar', position: { x: 0, y: 0 } },
        { id: 3, label: 'Roof', position: { x: 200, y: 0 } }
      ].map((node, index) => ({ ...node, data: { isFree: index !== 1 } })),
      edges: [
        { id: 'down', source: 1, target: 2 },
        { id: 'up', source: 2, target: 3 },
        { id: 'lift', source: 1, target: 3, label: 'Lift' }
      ]
    },
    renderer,
    viewport
  })
  engine.mount(surface)
  engine.render()
  return { engine, renderer, surface }
}
const at = (x: number, y = 0) => ({ x: x + 300, y: y + 200 })
/** The list for the keyboard follows a moment later. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 250))
const names = (surface: HTMLElement) =>
  [...surface.querySelectorAll('[role=option]')].map((row) => row.textContent)

describe('disabled items', () => {
  it('passes them over with the pointer and brings them back', () => {
    const { engine } = createHotel()
    const isBusy = (node: { data?: { isFree: boolean } }) => !node.data?.isFree
    expect(engine.pick(at(0))).toMatchObject({ type: 'node' })
    const disabled = attachDisabledItems(engine, { node: isBusy })
    // The lift runs under the cellar and is free.
    const under = engine.pick(at(0))
    expect(under?.type === 'node').toBe(false)
    expect(engine.pickAll(at(0)).some((item) => item.type === 'node')).toBe(
      false
    )
    expect(engine.pick(at(200))).toMatchObject({ node: { id: 3 } })
    disabled.update({ node: ({ id }) => id === 3 })
    expect(engine.pick(at(0))).toMatchObject({ node: { id: 2 } })
    expect(engine.pick(at(200))?.type).not.toBe('node')
    disabled()
    expect(engine.pick(at(200))).toMatchObject({ node: { id: 3 } })
    // A cleanup that comes late leaves a newer set alone.
    const newer = attachDisabledItems(engine, { node: isBusy })
    disabled()
    expect(engine.pick(at(0))?.type).not.toBe('node')
    newer()
    engine.destroy()
  })

  it('takes them and their edges out of the list for the keyboard', async () => {
    const { engine, surface } = createHotel()
    const list = attachGraphItemList(surface, engine, {
      onSelectionChange: () => {}
    })
    expect(names(surface)).toHaveLength(6)
    const disabled = attachDisabledItems(engine, {
      node: ({ id }) => id === 2,
      fade: false
    })
    await settled()
    expect(names(surface)).toEqual(['Lobby', 'Roof', 'Lift, Lobby → Roof'])
    disabled.update({ node: undefined, edge: ({ id }) => id !== 'up' })
    await settled()
    expect(names(surface).at(-1)).toBe('Cellar → Roof')
    // New data counts at once.
    engine.loadGraph({ nodes: [{ id: 9, label: 'Garden' }], edges: [] })
    await settled()
    expect(names(surface)).toEqual(['Garden'])
    disabled()
    list()
    engine.destroy()
  })

  it('leaves them out of a frame selection', async () => {
    const { engine, renderer } = createHotel()
    const onSelectionChange = vi.fn()
    attachDisabledItems(engine, { node: ({ id }) => id === 2 })
    const input = createGraphInputController(engine, renderer, {
      policy: {
        regionSelection: { shape: 'rectangle', edges: 'both-endpoints' }
      },
      onSelectionChange
    })
    const point = (x: number, y: number) => ({
      pointerId: 1,
      pointerType: 'mouse' as const,
      point: { x, y },
      button: 0,
      shiftKey: true
    })
    const drag = () => {
      input.pointerDown(point(20, 20))
      input.pointerMove(point(580, 380))
      input.pointerUp(point(580, 380))
    }
    // The first press only loads the code for the frame.
    for (let i = 0; i < 20 && !onSelectionChange.mock.lastCall; i++) {
      drag()
      await settled()
    }
    expect(onSelectionChange.mock.calls[0][0]).toMatchObject({
      selectedNodeIds: [1, 3],
      selectedEdgeIds: ['lift']
    })
    input.dispose()
    engine.destroy()
  })

  it('fades them unless told otherwise', () => {
    const { engine, renderer } = createHotel()
    const drawn = () => {
      const render = vi.spyOn(renderer, 'render')
      engine.render()
      const { nodes, edges, interaction } = render.mock.lastCall![0]
      render.mockRestore()
      // The others keep their look: nothing counts as highlighted.
      expect(interaction.highlightedNodeIds).toEqual([])
      const isFaded = (item: { style: { opacity: number } }) =>
        item.style.opacity < 0.5
      return [...nodes, ...edges].filter(isFaded).map(({ id }) => id)
    }
    expect(drawn()).toEqual([])
    const disabled = attachDisabledItems(engine, { node: ({ id }) => id === 2 })
    expect(drawn()).toEqual([2, 'down', 'up'])
    // The app can change its own rules meanwhile.
    engine.setStyleRules({
      nodes: [{ id: 'big', appearance: { node: { radius: 9 } } }]
    })
    expect(drawn()).toEqual([2, 'down', 'up'])
    disabled.update({ node: ({ id }) => id === 2, fade: false })
    expect(drawn()).toEqual([])
    disabled.update({ edge: ({ id }) => id === 'lift' })
    expect(drawn()).toEqual(['lift'])
    disabled()
    expect(drawn()).toEqual([])
    engine.destroy()
  })

  it('can be removed after the graph', () => {
    const { engine } = createHotel()
    const disabled = attachDisabledItems(engine, { node: ({ id }) => id === 2 })
    engine.destroy()
    expect(() => {
      disabled.update({})
      disabled()
    }).not.toThrow()
  })
})
