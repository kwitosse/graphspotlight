import { afterEach, describe, expect, it, vi } from 'vitest'
import { Window } from 'happy-dom'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import {
  attachGraphInput,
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
