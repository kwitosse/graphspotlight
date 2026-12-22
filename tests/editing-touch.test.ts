import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  screenToWorld,
  worldToScreen,
  type CanvasGraphLayer,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { createDiagramTools, createEdgeEditing } from '@graphspotlight/editing'

/** Both editors on one container, as a host with a touch screen installs them. */
function mount(touchHitRadius?: number) {
  const renderer = new CanvasGraphRenderer()
  const pick = vi.spyOn(renderer, 'pick')
  const addLayer = vi.spyOn(renderer, 'addLayer')
  const viewport = createViewport({ width: 600, height: 400 })
  const engine = createGraphEngine({
    renderer,
    viewport,
    theme: { node: { shape: 'square', radius: 30 } },
    graph: {
      nodes: [
        {
          id: 'a',
          position: { x: -150, y: 0 },
          attributes: { ports: [{ id: 'out', side: 'right' }] }
        },
        {
          id: 'b',
          position: { x: 150, y: 0 },
          attributes: { ports: [{ id: 'in', side: 'left' }] }
        }
      ],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          attributes: { sourcePort: 'out', targetPort: 'in' }
        }
      ]
    }
  })
  const listeners = new Map<string, Set<(event: unknown) => void>>()
  const container = {
    style: { cursor: '' },
    addEventListener(type: string, listener: (event: unknown) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(listener)
    },
    removeEventListener(type: string, listener: (event: unknown) => void) {
      listeners.get(type)?.delete(listener)
    },
    getBoundingClientRect: () => ({ left: 0, top: 0 })
  }
  const options = {
    renderer,
    container: container as unknown as HTMLElement,
    ...(touchHitRadius === undefined ? {} : { touchHitRadius })
  }
  const editing = createEdgeEditing(options)
  const tools = createDiagramTools(options)
  installGraphExtension(engine, editing)
  installGraphExtension(engine, tools)
  const context = new Proxy(
    {},
    { get: () => () => undefined, set: () => true }
  ) as never
  const paint = () => {
    engine.pick({ x: 0, y: 0 })
    const snapshot = pick.mock.lastCall![1]!
    for (const [layer] of addLayer.mock.calls)
      (layer as CanvasGraphLayer).draw(context, {
        snapshot,
        viewport,
        worldToScreen: (point) => worldToScreen(viewport, point),
        screenToWorld: (point) => screenToWorld(viewport, point),
        invalidate() {}
      })
  }
  const fire = (type: string, at: ScreenPoint, pointerType = 'touch') => {
    let stopped = false
    const event = {
      target: container,
      pointerId: 1,
      pointerType,
      isPrimary: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: at.x,
      clientY: at.y,
      preventDefault() {},
      stopImmediatePropagation: () => {
        stopped = true
      }
    }
    for (const listener of listeners.get(type) ?? []) {
      listener(event)
      if (stopped) break
    }
    return stopped
  }
  const select = (state: { nodes?: string[]; edges?: string[] }) => {
    engine.setInteractionState({
      selectedNodeIds: state.nodes ?? [],
      selectedEdgeIds: state.edges ?? []
    })
    paint()
  }
  paint()
  const port = (id: string) =>
    editing.getPortHandles().find((item) => item.portId === id)!.point
  return { engine, editing, tools, fire, select, port }
}

describe('touch reach of editing handles', () => {
  it('extends reach for touch only, and only when the host opts in', () => {
    for (const [radius, pointerType, starts] of [
      [undefined, 'touch', false],
      [22, 'mouse', false],
      [22, 'pen', false],
      [22, 'touch', true]
    ] as const) {
      const { engine, editing, fire, select, port } = mount(radius)
      select({ edges: ['ab'] })
      const end = port('in')
      const beside = { x: end.x - 12, y: end.y - 14 }
      expect(fire('pointerdown', beside, pointerType)).toBe(starts)
      expect(editing.getState()).toMatchObject(
        starts
          ? { status: 'dragging', gesture: 'reconnect', end: 'target' }
          : { status: 'idle' }
      )
      engine.destroy()
    }
  })

  it('leaves node bodies and unselected edges reachable near a port', () => {
    const { engine, editing, fire, port } = mount(22)
    const out = port('out')
    expect(fire('pointerdown', { x: out.x - 16, y: out.y })).toBe(false)
    expect(fire('pointerdown', { x: out.x + 16, y: out.y })).toBe(false)
    expect(editing.getState()).toEqual({ status: 'idle' })
    // Empty canvas beside the port starts a connection.
    expect(fire('pointerdown', { x: out.x + 8, y: out.y - 16 })).toBe(true)
    expect(editing.getState()).toMatchObject({ gesture: 'create' })
    engine.destroy()
  })

  it('gives a touch between two tools to the closer handle', () => {
    const { engine, editing, tools, fire, select, port } = mount(22)
    engine.store.updateNodePosition('b', { x: -60, y: 0 })
    select({ edges: ['ab'] })
    const middle = tools.getHandles().find((item) => item.kind === 'bend-add')!
    const end = port('in')
    expect(end.x - middle.point.x).toBeCloseTo(15, 0)
    // 12 px from the middle handle and about 19 px from the endpoint.
    expect(
      fire('pointerdown', { x: middle.point.x, y: middle.point.y - 12 })
    ).toBe(true)
    expect(editing.getState()).toEqual({ status: 'idle' })
    expect(tools.cancel()).toBe(true)
    engine.destroy()
  })

  it('adds a bend after the finger moves, not on a tap beside the handle', () => {
    const { engine, tools, fire, select } = mount(22)
    select({ edges: ['ab'] })
    const middle = tools.getHandles().find((item) => item.kind === 'bend-add')!
    const beside = { x: middle.point.x, y: middle.point.y + 16 }
    const version = engine.store.getVersion()
    fire('pointerdown', beside)
    fire('pointermove', { x: beside.x + 2, y: beside.y })
    fire('pointerup', beside)
    expect(engine.store.getVersion()).toBe(version)

    fire('pointerdown', beside)
    fire('pointermove', { x: beside.x, y: beside.y + 40 })
    fire('pointerup', { x: beside.x, y: beside.y + 40 })
    expect(engine.store.getEdge('ab')!.attributes.bends).toEqual([
      { x: 0, y: 56 }
    ])
    engine.destroy()
  })

  it('never reaches less than the pointer radius and rejects invalid values', () => {
    const { engine, editing, fire, port } = mount(0)
    const out = port('out')
    fire('pointerdown', { x: out.x + 6, y: out.y - 6 })
    expect(editing.getState()).toMatchObject({ gesture: 'create' })
    engine.destroy()
    expect(() => mount(-1)).toThrow('touchHitRadius')
    expect(() => mount(Number.NaN)).toThrow('touchHitRadius')
  })
})
