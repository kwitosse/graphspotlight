import { afterEach, describe, expect, it, vi } from 'vitest'
import { Window } from 'happy-dom'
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
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  attachNodePalette,
  bindHistoryKeys,
  createDiagramTools,
  createEdgeEditing,
  createEditHistory,
  type EdgeEditingOptions,
  type EditTransaction
} from '@graphspotlight/editing'

const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

/** Both editors on a real DOM host, with the overlay painted on request. */
function mount(options: Partial<EdgeEditingOptions> = {}) {
  const window = new Window()
  const { document } = window
  const host = document.createElement('div')
  host.tabIndex = 0
  document.body.append(host)
  host.getBoundingClientRect = () => new window.DOMRect(0, 0, 600, 400)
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
          label: 'A',
          position: { x: -150, y: 0 },
          attributes: { ports: [{ id: 'out', side: 'right' }] }
        },
        {
          id: 'b',
          position: { x: 150, y: 0 },
          attributes: { ports: [{ id: 'in', side: 'left' }] }
        }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    }
  })
  const history = createEditHistory(engine.store)
  const container = host as unknown as HTMLElement
  const edits: unknown[] = []
  const cancels: unknown[] = []
  const shared = {
    renderer,
    container,
    history,
    onEdit: (event: { kind: string }) => edits.push(event.kind),
    onCancel: (event: { reason: string }) => cancels.push(event.reason)
  }
  const editing = createEdgeEditing({ ...shared, ...options })
  const tools = createDiagramTools(shared)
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
  const fire = (
    type: string,
    at: ScreenPoint,
    init: Record<string, unknown> = {},
    target: { dispatchEvent(event: never): boolean } = host
  ) => {
    const event = new window.PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: at.x,
      clientY: at.y,
      ...init
    })
    target.dispatchEvent(event as never)
    return event
  }
  const port = (id: string) =>
    editing.getPortHandles().find((item) => item.portId === id)!.point
  paint()
  cleanups.push(async () => {
    engine.destroy()
    history.dispose()
    await window.happyDOM.close()
  })
  return {
    window,
    document,
    host,
    container,
    engine,
    history,
    editing,
    tools,
    edits,
    cancels,
    paint,
    fire,
    port
  }
}

const labelInput = (host: { querySelector(selector: string): unknown }) =>
  host.querySelector('[data-graphora-label-editor]') as {
    value: string
    dispatchEvent(event: unknown): boolean
  } | null

describe('editing gestures that end early', () => {
  it('cancels a resize when the graph is replaced, instead of editing unrecorded', () => {
    const { engine, tools, history, paint, fire, edits, cancels } = mount()
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['a']
    })
    paint()
    const at = tools.getHandles().find(({ kind }) => kind === 'resize')!.point
    fire('pointerdown', at)
    fire('pointermove', { x: at.x + 10, y: at.y + 10 })
    engine.loadGraph({ nodes: [{ id: 'a', position: { x: -150, y: 0 } }] })
    fire('pointermove', { x: at.x + 40, y: at.y + 40 })
    fire('pointerup', { x: at.x + 40, y: at.y + 40 })
    expect(engine.store.getNode('a')?.attributes).toEqual({})
    expect(cancels).toEqual(['source-change'])
    expect(edits).toEqual([])
    expect(history.getState()).toMatchObject({
      canUndo: false,
      recording: false
    })
  })

  it('releases a confirmed connection when the commit throws', async () => {
    const { editing, history, fire, port, cancels } = mount({
      confirm: () => Promise.resolve(true)
    })
    // An app that forgot to end its own step makes the history throw.
    const step = history.begin('Move node')
    const rejected = vi.fn()
    process.on('unhandledRejection', rejected)
    cleanups.push(() => process.off('unhandledRejection', rejected))
    fire('pointerdown', port('out'))
    fire('pointermove', port('in'))
    fire('pointerup', port('in'))
    expect(editing.getState().status).toBe('confirming')
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(rejected).toHaveBeenCalledOnce()
    expect(editing.getState().status).toBe('idle')
    expect(cancels).toEqual(['invalid-target'])
    step.end()
    fire('pointerdown', port('out'))
    expect(editing.getState().status).toBe('dragging')
  })

  it('leaves Control-click on macOS to the context menu', () => {
    const { window, editing, tools, engine, history, paint, fire, port } =
      mount()
    Object.defineProperty(window.navigator, 'platform', { value: 'MacIntel' })
    fire('pointerdown', port('out'), { ctrlKey: true })
    expect(editing.getState().status).toBe('idle')
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['a']
    })
    paint()
    const handle = tools.getHandles().find(({ kind }) => kind === 'resize')!
    fire('pointerdown', handle.point, { ctrlKey: true })
    expect(history.getState().recording).toBe(false)
  })
})

