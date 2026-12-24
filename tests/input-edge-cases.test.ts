import { afterEach, describe, expect, it, vi } from 'vitest'
import { Window } from 'happy-dom'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createGraphAnnotations,
  createViewport
} from '@graphspotlight/renderer'
import {
  attachGraphAnnotationEditor,
  attachGraphInput,
  attachGraphResultList,
  type GraphDomInputOptions
} from '@graphspotlight/interactions'

const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

function open() {
  const window = new Window()
  cleanups.push(() => window.happyDOM.close())
  const host = window.document.createElement('div')
  window.document.body.append(host)
  return {
    window,
    document: window.document,
    host,
    container: host as unknown as HTMLElement
  }
}

function mount(options: GraphDomInputOptions = {}) {
  const fixture = open()
  const { window, document, host, container } = fixture
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport({ width: 600, height: 400 }),
    graph: {
      nodes: [
        { id: 'a', position: { x: -150, y: 0 } },
        { id: 'b', position: { x: 150, y: 0 } }
      ]
    }
  })
  // The mark that a mounted renderer leaves on its Canvas.
  const canvas = document.createElement('canvas')
  canvas.setAttribute('data-graphora-renderer', 'canvas-2d')
  host.append(canvas)
  const input = attachGraphInput(container, engine, engine, options)
  cleanups.push(() => {
    input()
    engine.destroy()
  })
  const place = (
    element: typeof host | typeof canvas,
    [left, top, width, height]: number[],
    size: number[]
  ) => {
    element.getBoundingClientRect = () =>
      new window.DOMRect(left, top, width, height)
    Object.defineProperties(element, {
      offsetWidth: { value: size[0], configurable: true },
      offsetHeight: { value: size[1], configurable: true }
    })
  }
  const fire = (type: string, x: number, y: number) =>
    host.dispatchEvent(
      new window.PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        button: type === 'pointermove' ? -1 : 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
        clientY: y
      })
    )
  return { ...fixture, canvas, engine, place, fire }
}

describe('a dragged node that disappears', () => {
  it.each(['removeNode', 'loadGraph'] as const)(
    'ends the drag without an error after %s',
    (change) => {
      const phases: string[] = []
      const { engine, fire } = mount({
        onDragLifecycle: (event) =>
          phases.push(
            event.phase === 'cancelled'
              ? `cancelled: ${event.reason}`
              : event.phase
          )
      })
      const { store } = engine
      const write = vi.spyOn(store, 'updateNodePosition')
      fire('pointerdown', 150, 200)
      fire('pointermove', 170, 200)
      if (change === 'removeNode') store.removeNode('a')
      else engine.loadGraph({ nodes: [{ id: 'z' }] })
      write.mockClear()
      fire('pointermove', 190, 200)
      fire('pointerup', 190, 200)
      expect(write).not.toHaveBeenCalled()
      expect(phases).toEqual(['started', 'cancelled: graph-updated'])
      expect(engine.getInteractionState().draggingNodeId).toBeNull()
    }
  )
})

describe('pointer coordinates', () => {
  it.each([
    ['padding', [0, 0, 640, 440], [640, 440], [20, 20, 600, 400], 1],
    ['a CSS scale', [10, 10, 300, 200], [600, 400], [10, 10, 300, 200], 0.5],
    ['both', [0, 0, 320, 220], [640, 440], [10, 10, 300, 200], 0.5]
  ])(
    'follow the drawing in a host with %s',
    (_name, host, size, box, scale) => {
      const onClick = vi.fn()
      const fixture = mount({ onClick, tooltip: true })
      fixture.place(fixture.host, host, size)
      fixture.place(fixture.canvas, box, [600, 400])
      const at = (x: number, y: number) =>
        [box[0] + x * scale, box[1] + y * scale] as const
      fixture.fire('pointerdown', ...at(450, 200))
      fixture.fire('pointerup', ...at(450, 200))
      expect(onClick.mock.lastCall![0]).toMatchObject({
        type: 'node',
        nodeId: 'b',
        screenPoint: { x: 450, y: 200 }
      })
      fixture.fire('pointerdown', ...at(450, 200))
      fixture.fire('pointermove', ...at(490, 230))
      fixture.fire('pointerup', ...at(490, 230))
      expect(fixture.engine.store.getNode('b')?.position).toEqual({
        x: 190,
        y: 30
      })
      const [clientX, clientY] = at(0, 0)
      fixture.host.dispatchEvent(
        // This DOM has no pointer position on wheel events.
        Object.assign(new fixture.window.Event('wheel'), {
          deltaY: -100,
          deltaMode: 0,
          clientX,
          clientY
        })
      )
      const { center, zoom } = fixture.engine.getViewport()
      expect(zoom).toBeGreaterThan(1)
      expect(center.x - 300 / zoom).toBeCloseTo(-300)
      expect(center.y - 200 / zoom).toBeCloseTo(-200)
    }
  )
})

describe('text and focus in the native panels', () => {
  it('keeps an annotation draft when Escape cancels a composition', () => {
    const { window, document, container } = open()
    const annotations = createGraphAnnotations({
      version: 1,
      annotations: [
        {
          id: 'n',
          text: 'Saved',
          anchor: { type: 'world', position: { x: 0, y: 0 } }
        }
      ]
    })
    cleanups.push(attachGraphAnnotationEditor(container, annotations))
    document.querySelector<never>('li button')!['click' as never]()
    const textarea = document.querySelector('textarea')!
    const escape = (init: object) =>
      textarea.dispatchEvent(
        new window.KeyboardEvent('keydown', { key: 'Escape', ...init })
      )
    textarea.value = 'Draft にほ'
    escape({ isComposing: true })
    escape({ keyCode: 229 })
    expect(textarea.value).toBe('Draft にほ')
    escape({})
    expect(textarea.value).toBe('Saved')
  })

  it('keeps the focus of a result list inside a shadow root', () => {
    const { document, host } = open()
    const inner = document.createElement('div')
    const root = host.attachShadow({ mode: 'open' })
    root.append(inner)
    const list = attachGraphResultList(inner as unknown as HTMLElement, {
      onActivate() {}
    })
    const update = (...keys: string[]) =>
      list.update({
        status: 'ready',
        message: '',
        rows: keys.map((key) => ({
          key,
          target: { type: 'node', nodeId: key },
          label: key,
          description: '',
          available: true,
          unavailableReason: null
        }))
      })
    update('a', 'b')
    inner.querySelectorAll('button')[1].focus()
    // A document sees only the element that hosts the shadow root.
    Object.defineProperty(document, 'activeElement', { value: host })
    update('a')
    expect(root.activeElement).toBe(inner.firstElementChild)
  })
})
