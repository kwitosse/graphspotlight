import { describe, expect, it } from 'vitest'
import {
  captureSavedView,
  createGraphEngine,
  restoreSavedView
} from '@graphspotlight/engine'
import {
  createGraphAnnotationLayer,
  createGraphAnnotations,
  createViewport,
  parseGraphAnnotations,
  resolveGraphAnnotations,
  type GraphAnnotation,
  type GraphAnnotationDistanceFormat,
  type GraphLayerContext,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const world = (x: number, y: number) =>
  ({ type: 'world', position: { x, y } }) as const
const line: GraphAnnotation = {
  id: 'line',
  text: '',
  anchor: { type: 'node', id: 'api' },
  shape: {
    type: 'freehand',
    points: [
      { x: -40, y: 0 },
      { x: 0, y: -30 },
      { x: 40, y: 0 }
    ]
  },
  color: '#dc2626'
}
const area: GraphAnnotation = {
  id: 'area',
  text: 'Ours',
  anchor: world(0, 0),
  shape: {
    type: 'polygon',
    points: [
      { x: -100, y: 50 },
      { x: 0, y: -50 },
      { x: 100, y: 50 }
    ]
  }
}
const round: GraphAnnotation = {
  id: 'round',
  text: '',
  anchor: world(10, 20),
  shape: { type: 'ellipse', size: { width: 200, height: 80 } }
}
const distance: GraphAnnotation = {
  id: 'cable',
  text: '',
  anchor: { type: 'node', id: 'api' },
  shape: { type: 'distance', to: { type: 'node', id: 'db' } }
}

function setup(
  annotations: readonly GraphAnnotation[],
  formatDistance?: GraphAnnotationDistanceFormat
) {
  let snapshot!: RenderSnapshot
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'api', position: { x: -100, y: 0 } },
        { id: 'db', position: { x: 200, y: 0 } }
      ],
      edges: [{ id: 'reads', source: 'api', target: 'db' }]
    },
    viewport: createViewport({ width: 800, height: 600 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(next) {
        snapshot = next
      }
    }
  })
  const notes = createGraphAnnotations({ version: 1, annotations })
  const sourceContext = () => ({
    source: engine.snapshot(),
    view: engine.viewSnapshot()
  })
  const layer = createGraphAnnotationLayer({
    id: 'notes',
    registry: notes,
    sourceContext,
    makeRoom: true,
    ...(formatDistance && { formatDistance })
  })
  const context = () => {
    engine.render()
    return { snapshot, viewport: engine.getViewport() } as GraphLayerContext
  }
  const draw = () => layer.svg!(context())
  return {
    engine,
    notes,
    layer,
    context,
    draw,
    texts: () =>
      draw().flatMap((part) => (part.type === 'text' ? [part.text] : [])),
    resolved: () =>
      resolveGraphAnnotations(
        context().snapshot,
        sourceContext(),
        notes.getState(),
        (text) => ({ width: text.length * 7 })
      ).annotations
  }
}