describe('a node drag recorded as one step', () => {
  it('closes the step when Escape cancels the drag', () => {
    const { window, host, container, engine, history, fire } = mount()
    let drag: EditTransaction | undefined
    // The recipe from the editing guide.
    attachGraphInput(container, engine, engine, {
      onDragLifecycle({ phase }) {
        if (phase === 'started') drag = history.begin('Move node')
        else drag?.end()
      }
    })
    const from = { x: 150, y: 200 }
    fire('pointerdown', from)
    fire('pointermove', { x: 170, y: 200 })
    expect(history.getState().recording).toBe(true)
    host.dispatchEvent(
      new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    expect(history.getState()).toMatchObject({ recording: false, undoCount: 1 })
    expect(history.undo().ok).toBe(true)
    expect(engine.store.getNode('a')?.position).toEqual({ x: -150, y: 0 })
  })
})

describe('inline label editor', () => {
  it('keeps the editor open while an input method composes', () => {
    const { window, host, tools, engine } = mount()
    tools.editLabel('node', 'a')
    const input = labelInput(host)!
    input.value = 'にほ'
    const press = (init: object) =>
      input.dispatchEvent(
        new window.KeyboardEvent('keydown', { bubbles: true, ...init })
      )
    press({ key: 'Enter', isComposing: true })
    press({ key: 'Escape', isComposing: true })
    // Safari ends the composition first and only keeps the key code.
    press({ key: 'Enter', keyCode: 229 })
    expect(labelInput(host)).not.toBeNull()
    expect(engine.store.getNode('a')?.label).toBe('A')
    input.value = '日本'
    press({ key: 'Enter', keyCode: 13 })
    expect(labelInput(host)).toBeNull()
    expect(engine.store.getNode('a')?.label).toBe('日本')
  })

  it('does not take the focus from the control the person chose', () => {
    const { window, document, host, tools, engine } = mount()
    const other = document.createElement('input')
    document.body.append(other)
    const focus = vi.spyOn(host, 'focus')
    tools.editLabel('node', 'a')
    const input = labelInput(host)!
    input.value = 'Renamed'
    input.dispatchEvent(
      new window.FocusEvent('blur', { relatedTarget: other as never })
    )
    expect(engine.store.getNode('a')?.label).toBe('Renamed')
    expect(focus).not.toHaveBeenCalled()
    // Without a next control, the graph keeps the keyboard as before.
    tools.editLabel('node', 'a')
    labelInput(host)!.dispatchEvent(new window.FocusEvent('blur'))
    expect(focus).toHaveBeenCalledOnce()
  })

  it('opens on the middle of a selected edge without adding a bend', () => {
    const { window, host, engine, tools, history, paint, fire } = mount()
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedEdgeIds: ['ab']
    })
    paint()
    const handle = tools.getHandles().find(({ kind }) => kind === 'bend-add')!
    const { x, y } = handle.point
    for (let press = 0; press < 2; press += 1) {
      fire('pointerdown', { x, y })
      fire('pointerup', { x, y })
      paint()
    }
    host.dispatchEvent(
      new window.MouseEvent('dblclick', {
        bubbles: true,
        clientX: x,
        clientY: y
      })
    )
    expect(labelInput(host)).not.toBeNull()
    expect(engine.store.getEdge('ab')?.attributes).toEqual({})
    expect(history.getState().undoCount).toBe(0)
  })

  it('leaves a double click on a derived node to the viewer', () => {
    const { window, host, engine } = mount()
    engine.pick = ((point: ScreenPoint) => ({
      type: 'node',
      nodeId: 'cluster',
      node: { id: 'cluster', key: 'cluster' },
      screenPoint: point,
      worldPoint: point
    })) as never
    const viewer = vi.fn()
    host.addEventListener('dblclick', viewer)
    const event = new window.MouseEvent('dblclick', {
      bubbles: true,
      cancelable: true
    })
    host.dispatchEvent(event)
    expect(viewer).toHaveBeenCalledOnce()
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('editing keys', () => {
  it('leaves keys to a text field inside a web component', () => {
    const { window, document, host, container, engine, history } = mount()
    bindHistoryKeys(container, history)
    const field = document.createElement('x-field')
    host.append(field)
    const input = document.createElement('input')
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedEdgeIds: ['ab']
    })
    history.apply('Rename', [
      { type: 'update-node-label', id: 'a', label: 'New' }
    ])
    const press = (init: object, inner?: typeof input) => {
      const event = new window.KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        ...init
      })
      // Outside its shadow tree, a field reports only the component element.
      if (inner) event.composedPath = () => [inner, field, host]
      return (inner ? field : host).dispatchEvent(event)
    }
    expect(press({ key: 'Backspace' }, input)).toBe(true)
    expect(press({ key: 'z', ctrlKey: true }, input)).toBe(true)
    expect(engine.store.getEdge('ab')).toBeDefined()
    expect(engine.store.getNode('a')?.label).toBe('New')
    press({ key: 'z', ctrlKey: true })
    press({ key: 'Backspace' })
    expect(engine.store.getEdge('ab')).toBeUndefined()
    expect(engine.store.getNode('a')?.label).toBe('A')
  })

  it('undoes and redoes on keyboards without Latin letters', () => {
    const { window, host, container, engine, history } = mount()
    bindHistoryKeys(container, history)
    history.apply('Rename', [
      { type: 'update-node-label', id: 'a', label: 'New' }
    ])
    const press = (init: object) =>
      host.dispatchEvent(
        new window.KeyboardEvent('keydown', { ctrlKey: true, ...init })
      )
    press({ key: 'я', code: 'KeyZ' })
    expect(engine.store.getNode('a')?.label).toBe('A')
    press({ key: 'Я', code: 'KeyZ', shiftKey: true })
    expect(engine.store.getNode('a')?.label).toBe('New')
    // A Latin layout decides by its letter, wherever the key is.
    press({ key: 'w', code: 'KeyZ' })
    press({ key: ';', code: 'KeyZ' })
    expect(engine.store.getNode('a')?.label).toBe('New')
  })
})

