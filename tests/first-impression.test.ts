import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  startInitialLayout,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveRenderLabelLayouts,
  resolveVisibleLabelIds,
  type GraphRenderer,
  type NodeStyleInput,
  type PositionedRenderLabel,
  type RenderLabelLayoutOptions,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const measure = (text: string) => ({ width: text.length * 6.5 })
const WIDTH = 900
const HEIGHT = 600

function harness(options: GraphEngineOptions) {
  let latest: RenderSnapshot | undefined
  const renderer: GraphRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render: (snapshot) => {
      latest = snapshot
    },
    pick: () => null
  }
  const engine = createGraphEngine({
    viewport: createViewport({ width: WIDTH, height: HEIGHT }),
    ...options,
    renderer
  })
  return {
    engine,
    frame() {
      engine.render()
      return latest!
    }
  }
}

function snapshotOf(options: GraphEngineOptions, zoom = 1): RenderSnapshot {
  const { engine, frame } = harness({
    ...options,
    viewport: createViewport({ width: WIDTH, height: HEIGHT, zoom })
  })
  const snapshot = frame()
  engine.destroy()
  return snapshot
}

/** A host whose Canvas notes the circles it draws. */
function recordingContainer() {
  const circles: { radius: number; stroke: number }[] = []
  let radius = 0
  const context = new Proxy(
    {
      measureText: (text: string) => ({ width: text.length * 6.5 }),
      arc: (_x: number, _y: number, r: number) => {
        radius = r
      },
      stroke: () => {
        if (radius > 0) circles.push({ radius, stroke: context.lineWidth })
        radius = 0
      }
    } as unknown as CanvasRenderingContext2D,
    { get: (target, key) => Reflect.get(target, key) ?? (() => undefined) }
  )
  const createElement = () => ({
    style: {},
    setAttribute() {},
    getContext: () => context
  })
  return {
    circles,
    container: {
      style: {},
      appendChild() {},
      removeChild() {},
      ownerDocument: { createElement }
    } as unknown as HTMLElement
  }
}

const styled = (style: NodeStyleInput) => ({ 'graphora:style': style })

const layoutLabels = (
  snapshot: RenderSnapshot,
  options?: RenderLabelLayoutOptions
) => resolveRenderLabelLayouts(snapshot, measure, options).labels

const texts = (snapshot: RenderSnapshot, options?: RenderLabelLayoutOptions) =>
  layoutLabels(snapshot, options).map(({ text }) => text)

describe('small nodes', () => {
  const pair = (style: NodeStyleInput = {}) => ({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 }, attributes: styled(style) },
        { id: 'b', position: { x: 2000, y: 0 }, attributes: styled(style) }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    }
  })
  /** The first node as Canvas and SVG draw it, in CSS pixels. */
  const drawn = (style: NodeStyleInput, zoom: number) => {
    const { container, circles } = recordingContainer()
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    renderer.mount(container)
    renderer.resize({ width: WIDTH, height: HEIGHT })
    renderer.render(snapshotOf(pair({ radius: 10, ...style }), zoom))
    const { svg } = renderer.exportSvg()
    const [, right, outline] =
      /<path d="M([\d.]+) [^>]*stroke="#ffffff" stroke-width="([\d.]+)"/.exec(
        svg
      )!
    const canvas = circles[0]
    renderer.destroy()
    return {
      canvas,
      svg: { radius: Number(right) - WIDTH / 2, stroke: Number(outline) }
    }
  }

  it('stay four pixels large with an outline that fits them', () => {
    const { canvas, svg } = drawn({ strokeWidth: 3 }, 0.05)
    expect(canvas).toEqual({ radius: 2, stroke: 2 })
    expect(svg).toEqual(canvas)
  })

  it('look as before once they are large enough', () => {
    const { canvas, svg } = drawn({ strokeWidth: 3 }, 0.5)
    expect(canvas).toEqual({ radius: 5, stroke: 3 })
    expect(svg).toEqual(canvas)
  })

  it('follow the smallest size of the application', () => {
    expect(drawn({ minSize: 9, strokeWidth: 3 }, 0.05).canvas).toEqual({
      radius: 4.5,
      stroke: 3
    })
    const exact = drawn({ minSize: 0, strokeWidth: 3 }, 0.05).canvas
    expect(exact.radius).toBe(1)
    expect(exact.stroke).toBe(3)
  })

  it.each([
    [0.05, 'node'],
    [1, 'edge']
  ])('win over an edge near the pointer at zoom %s', (zoom, type) => {
    const snapshot = snapshotOf(pair({ radius: 10, strokeWidth: 2 }), zoom)
    const away = zoom === 1 ? 17 : 5
    const renderer = new CanvasGraphRenderer()
    expect(
      renderer.pick({ x: WIDTH / 2 + away, y: HEIGHT / 2 }, snapshot)
    ).toMatchObject({ type })
  })

  it('leave the pointer to an edge farther away', () => {
    const snapshot = snapshotOf(pair({ radius: 10 }), 0.05)
    const renderer = new CanvasGraphRenderer()
    expect(
      renderer.pick({ x: WIDTH / 2 + 20, y: HEIGHT / 2 }, snapshot)
    ).toMatchObject({ type: 'edge' })
  })
})

