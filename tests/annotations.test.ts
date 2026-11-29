import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  captureSavedView,
  restoreSavedView
} from '@graphspotlight/engine'
import {
  createGraphAnnotations,
  parseGraphAnnotations,
  GraphAnnotationPublicationError,
  createGraphAnnotationLayer,
  resolveGraphAnnotations,
  resolveEdgeGeometries,
  createViewport,
  type GraphAnnotation,
  type RenderSnapshot,
  type GraphLayerContext
} from '@graphspotlight/renderer'
import {
  SvgWriter,
  type GraphSvgPrimitive
} from '../packages/renderer/src/svg-primitives.js'

const note = (id = 'n', text = 'Hello'): GraphAnnotation => ({
  id,
  text,
  anchor: { type: 'node', id: 1 },
  screenOffset: { x: 0, y: -60 }
})
const document = (...annotations: readonly GraphAnnotation[]) => ({
  version: 1,
  annotations
})
const measure = (text: string) => ({
  width: text.length * 7,
  actualBoundingBoxAscent: 9,
  actualBoundingBoxDescent: 3
})
function harness() {
  let frame!: RenderSnapshot
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 1, position: { x: -80, y: 0 } },
        { id: '', position: { x: 80, y: 0 } }
      ],
      edges: [{ id: '', source: 1, target: '' }]
    },
    viewport: createViewport({ width: 640, height: 400 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(value) {
        frame = value
      }
    }
  })
  engine.render()
  return {
    engine,
    frame: () => frame,
    context: () => ({ source: engine.snapshot(), view: engine.viewSnapshot() })
  }
}
describe('application-owned annotation documents', () => {
  it('copies immutable documents, normalizes owner IDs like core and keeps annotation IDs independent', () => {
    const original = note(),
      annotations = [original]
    const registry = createGraphAnnotations(document(...annotations))
    ;(original as { text: string }).text = 'mutated'
    annotations.length = 0
    expect(registry.getState().annotations[0]).toMatchObject({
      id: 'n',
      text: 'Hello',
      anchor: { id: '1' }
    })
    expect(Object.isFrozen(registry.capture().annotations[0].anchor)).toBe(true)
    expect(parseGraphAnnotations(JSON.stringify(registry.capture()))).toEqual(
      registry.capture()
    )
    registry.upsert({ ...note('other'), anchor: { type: 'node', id: '1' } })
    expect(registry.getState().annotations).toHaveLength(2)
    expect(registry.remove('absent')).toBe(false)
    expect(registry.getState().revision).toBe(1)
  })
  it('preflights complete replacements/upserts and aggregate limits without partial publication', () => {
    const registry = createGraphAnnotations(document(note('a', 'abc')), {
      maxAnnotations: 2,
      maxTextLength: 4,
      maxTotalTextLength: 5
    })
    const before = registry.getState()
    expect(() => registry.upsert(note('b', 'def'))).toThrow()
    expect(() => registry.replace([note('a', 'a'), note('a', 'b')])).toThrow()
    expect(() => registry.replace([note('a'), note('b'), note('c')])).toThrow()
    expect(registry.getState()).toBe(before)
    registry.upsert(note('b', 'de'))
    expect(registry.getState().annotations).toHaveLength(2)
    expect(() => registry.upsert(note('a', 'abcd'))).toThrow()
    expect(registry.getState().annotations[0].text).toBe('abc')
  })
  it('rejects getters, unknown fields, symbols, inherited objects, sparse/custom arrays and versions', () => {
    let reads = 0
    const getter = { ...note() }
    Object.defineProperty(getter, 'text', {
      get() {
        reads++
        return 'bad'
      },
      enumerable: true
    })
    const arrayGetter = [note()]
    Object.defineProperty(arrayGetter, '0', {
      get() {
        reads++
        return note()
      },
      enumerable: true
    })
    const invalid = [
      getter,
      { ...note(), html: '<b>no</b>' },
      Object.assign(Object.create({ extra: true }), note()),
      { ...note(), [Symbol('x')]: 1 }
    ]
    for (const value of invalid)
      expect(() => createGraphAnnotations(document(value))).toThrow()
    expect(() =>
      createGraphAnnotations({ version: 1, annotations: arrayGetter })
    ).toThrow()
    expect(() =>
      createGraphAnnotations({ version: 1, annotations: new Array(1) })
    ).toThrow()
    expect(() => parseGraphAnnotations({ ...document(), version: 2 })).toThrow()
    expect(() =>
      parseGraphAnnotations({ ...document(), extra: true })
    ).toThrow()
    expect(reads).toBe(0)
  })
  it('limits JSON before parsing and enforces its own documented coordinate/offset range', () => {
    expect(() =>
      parseGraphAnnotations(' '.repeat(1025), { maxDocumentLength: 1024 })
    ).toThrow(RangeError)
    for (const invalid of [
      { ...note(), anchor: { type: 'world', position: { x: 1e8 + 1, y: 0 } } },
      { ...note(), anchor: { type: 'world', position: { x: NaN, y: 0 } } },
      { ...note(), screenOffset: { x: 10001, y: 0 } },
      { ...note(), anchor: { type: 'node', id: Infinity } }
    ])
      expect(() =>
        createGraphAnnotations(document(invalid as GraphAnnotation))
      ).toThrow()
    expect(() =>
      createGraphAnnotations(
        document({ ...note(), anchor: { type: 'node', id: '' } })
      )
    ).not.toThrow()
  })
  it('reports committed observer errors, isolates subscribers and rejects recursive publication', () => {
    const registry = createGraphAnnotations(document(note()))
    let observed = 0
    const unsubscribe = registry.subscribe(() => {
      registry.upsert(note('recursive'))
    })
    registry.subscribe(() => {
      observed++
    })
    try {
      registry.upsert(note('n', 'changed'))
      throw new Error('Expected observer error')
    } catch (error) {
      expect(error).toBeInstanceOf(GraphAnnotationPublicationError)
      expect((error as GraphAnnotationPublicationError).committedRevision).toBe(
        1
      )
    }
    expect(observed).toBe(1)
    expect(registry.getState().annotations).toHaveLength(1)
    expect(registry.getState().annotations[0].text).toBe('changed')
    unsubscribe()
    unsubscribe()
    registry.upsert(note('second'))
    expect(observed).toBe(2)
  })
  it('bounds and releases subscriptions', () => {
    const registry = createGraphAnnotations()
    const unsubscribe = Array.from({ length: 64 }, () =>
      registry.subscribe(() => {})
    )
    expect(() => registry.subscribe(() => {})).toThrow()
    unsubscribe[0]()
    unsubscribe[0]()
    expect(() => registry.subscribe(() => {})).not.toThrow()
    unsubscribe.forEach((remove) => remove())
  })
})

