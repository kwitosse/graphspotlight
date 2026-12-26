import { describe, expect, it } from 'vitest'
import {
  captureSavedView,
  createGraphEngine,
  createSavedViewHistory,
  parseSavedView,
  restoreSavedView
} from '@graphspotlight/engine'
import {
  createGraphAnnotationLayer,
  createGraphAnnotations,
  createViewport,
  resolveGraphAnnotations,
  parseGraphAnnotations,
  type GraphAnnotation,
  type GraphLayerContext,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const arrow: GraphAnnotation = {
  id: 'cause',
  text: 'Slow since Monday',
  anchor: { type: 'world', position: { x: -100, y: 100 } },
  shape: { type: 'arrow', to: { type: 'node', id: 'db' } },
  color: '#dc2626'
}
const box: GraphAnnotation = {
  id: 'zone',
  text: '',
  anchor: { type: 'world', position: { x: 0, y: 0 } },
  shape: { type: 'box', size: { width: 300, height: 120 } }
}
const note: GraphAnnotation = {
  id: 'note',
  text: 'Ask Kim',
  anchor: { type: 'node', id: 'api' },
  color: '#1e3a8a'
}

function setup(...annotations: readonly GraphAnnotation[]) {
  let snapshot!: RenderSnapshot
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'api', position: { x: -100, y: 0 } },
        { id: 'db', position: { x: 100, y: 0 } }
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
  const layer = createGraphAnnotationLayer({
    id: 'notes',
    registry: notes,
    sourceContext: () => ({
      source: engine.snapshot(),
      view: engine.viewSnapshot()
    }),
    makeRoom: true
  })
  const context = () => {
    engine.render()
    return { snapshot, viewport: engine.getViewport() } as GraphLayerContext
  }
  return { engine, notes, layer, context, draw: () => layer.svg!(context()) }
}

