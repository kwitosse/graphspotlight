// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createEditHistory } from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphDrawing,
  type GraphDrawingChange,
  type GraphDrawingHost,
  type GraphDrawingOptions,
  type GraphDrawingTool
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createGraphAnnotationLayer,
  createGraphAnnotations,
  createViewport,
  type GraphAnnotation
} from '@graphspotlight/renderer'

const world = (x: number, y: number) =>
  ({ type: 'world', position: { x, y } }) as const
const circle: GraphAnnotation = {
  id: 'circle',
  text: '',
  anchor: world(0, 0),
  shape: { type: 'ellipse', size: { width: 200, height: 100 } }
}

let close = () => {}

/** A graph of 600 by 400 pixels with its middle at 0, 0. */
function open(
  tool: GraphDrawingTool | null,
  more: Partial<GraphDrawingOptions> = {}
) {
  // happy-dom has no Canvas. A browser draws for real.
  const probe = document.createElement('canvas').getContext('2d')
  const stub = probe
    ? undefined
    : vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () =>
          new Proxy(
            {},
            {
              get: (_, name) =>
                name === 'measureText'
                  ? () => ({ width: 10 })
                  : () => undefined,
              set: () => true
            }
          ) as never
      )
  const container = document.createElement('div')
  container.tabIndex = 0
  container.style.cssText = 'position:relative;width:600px;height:400px'
  document.body.append(container)
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport({ width: 600, height: 400 }),
    graph: {
      nodes: [
        { id: 'a', position: { x: -200, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } }
      ]
    }
  })
  engine.mount(container)
  const annotations = createGraphAnnotations({ version: 1, annotations: [] })
  renderer.addLayer(
    createGraphAnnotationLayer({
      id: 'drawings',
      registry: annotations,
      sourceContext: () => ({
        source: engine.snapshot(),
        view: engine.viewSnapshot()
      })
    })
  )
  const history = createEditHistory(engine.store)
  const commits: GraphDrawingChange[] = []
  const drawing = attachGraphDrawing(container, {
    engine,
    annotations,
    history,
    tool,
    onCommit: (change) => commits.push(change),
    ...more
  })
  const reached: string[] = []
  for (const type of ['pointerdown', 'pointermove', 'pointerup'])
    container.addEventListener(type, () => reached.push(type))
  engine.render()
  const box = container.getBoundingClientRect()
  /** `x` and `y` count from the middle, like the graph does. */
  const pointer = (
    type: string,
    [x, y]: readonly [number, number],
    init: PointerEventInit = {}
  ) => {
    container.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: box.left + 300 + x,
        clientY: box.top + 200 + y,
        bubbles: true,
        cancelable: true,
        ...init
      })
    )
    engine.render()
  }
  const tap = (place: readonly [number, number], init?: PointerEventInit) => {
    pointer('pointerdown', place, init)
    pointer('pointerup', place, init)
  }
  const stroke = (
    places: readonly (readonly [number, number])[],
    init?: PointerEventInit
  ) => {
    pointer('pointerdown', places[0]!, init)
    for (const place of places.slice(1)) pointer('pointermove', place, init)
    pointer('pointerup', places.at(-1)!, init)
  }
  const press = (key: string, init: KeyboardEventInit = {}) => {
    for (const type of ['keydown', 'keyup'])
      container.dispatchEvent(
        new KeyboardEvent(type, {
          key,
          bubbles: true,
          cancelable: true,
          ...init
        })
      )
    engine.render()
  }
  close = () => {
    drawing.dispose()
    engine.destroy()
    container.remove()
    stub?.mockRestore()
    close = () => {}
  }
  return {
    engine,
    container,
    annotations,
    drawing,
    history,
    commits,
    reached,
    pointer,
    tap,
    stroke,
    press,
    all: () => annotations.getState().annotations
  }
}