describe('names of important nodes', () => {
  // All names want the same place.
  const crowd = (styles: readonly NodeStyleInput[], edges = [] as string[]) =>
    snapshotOf({
      graph: {
        nodes: styles.map((style, index) => ({
          id: `n${index}`,
          label: `Node ${index}`,
          position: { x: index * 4, y: 0 },
          attributes: styled(style)
        })),
        edges: edges.map((pair, index) => {
          const [source, target] = pair.split('-')
          return { id: `e${index}`, source, target }
        })
      }
    })
  const modes: (RenderLabelLayoutOptions | undefined)[] = [
    undefined,
    { mode: 'automatic' },
    { mode: 'placement', maxPlacementMs: 10_000 }
  ]

  it.each(modes)('larger nodes win (%o)', (options) => {
    const [first] = texts(
      crowd([{ radius: 6 }, { radius: 12 }, { radius: 6 }]),
      options
    )
    expect(first).toBe('Node 1')
  })

  it('nodes with more edges win among equals', () => {
    const [first] = texts(crowd([{}, {}, {}], ['n0-n2', 'n1-n2']))
    expect(first).toBe('Node 2')
  })

  it.each(modes)('a style rule can decide (%o)', (options) => {
    const { engine, frame } = harness({
      graph: {
        nodes: [0, 1, 2].map((index) => ({
          id: `n${index}`,
          label: `Node ${index}`,
          position: { x: index * 4, y: 0 },
          attributes: styled({ radius: index === 0 ? 20 : 8 })
        })),
        edges: []
      },
      styleRules: {
        nodes: [
          {
            id: 'important',
            when: ({ id }) => id === 'n2',
            appearance: { label: { priority: 5 } }
          }
        ]
      }
    })
    const snapshot = frame()
    engine.destroy()
    expect(texts(snapshot, options)[0]).toBe('Node 2')
  })

  it.each([100, 1000, 5000])('some show in a fitted graph of %s nodes', (n) => {
    const side = Math.ceil(Math.sqrt(n))
    const hub = (side + 1) * Math.floor(side / 2)
    const graph = {
      nodes: Array.from({ length: n }, (_, index) => ({
        id: `n${index}`,
        label: `Node ${index}`,
        position: {
          x: (index % side) * 90,
          y: Math.floor(index / side) * 90
        }
      })),
      edges: Array.from({ length: 30 }, (_, index) => ({
        id: `e${index}`,
        source: `n${hub}`,
        target: `n${index}`
      }))
    }
    const { engine, frame } = harness({ graph })
    engine.fitToView()
    const snapshot = frame()
    engine.destroy()
    const shown = resolveVisibleLabelIds(snapshot)
    expect(shown.length).toBeGreaterThanOrEqual(3)
    expect(shown[0]).toBe(`node:n${hub}:label`)
    expect(resolveVisibleLabelIds(snapshot, { minZoom: 1 })).toEqual([])
  })

  it('large nodes keep their names when the graph is zoomed out', () => {
    const graph = {
      nodes: Array.from({ length: 40 }, (_, index) => ({
        id: `n${index}`,
        label: `Node ${index}`,
        position: { x: (index % 8) * 1000, y: Math.floor(index / 8) * 1000 },
        attributes: styled({ radius: index < 20 ? 100 : 10 })
      })),
      edges: []
    }
    const snapshot = snapshotOf({ graph }, 0.1)
    const shown = new Set(
      texts({
        ...snapshot,
        viewport: { ...snapshot.viewport, center: { x: 3500, y: 2000 } }
      })
    )
    for (let index = 0; index < 20; index++)
      expect(shown).toContain(`Node ${index}`)
  })
})