describe('boxes and arrows on a graph', () => {
  it('ends an arrow at the edge of the node and follows it', () => {
    const { engine, draw } = setup(arrow)
    const tip = () => {
      const head = draw().find(({ type }) => type === 'polygon')
      return head?.type === 'polygon' ? head.points[0]! : [NaN, NaN]
    }
    // The node is in the middle of the picture, 100 to the right.
    const [x, y] = tip()
    const distance = Math.hypot(500 - x!, 300 - y!)
    expect(distance).toBeGreaterThan(5)
    expect(distance).toBeLessThan(40)
    expect(y).toBeGreaterThan(300)
    engine.store.updateNodePositions([
      { id: 'db', position: { x: 100, y: 200 } }
    ])
    expect(tip()[1]).toBeGreaterThan(400)
    engine.destroy()
  })

  it('hides an arrow while one of its ends is hidden', () => {
    const { engine, draw } = setup(arrow)
    engine.setViewFilters([
      { id: 'no-db', kind: 'node-filter', predicate: ({ id }) => id !== 'db' }
    ])
    expect(draw()).toEqual([])
    engine.destroy()
  })

  it('reports where a box and an arrow are on screen', () => {
    const { engine, notes, context } = setup(arrow, box)
    const { snapshot } = context()
    const [first, second] = resolveGraphAnnotations(
      snapshot,
      { source: engine.snapshot(), view: engine.viewSnapshot() },
      notes.getState(),
      (text) => ({ width: text.length * 7 })
    ).annotations
    if (first?.shape?.type !== 'arrow' || second?.shape?.type !== 'box')
      throw new Error('Expected an arrow and a box.')
    expect([first.shape.type, second.shape.type]).toEqual(['arrow', 'box'])
    expect(first.shape.from).toEqual({ x: 300, y: 400 })
    expect(first.shape.to.x).toBeLessThan(500)
    expect([
      second.shape.x,
      second.shape.y,
      second.shape.width,
      second.shape.height
    ]).toEqual([250, 240, 300, 120])
    engine.destroy()
  })

  it('uses the shape color of the layer without a color of its own', () => {
    const { engine, notes, context } = setup(box)
    const layer = createGraphAnnotationLayer({
      id: 'plain',
      registry: notes,
      sourceContext: () => ({
        source: engine.snapshot(),
        view: engine.viewSnapshot()
      }),
      style: { shapeColor: '#0b7566' }
    })
    expect(layer.svg!(context()).at(-1)!.stroke).toBe('#0b7566')
    engine.destroy()
  })

  it('zooms a box with the graph and draws no paper without text', () => {
    const { engine, draw } = setup(box)
    const width = () =>
      draw().map((part) => (part.type === 'rect' ? part.width : NaN))
    expect(width()).toEqual([300, 300])
    engine.setViewport({ zoom: 0.5 })
    expect(width()).toEqual([150, 150])
    engine.destroy()
  })

  it('colors the paper of a note and keeps its text readable', () => {
    const { engine, draw } = setup(note)
    const [paper, text] = draw()
    expect(paper!.fill).toBe('#1e3a8a')
    expect(text!.fill).toBe('#ffffff')
    engine.destroy()
  })

  it('makes room for everything when asked to', () => {
    const { engine, layer, context } = setup(box, note)
    const [zone, paper] = layer.bounds!(context())
    expect(zone).toMatchObject({ x: -150, y: -60, width: 300, height: 120 })
    expect(paper).toMatchObject({ x: -100, y: 0, width: 0, height: 0 })
    expect(paper!.margin!.left).toBeGreaterThan(20)
    engine.destroy()
  })

  it('stores everything with the view and brings it back', () => {
    const { engine, notes } = setup(arrow, box, note)
    const view = captureSavedView(engine, { annotations: notes })
    expect(view.annotations?.annotations).toHaveLength(3)
    const stored = JSON.stringify(view)
    notes.replace([])
    const result = restoreSavedView(engine, stored, { annotations: notes })
    expect(result.appliedPhases.at(-1)).toBe('annotations')
    expect(notes.getState().annotations).toEqual([arrow, box, note])

    // A view without notes leaves the current ones alone.
    restoreSavedView(engine, captureSavedView(engine), { annotations: notes })
    expect(notes.getState().annotations).toHaveLength(3)
    // Without a registry, they stay in the view and nothing is drawn.
    expect(restoreSavedView(engine, stored).appliedPhases).not.toContain(
      'annotations'
    )
    engine.destroy()
  })

  it('goes back and forward through views with their notes', () => {
    const { engine, notes } = setup(note)
    const history = createSavedViewHistory(engine, { annotations: notes })
    history.record()
    notes.upsert(box)
    engine.setViewport({ zoom: 0.5 })
    history.record()
    history.back()
    expect(notes.getState().annotations).toEqual([note])
    history.forward()
    expect(notes.getState().annotations).toEqual([note, box])
    engine.destroy()
  })

  it('rejects broken notes before anything of the view is applied', () => {
    const { engine, notes } = setup(note)
    const view = JSON.parse(
      JSON.stringify(captureSavedView(engine, { annotations: notes }))
    )
    view.camera.zoom = 2
    view.annotations.annotations[0].color = 'url(#x)'
    expect(() => parseSavedView(view)).toThrow(/hex/)
    expect(() =>
      restoreSavedView(engine, view, { annotations: notes })
    ).toThrow(/hex/)
    expect(engine.getViewport().zoom).toBe(1)
    engine.destroy()
  })

  it.each([
    [{ type: 'star' }],
    [{ type: 'box' }],
    [{ type: 'box', size: { width: 0, height: 10 } }],
    [{ type: 'box', size: { width: 10, height: 10 }, to: arrow.anchor }],
    [{ type: 'arrow' }],
    [{ type: 'arrow', to: { type: 'world', position: { x: NaN, y: 0 } } }]
  ])('rejects the shape %o', (shape) => {
    expect(() =>
      parseGraphAnnotations({
        version: 1,
        annotations: [{ ...note, shape }]
      })
    ).toThrow()
  })
})