describe('drawing on a graph', () => {
  it('draws a freehand line that starts where the pointer went down', () => {
    const { stroke, all, commits, reached, drawing } = open('freehand', {
      color: '#dc2626'
    })
    const states: boolean[] = []
    drawing.onChange(({ isDrawing }) => states.push(isDrawing))
    stroke([
      [-50, 0],
      [0, 40],
      [1, 41],
      [50, 0]
    ])
    expect(all()).toEqual([
      {
        id: 'drawing-1',
        text: '',
        anchor: world(-50, 0),
        shape: {
          type: 'freehand',
          // The third point is too close to the second.
          points: [
            { x: 0, y: 0 },
            { x: 50, y: 40 },
            { x: 100, y: 0 }
          ]
        },
        color: '#dc2626'
      }
    ])
    expect(commits).toEqual([{ id: 'drawing-1', after: all()[0] }])
    expect(states).toEqual([true, false])
    // The graph neither pans nor selects.
    expect(reached).toEqual([])
    close()
  })

  it('leaves nothing after a click or a cancelled stroke', () => {
    const { pointer, tap, press, all, commits, history } = open('freehand')
    tap([0, 0])
    pointer('pointerdown', [0, 0])
    pointer('pointermove', [40, 40])
    expect(all()).toHaveLength(1)
    press('Escape')
    expect(all()).toEqual([])
    pointer('pointerup', [40, 40])
    pointer('pointerdown', [0, 0])
    pointer('pointermove', [40, 40])
    pointer('pointercancel', [40, 40])
    expect(all()).toEqual([])
    expect(commits).toEqual([])
    expect(history.getState().canUndo).toBe(false)
    close()
  })

  it('draws an ellipse from corner to corner, and a circle with Shift', () => {
    const { stroke, all } = open('ellipse')
    stroke([
      [40, 20],
      [-60, -20]
    ])
    stroke(
      [
        [0, 0],
        [50, 20]
      ],
      { shiftKey: true }
    )
    expect(all()).toMatchObject([
      {
        anchor: world(-10, 0),
        shape: { type: 'ellipse', size: { width: 100, height: 40 } }
      },
      { anchor: world(25, 25), shape: { size: { width: 50, height: 50 } } }
    ])
    close()
  })

  it('ties a distance to the nodes at its ends', () => {
    const { stroke, all } = open('distance')
    stroke([
      [-198, 2],
      [0, 0],
      [199, 1]
    ])
    expect(all()[0]).toMatchObject({
      anchor: { type: 'node', id: 'a' },
      shape: { type: 'distance', to: { type: 'node', id: 'b' } }
    })
    close()
  })

  it('draws an area corner by corner and closes it at the first one', () => {
    const { tap, pointer, all, commits, drawing } = open('polygon')
    tap([0, -100])
    pointer('pointermove', [80, 40])
    expect(all()[0]!.shape).toMatchObject({ type: 'freehand' })
    tap([100, 50])
    tap([-100, 50])
    expect(drawing.getState().isDrawing).toBe(true)
    expect(commits).toEqual([])
    tap([2, -98])
    expect(drawing.getState().isDrawing).toBe(false)
    expect(all()).toMatchObject([
      {
        anchor: world(0, -100),
        shape: {
          type: 'polygon',
          points: [
            { x: 0, y: 0 },
            { x: 100, y: 150 },
            { x: -100, y: 150 }
          ]
        }
      }
    ])
    expect(commits).toHaveLength(1)
    close()
  })

  it('takes back a corner, and ends an area with Enter', () => {
    const { tap, press, all } = open('polygon')
    for (const place of [
      [0, 0],
      [100, 0],
      [150, 90],
      [100, 100]
    ] as const)
      tap(place)
    press('Backspace')
    press('Enter')
    const { shape } = all()[0]!
    expect(shape && 'points' in shape && shape.points).toHaveLength(3)
    tap([0, 0])
    tap([100, 0])
    press('Enter')
    // Two corners are no area.
    expect(all()).toHaveLength(1)
    close()
  })

  it('undoes and repeats in one history with the graph', () => {
    const { engine, history, stroke, all, commits } = open('box')
    stroke([
      [0, 0],
      [50, 50]
    ])
    history.apply('Add node', [{ type: 'add-node', node: { id: 'c' } }])
    const drawn = all()[0]
    expect(history.undo().ok).toBe(true)
    expect(engine.store.getNode('c')).toBeUndefined()
    expect(all()).toHaveLength(1)
    expect(history.undo()).toMatchObject({ ok: true, label: 'Draw' })
    expect(all()).toEqual([])
    history.redo()
    expect(all()).toEqual([drawn])
    expect(commits).toEqual([
      { id: 'drawing-1', after: drawn },
      { id: 'drawing-1', before: drawn },
      { id: 'drawing-1', after: drawn }
    ])
    close()
  })

  it('does not undo over a change by someone else', () => {
    const { annotations, history, stroke, all } = open('box')
    stroke([
      [0, 0],
      [50, 50]
    ])
    annotations.upsert({ ...all()[0]!, text: 'Mine now' })
    expect(history.undo()).toMatchObject({ ok: false, reason: 'conflict' })
    expect(all()[0]!.text).toBe('Mine now')
    expect(history.getState().canUndo).toBe(false)
    close()
  })

  it('leaves the finger to the graph once a pen has been used', () => {
    const { pointer, stroke, all, reached } = open('freehand')
    const places = [
      [0, 0],
      [60, 60]
    ] as const
    stroke(places, { pointerType: 'touch' })
    expect(all()).toHaveLength(1)
    pointer('pointerdown', [0, 0], { pointerType: 'pen' })
    // The hand rests on the screen while the pen draws.
    pointer('pointerdown', [90, 90], { pointerType: 'touch', pointerId: 2 })
    pointer('pointermove', [60, 60], { pointerType: 'pen' })
    pointer('pointerup', [60, 60], { pointerType: 'pen' })
    expect(all()).toHaveLength(2)
    expect(reached).toEqual([])
    stroke(places, { pointerType: 'touch' })
    expect(all()).toHaveLength(2)
    expect(reached).toContain('pointerdown')
    close()
  })

  it('gives the pointer back to the graph', () => {
    const { drawing, container, stroke, all, reached } = open('freehand')
    expect(container.style.cursor).toBe('crosshair')
    drawing.setTool(null)
    expect(container.style.cursor).toBe('')
    stroke([
      [0, 0],
      [60, 60]
    ])
    expect(all()).toEqual([])
    expect(reached).toHaveLength(3)
    close()
  })

  it('cancels a drawing that is too large, and says why', () => {
    const { annotations, pointer, all } = open('freehand')
    const errors: string[] = []
    const onError = (event: ErrorEvent) => {
      errors.push(event.message)
      event.preventDefault()
    }
    window.addEventListener('error', onError)
    annotations.replace(
      Array.from({ length: 200 }, (_, index) => ({
        ...circle,
        id: String(index)
      }))
    )
    pointer('pointerdown', [0, 0])
    try {
      pointer('pointermove', [60, 60])
    } catch (error) {
      errors.push(String(error))
    }
    window.removeEventListener('error', onError)
    expect(errors.join()).toContain('limit')
    expect(all()).toHaveLength(200)
    close()
  })

  it('adds a shape without a pointer', () => {
    const { drawing, all, history } = open(null)
    drawing.add('ellipse')
    expect(all()[0]).toMatchObject({
      anchor: world(0, 0),
      shape: { type: 'ellipse', size: { width: 160, height: 80 } }
    })
    expect(history.getState().undoLabel).toBe('Draw')
    close()
  })

  it('works without an engine and with a history of the app', () => {
    const container = document.createElement('div')
    container.tabIndex = 0
    document.body.append(container)
    const annotations = createGraphAnnotations()
    const host: GraphDrawingHost = {
      getViewport: () => createViewport({ width: 600, height: 400 }),
      pick: () => null,
      store: { getNode: () => undefined }
    }
    const steps: { label: string; undo(): boolean; redo(): boolean }[] = []
    const drawing = attachGraphDrawing(container, {
      engine: host,
      annotations,
      history: {
        recordChange: (label, change) =>
          steps.push({ label, undo: change.undo, redo: change.redo })
      },
      labels: { draw: 'Zeichnen' },
      createId: () => 'mine'
    })
    expect(drawing.getState().tool).toBe('freehand')
    drawing.setColor('#15803d')
    drawing.add('arrow')
    expect(annotations.getState().annotations).toMatchObject([
      { id: 'mine', color: '#15803d' }
    ])
    expect(steps[0]!.label).toBe('Zeichnen')
    expect(steps[0]!.undo()).toBe(true)
    expect(annotations.getState().annotations).toEqual([])
    expect(steps[0]!.redo()).toBe(true)
    // Nothing is unfinished.
    expect(drawing.cancel()).toBe(false)
    drawing.dispose()
    container.remove()
  })
})