describe('annotation anchors and layer ownership', () => {
  it('strictly validates opt-in SVG text enums and preserves legacy text defaults', () => {
    const primitive = { type: 'text' as const, x: 0, y: 0, text: '<plain>' }
    const legacy = new SvgWriter(100, 10000, 10000)
    legacy.primitives([primitive])
    expect(legacy.toString()).toBe(
      '<text x="0" y="0" font-size="12">&lt;plain&gt;</text>'
    )
    for (const invalid of [
      { ...primitive, textAnchor: 'script' },
      { ...primitive, direction: 'sideways' }
    ])
      expect(() =>
        new SvgWriter(100, 10000, 10000).primitives([
          invalid as GraphSvgPrimitive
        ])
      ).toThrow()
    const valid = new SvgWriter(100, 10000, 10000)
    valid.primitives([{ ...primitive, textAnchor: 'middle', direction: 'rtl' }])
    expect(valid.toString()).toContain(
      'text-anchor="middle" direction="rtl" unicode-bidi="plaintext"'
    )
  })
  it('closes every mounted subscription across repeated remounts', () => {
    const { engine, frame, context } = harness(),
      registry = createGraphAnnotations(document(note()))
    const layer = createGraphAnnotationLayer({
      id: 'notes',
      registry,
      sourceContext: context,
      measureText: measure
    })
    let invalidations = 0
    for (let index = 0; index < 80; index++) {
      const cleanups: (() => void)[] = []
      layer.mount!({
        snapshot: frame(),
        viewport: frame().viewport,
        worldToScreen: (point) => point,
        screenToWorld: (point) => point,
        invalidate: () => {
          invalidations++
        },
        signal: new AbortController().signal,
        onCleanup: (callback) => cleanups.push(callback)
      })
      registry.upsert(note('n', String(index)))
      cleanups.reverse().forEach((cleanup) => cleanup())
    }
    expect(invalidations).toBe(80)
    registry.upsert(note('n', 'closed'))
    expect(invalidations).toBe(80)
    layer.dispose!()
    engine.destroy()
  })
  it('resolves canonical numeric/string and empty owners, world anchors and immutable measured output', () => {
    const { engine, frame, context } = harness()
    const registry = createGraphAnnotations(
      document(
        note('numeric'),
        { ...note('string'), anchor: { type: 'node', id: '1' } },
        { ...note('empty'), anchor: { type: 'node', id: '' } },
        { ...note('edge'), anchor: { type: 'edge', id: '' } },
        {
          id: 'world',
          text: '世界\nאבג',
          anchor: { type: 'world', position: { x: 0, y: 20 } }
        }
      )
    )
    const before = JSON.stringify(engine.snapshot())
    const result = resolveGraphAnnotations(
      frame(),
      context(),
      registry.getState(),
      measure
    )
    expect(result.annotations.every((item) => item.status === 'visible')).toBe(
      true
    )
    expect(result.annotations[0].center).toEqual(result.annotations[1].center)
    expect(result.annotations[3].anchor).toEqual(
      resolveEdgeGeometries(frame()).get('')!.label
    )
    expect(Object.isFrozen(result.annotations[0].center)).toBe(true)
    expect(Object.isFrozen(result.annotations[0].textLayout)).toBe(true)
    expect(JSON.stringify(engine.snapshot())).toBe(before)
    engine.destroy()
  })
  it('retains missing/filtered notes and rejects synthetic owners even when visible IDs collide', () => {
    const { engine, frame, context } = harness()
    const registry = createGraphAnnotations(
      document(note(), {
        ...note('missing'),
        anchor: { type: 'node', id: 'missing' }
      })
    )
    const source = context()
    const collision = {
      ...source,
      view: {
        ...source.view,
        provenance: {
          ...source.view.provenance,
          nodes: source.view.provenance.nodes.map((item) => ({
            ...item,
            kind: 'group'
          }))
        }
      }
    }
    expect(
      resolveGraphAnnotations(frame(), collision, registry.getState(), measure)
        .annotations[0].status
    ).toBe('owner-hidden')
    engine.setViewFilters([
      { id: 'hide', kind: 'node-filter', predicate: (node) => node.key !== '1' }
    ])
    engine.render()
    expect(
      resolveGraphAnnotations(
        frame(),
        context(),
        registry.getState(),
        measure
      ).annotations.map((item) => item.status)
    ).toEqual(['owner-hidden', 'owner-missing'])
    engine.setViewFilters([])
    engine.render()
    expect(
      resolveGraphAnnotations(frame(), context(), registry.getState(), measure)
        .annotations[0].status
    ).toBe('visible')
    expect(registry.getState().revision).toBe(0)
    engine.destroy()
  })
  it('diagnoses stale and unrepresentable geometry without losing the note or changing graph state', () => {
    const { engine, frame, context } = harness(),
      registry = createGraphAnnotations(document(note()))
    expect(
      resolveGraphAnnotations(
        { ...frame(), sourceVersion: -1 },
        context(),
        registry.getState(),
        measure
      ).annotations[0].status
    ).toBe('stale-source')
    const invalid = {
      ...frame(),
      nodes: frame().nodes.map((node) =>
        node.key === '1' ? { ...node, position: { x: 1e100, y: 0 } } : node
      )
    }
    expect(
      resolveGraphAnnotations(invalid, context(), registry.getState(), measure)
        .annotations[0].status
    ).toBe('invalid-geometry')
    expect(registry.capture().annotations).toHaveLength(1)
    engine.destroy()
  })
  it('anchors routed edges and native loops rather than their endpoint midpoint', () => {
    const { engine, frame, context } = harness()
    engine.store.addEdge({ id: 'loop', source: 1, target: 1 })
    engine.render()
    const routed = {
      ...frame(),
      edges: frame().edges.map((edge) =>
        edge.key === ''
          ? {
              ...edge,
              route: [
                { x: -80, y: 0 },
                { x: -80, y: 100 },
                { x: 80, y: 100 },
                { x: 80, y: 0 }
              ]
            }
          : edge
      )
    }
    const registry = createGraphAnnotations(
      document(
        { ...note('route'), anchor: { type: 'edge', id: '' } },
        { ...note('loop'), anchor: { type: 'edge', id: 'loop' } }
      )
    )
    const result = resolveGraphAnnotations(
      routed,
      context(),
      registry.getState(),
      measure
    )
    expect(result.annotations[0].anchor).toEqual({ x: 320, y: 300 })
    expect(result.annotations[1].anchor!.y).toBeLessThan(200)
    expect(result.annotations.every((item) => item.status === 'visible')).toBe(
      true
    )
    engine.destroy()
  })
  it('follows camera and saved view restore while keeping the app-owned registry unchanged', () => {
    const { engine, frame, context } = harness(),
      registry = createGraphAnnotations(document(note()))
    const saved = captureSavedView(engine),
      state = registry.getState()
    const initial = resolveGraphAnnotations(frame(), context(), state, measure)
      .annotations[0].center
    engine.setViewport({ center: { x: 100, y: 0 }, zoom: 2 })
    engine.render()
    expect(
      resolveGraphAnnotations(frame(), context(), state, measure).annotations[0]
        .center
    ).not.toEqual(initial)
    restoreSavedView(engine, saved)
    engine.render()
    expect(
      resolveGraphAnnotations(frame(), context(), state, measure).annotations[0]
        .center
    ).toEqual(initial)
    expect(registry.getState()).toBe(state)
    engine.destroy()
  })
  it('uses shared text blocks for Canvas/SVG, bounds sessions and never publishes a detached live report', () => {
    const { engine, frame, context } = harness(),
      registry = createGraphAnnotations(document(note('n', 'two\nlines')))
    let measured = 0,
      invalidated = 0
    const layer = createGraphAnnotationLayer({
      id: 'notes',
      registry,
      sourceContext: context,
      measureText: (text) => {
        measured++
        return measure(text)
      }
    })
    const cleanups: (() => void)[] = []
    const layerContext: GraphLayerContext = {
      snapshot: frame(),
      viewport: frame().viewport,
      worldToScreen: (point) => point,
      screenToWorld: (point) => point,
      invalidate: () => {
        invalidated++
      }
    }
    layer.mount!({
      ...layerContext,
      signal: new AbortController().signal,
      onCleanup: (cleanup) => cleanups.push(cleanup)
    })
    const painted: { text: string; x: number; y: number }[] = []
    const canvas = {
      fillRect() {},
      fillText(text: string, x: number, y: number) {
        painted.push({ text, x, y })
      }
    } as unknown as CanvasRenderingContext2D
    layer.draw(canvas, layerContext)
    const count = measured
    const vector = layer.svg!(layerContext).filter(
      (primitive) => primitive.type === 'text'
    )
    expect(
      vector.map((primitive) => ({
        text: primitive.text,
        x: primitive.x,
        y: primitive.y
      }))
    ).toEqual(painted)
    expect(measured).toBe(count)
    layer.svg!({
      ...layerContext,
      snapshot: { ...frame(), nodes: [], edges: [] }
    })
    painted.length = 0
    layer.draw(canvas, layerContext)
    expect(painted).toEqual(
      vector.map((primitive) => ({
        text: primitive.text,
        x: primitive.x,
        y: primitive.y
      }))
    )
    expect(measured).toBe(count)
    expect(registry.getState().revision).toBe(0)
    registry.upsert(note('new'))
    expect(invalidated).toBe(1)
    cleanups.reverse().forEach((cleanup) => cleanup())
    registry.upsert(note('after-unmount'))
    expect(invalidated).toBe(1)
    layer.invalidateMeasurements()
    expect(invalidated).toBe(1)
    layer.svg!(layerContext)
    expect(measured).toBeGreaterThan(count)
    layer.dispose!()
    layer.dispose!()
    expect(() => layer.invalidateMeasurements()).toThrow()
    engine.destroy()
  })
  it('captures one immutable registry revision even if an app measurer publishes another', () => {
    const { engine, frame, context } = harness(),
      registry = createGraphAnnotations(document(note('n', 'Before')))
    let changed = false
    const result = resolveGraphAnnotations(
      frame(),
      context(),
      registry.getState(),
      (text) => {
        if (!changed) {
          changed = true
          registry.upsert(note('n', 'After'))
        }
        return measure(text)
      }
    )
    expect(result.revision).toBe(0)
    expect(result.annotations[0].annotation.text).toBe('Before')
    expect(result.annotations[0].textLayout!.fullText).toBe('Before')
    expect(registry.getState().revision).toBe(1)
    expect(registry.getState().annotations[0].text).toBe('After')
    engine.destroy()
  })
})