describe('editors in another document', () => {
  it('accepts presses on a canvas from the window of an iframe', () => {
    const { document, host, editing, fire, port } = mount()
    // The class of this window differs from the class of the page's script.
    vi.stubGlobal('HTMLCanvasElement', class {})
    cleanups.push(() => vi.unstubAllGlobals())
    const canvas = document.createElement('canvas')
    host.append(canvas)
    fire('pointerdown', port('out'), {}, canvas)
    expect(editing.getState().status).toBe('dragging')
  })
})

describe('node palette input', () => {
  function palette(id: number | string = 'relay') {
    const fixture = mount()
    const { document, container, engine } = fixture
    const element = document.createElement('div')
    const item = document.createElement('button')
    item.dataset.graphoraPaletteItem = 'relay'
    element.append(item)
    document.body.append(element)
    const added: unknown[] = []
    const cancelled: string[] = []
    cleanups.push(
      attachNodePalette(element as unknown as HTMLElement, {
        container,
        engine,
        createNode: () => ({ id }),
        onAdd: (nodeId) => added.push(nodeId),
        onCancel: (reason) => cancelled.push(reason)
      })
    )
    return { ...fixture, element, item, added, cancelled }
  }

  it('keeps a finger drag from scrolling the page, which would cancel it', () => {
    const { window, item, fire } = palette()
    const move = () =>
      item.dispatchEvent(
        new window.Event('touchmove', { bubbles: true, cancelable: true })
      )
    expect(move()).toBe(true)
    fire('pointerdown', { x: 5, y: 5 }, { pointerType: 'touch' }, item)
    expect(move()).toBe(false)
    fire('pointerup', { x: 300, y: 300 }, { pointerType: 'touch' }, item)
    expect(move()).toBe(true)
  })

  it('adds nothing when the pointer is released on a palette over the graph', () => {
    const { document, item, fire, added, cancelled } = palette()
    document.elementFromPoint = () => item
    fire('pointerdown', { x: 20, y: 20 }, {}, item)
    fire('pointerup', { x: 20, y: 20 }, {}, item)
    expect(added).toEqual([])
    expect(cancelled).toEqual(['outside'])
  })

  it('keeps a free numeric id numeric', () => {
    const { engine, item, fire, added } = palette(5)
    for (let index = 0; index < 2; index += 1) {
      fire('pointerdown', { x: 20, y: 420 }, {}, item)
      fire('pointerup', { x: 300, y: 300 }, {}, item)
    }
    expect(added).toEqual([5, '5-2'])
    expect(engine.store.getNode(5)?.id).toBe(5)
  })
})