describe('drawings on a graph', () => {
  it('moves a freehand line with its node and with the camera', () => {
    const { engine, resolved } = setup([line])
    const start = () => {
      const [{ shape }] = resolved()
      return shape && 'points' in shape ? shape.points[0] : null
    }
    // The node is 100 to the left of the middle, the line starts 40 further.
    expect(start()).toEqual({ x: 260, y: 300 })
    engine.store.updateNodePositions([
      { id: 'api', position: { x: 0, y: 100 } }
    ])
    expect(start()).toEqual({ x: 360, y: 400 })
    engine.setViewport({ zoom: 2 })
    expect(start()).toEqual({ x: 320, y: 500 })
    engine.destroy()
  })

  it('draws a smooth line, and no paper without text', () => {
    const { engine, draw } = setup([line])
    const [path, ...rest] = draw()
    expect(rest).toEqual([])
    if (path?.type !== 'path') throw new Error('Expected a path.')
    expect(path.commands.map(([name]) => name)).toEqual(['M', 'Q', 'L'])
    expect(path.stroke).toBe('#dc2626')
    engine.destroy()
  })

  it('fills an area and puts its text on the border', () => {
    const { engine, draw, resolved } = setup([area])
    expect(
      draw()
        .slice(0, 2)
        .map(({ type, opacity }) => [type, opacity])
    ).toEqual([
      ['polygon', 0.08],
      ['polygon', undefined]
    ])
    // The tip of the triangle.
    expect(resolved()[0]!.center).toEqual({ x: 400, y: 250 })
    engine.destroy()
  })

  it('finds a place for the text on an upright line', () => {
    const { engine, resolved } = setup([
      {
        ...area,
        shape: {
          type: 'freehand',
          points: [
            { x: 0, y: 40 },
            { x: 0, y: -60 }
          ]
        }
      }
    ])
    expect(resolved()[0]!.center).toEqual({ x: 400, y: 240 })
    engine.destroy()
  })

  it('zooms an ellipse with the graph', () => {
    const { engine, draw } = setup([round])
    expect(draw()[1]).toMatchObject({ cx: 410, cy: 320, rx: 100, ry: 40 })
    engine.setViewport({ zoom: 0.5 })
    expect(draw()[1]).toMatchObject({ rx: 50, ry: 20 })
    engine.destroy()
  })

  it('measures from center to center in graph units', () => {
    const { engine, texts, resolved } = setup([distance])
    expect(texts()).toEqual(['300'])
    engine.setViewport({ zoom: 0.5 })
    expect(texts()).toEqual(['300'])
    engine.store.updateNodePositions([
      { id: 'db', position: { x: 200, y: 400 } }
    ])
    expect(texts()).toEqual(['500'])
    expect(resolved()[0]!.shape).toMatchObject({
      type: 'distance',
      length: 500
    })
    engine.setViewFilters([
      { id: 'no-db', kind: 'node-filter', predicate: ({ id }) => id !== 'db' }
    ])
    expect(texts()).toEqual([])
    engine.destroy()
  })

  it('lets the app name the unit and gets both places', () => {
    const { engine, texts } = setup(
      [{ ...distance, text: 'Cable' }],
      ({ length, from, to, annotation }) =>
        `${length / 100} m, ${from.x} to ${to.x}, ${annotation.id}`
    )
    expect(texts()).toEqual(['Cable', '3 m, -100 to 200, cable'])
    engine.destroy()
  })

  it('measures nothing between two ends in one place', () => {
    const { engine, draw, texts } = setup([
      {
        ...distance,
        anchor: world(5, 5),
        shape: { type: 'distance', to: world(5, 5) }
      }
    ])
    expect(texts()).toEqual(['0'])
    expect(JSON.stringify(draw())).not.toContain('null')
    engine.destroy()
  })

  it('reports where each shape is on screen', () => {
    const { engine, resolved } = setup([line, area, round, distance])
    const [hand, corners, oval, ruler] = resolved().map(({ shape }) => shape)
    if (
      hand?.type !== 'freehand' ||
      corners?.type !== 'polygon' ||
      oval?.type !== 'ellipse' ||
      ruler?.type !== 'distance'
    )
      throw new Error('Expected one shape of each kind.')
    expect([hand.type, corners.type, oval.type, ruler.type]).toEqual([
      'freehand',
      'polygon',
      'ellipse',
      'distance'
    ])
    expect(hand.points[1]).toEqual({ x: 300, y: 270 })
    expect(corners.points[2]).toEqual({ x: 500, y: 350 })
    expect([oval.x, oval.y, oval.width, oval.height]).toEqual([
      310, 280, 200, 80
    ])
    expect([ruler.from, ruler.to, ruler.length]).toEqual([
      { x: 300, y: 300 },
      { x: 600, y: 300 },
      300
    ])
    engine.destroy()
  })

  it('makes room for a whole drawing', () => {
    const { engine, layer, context } = setup([area])
    expect(layer.bounds!(context())[0]).toMatchObject({
      x: -100,
      y: -50,
      width: 200,
      height: 100
    })
    engine.destroy()
  })

  it('draws every shape on a Canvas', () => {
    const { engine, layer, context } = setup([line, area, round, distance])
    const calls: string[] = []
    const canvas = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) =>
        key in target ? target[key] : () => void calls.push(key),
      set: (target, key: string, value) => {
        target[key] = value
        return true
      }
    })
    layer.draw!(canvas as never, context())
    expect(calls).toEqual(
      expect.arrayContaining(['quadraticCurveTo', 'closePath', 'ellipse'])
    )
    expect(calls.filter((name) => name === 'stroke')).toHaveLength(4)
    engine.destroy()
  })

  it('stores drawings with the view and brings them back', () => {
    const all = [line, area, round, distance]
    const { engine, notes } = setup(all)
    const stored = JSON.stringify(
      captureSavedView(engine, { annotations: notes })
    )
    notes.replace([])
    restoreSavedView(engine, stored, { annotations: notes })
    expect(notes.getState().annotations).toEqual(all)
    engine.destroy()
  })

  it.each([
    [{ type: 'polygon', points: [{ x: 0, y: 0 }] }],
    [{ type: 'freehand', points: [{ x: 0, y: 0 }] }],
    [{ type: 'freehand' }],
    [
      {
        type: 'freehand',
        points: [
          { x: 0, y: 0 },
          { x: NaN, y: 0 }
        ]
      }
    ],
    [{ type: 'ellipse', size: { width: -1, height: 2 } }],
    [{ type: 'ellipse', to: world(0, 0) }],
    [{ type: 'distance' }],
    [{ type: 'toString' }]
  ])('rejects the shape %o', (shape) => {
    expect(() =>
      parseGraphAnnotations({ version: 1, annotations: [{ ...area, shape }] })
    ).toThrow()
  })

  it('counts the points of a drawing against the size of the document', () => {
    const points = Array.from({ length: 40 }, (_, x) => ({ x, y: 0 }))
    const annotations = [{ ...line, shape: { type: 'freehand', points } }]
    const parse = (maxDocumentLength: number) =>
      parseGraphAnnotations({ version: 1, annotations }, { maxDocumentLength })
    expect(() => parse(3000)).toThrow(/budget/)
    expect(() => parse(1000)).toThrow(/limit/)
    expect(parse(10_000).annotations).toHaveLength(1)
  })

  it('takes a long drawing', () => {
    const points = Array.from({ length: 20_000 }, (_, x) => ({ x, y: 0 }))
    const { engine, resolved } = setup([
      { ...line, shape: { type: 'freehand', points } }
    ])
    expect(resolved()[0]!.status).toBe('visible')
    engine.destroy()
  })
})