describe('edge labels in a small graph', () => {
  // A tree of 15 nodes with short names and labels.
  const parents = [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 5, 6, 8, 9]
  const words = ['uses', 'owns', 'reads', 'calls', 'part of', 'pays', 'knows']
  const graph = {
    nodes: Array.from({ length: 15 }, (_, index) => ({
      id: `n${index}`,
      label: `Service ${index}`
    })),
    edges: parents.map((parent, index) => ({
      id: `e${index}`,
      source: `n${parent}`,
      target: `n${index + 1}`,
      label: words[index % words.length]
    }))
  }
  const box = ({
    screenPoint: { x, y },
    textLayout
  }: PositionedRenderLabel) => ({
    left: x - textLayout.width / 2,
    right: x + textLayout.width / 2,
    top: y - textLayout.height / 2,
    bottom: y + textLayout.height / 2
  })
  type Box = ReturnType<typeof box>
  const overlap = (a: Box, b: Box) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

  function expectReadable(snapshot: RenderSnapshot) {
    const labels = layoutLabels(snapshot)
    const shown = labels.filter(({ ownerType }) => ownerType === 'edge')
    expect(shown.length).toBeGreaterThanOrEqual(0.9 * graph.edges.length)
    const { center, zoom } = snapshot.viewport
    const bodies = snapshot.nodes.map(({ position, style }) => {
      const x = WIDTH / 2 + (position.x - center.x) * zoom
      const y = HEIGHT / 2 + (position.y - center.y) * zoom
      const reach = style.radius * zoom
      return {
        left: x - reach,
        right: x + reach,
        top: y - reach,
        bottom: y + reach
      }
    })
    for (const label of shown) {
      for (const body of bodies) expect(overlap(box(label), body)).toBe(false)
      for (const other of labels)
        if (other !== label) expect(overlap(box(label), box(other))).toBe(false)
    }
  }
  const fit = { padding: 40, maxZoom: 1.25 }

  it('fit into the automatic layout', async () => {
    const { engine, frame } = harness({ graph })
    await startInitialLayout(engine, { fitToView: fit })!.finished
    expectReadable(frame())
    engine.destroy()
  })

  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'fit into a hierarchy from %s',
    async (direction) => {
      const { engine, frame } = harness({ graph })
      await engine.startLayout(createHierarchicalLayout({ direction }), {
        fitToView: fit
      }).finished
      expectReadable(frame())
      engine.destroy()
    }
  )

  it('show below zoom 1 only where the edge is long enough', () => {
    const edge = (length: number) => ({
      graph: {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: length, y: 0 } }
        ],
        edges: [{ id: 'ab', source: 'a', target: 'b', label: 'part of' }]
      }
    })
    expect(texts(snapshotOf(edge(300), 0.5))).toEqual(['part of'])
    expect(texts(snapshotOf(edge(120), 0.5))).toEqual([])
    const crowd = snapshotOf(edge(300), 0.5)
    const many = Array.from({ length: 201 }, () => crowd.edges[0])
    expect(texts({ ...crowd, edges: many })).toEqual([])
    expect(texts(snapshotOf(edge(1200), 0.2))).toEqual([])
    expect(texts(snapshotOf(edge(300), 0.5), { edgeMinZoom: 1 })).toEqual([])
  })
})
