// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createGraphStore } from '@graphspotlight/core'
import type { GraphRenderer, RenderSnapshot } from '@graphspotlight/renderer'
import {
  createMapAdapter,
  type MapAdapterOptions,
  type MapHost,
  type MapHostEvents
} from '@graphspotlight/adapter-maplibre/map'

type Place = { longitude: number; latitude: number }
type Way = { way?: unknown }
type Point = { x: number; y: number }
const WIDTH = 800
const HEIGHT = 600

for (const [name, value] of [
  ['clientWidth', WIDTH],
  ['clientHeight', HEIGHT]
] as const)
  Object.defineProperty(HTMLElement.prototype, name, {
    configurable: true,
    get: () => value
  })
HTMLElement.prototype.getBoundingClientRect = () =>
  new DOMRect(0, 0, WIDTH, HEIGHT)

const mercatorY = (latitude: number) =>
  0.5 - Math.atanh(Math.sin((latitude * Math.PI) / 180)) / (2 * Math.PI)

/** A Web Mercator map without a picture. */
class TestMap implements MapHost {
  element = document.createElement('div')
  camera = { longitude: 0, latitude: 0, zoom: 2, minZoom: 0, maxZoom: 24 }
  events: MapHostEvents | null = null
  get size() {
    return 256 * 2 ** this.camera.zoom
  }
  getCamera = () => this.camera
  project = ({ longitude, latitude }: Place) => ({
    x: WIDTH / 2 + ((longitude - this.camera.longitude) / 360) * this.size,
    y:
      HEIGHT / 2 +
      (mercatorY(latitude) - mercatorY(this.camera.latitude)) * this.size
  })
  unproject = () => ({ longitude: 0, latitude: 0 })
  moveTo(camera: Partial<Place & { zoom: number }>) {
    this.camera = { ...this.camera, ...camera }
    this.events?.move()
    this.events?.frame()
  }
  fitBounds() {}
  listen(events: MapHostEvents) {
    this.events = events
    return () => (this.events = null)
  }
  requestFrame() {
    this.events?.frame()
  }
}

class Recorder implements GraphRenderer<Place, Way> {
  last: RenderSnapshot<Place, Way> | null = null
  mount() {}
  unmount() {}
  resize() {}
  pick = () => null
  render(snapshot: RenderSnapshot<Place, Way>) {
    this.last = snapshot
  }
}

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function show(
  places: Record<string, readonly [number, number]>,
  edges: {
    source: string
    target: string
    way?: unknown
    style?: object
    label?: string
  }[],
  options: Partial<MapAdapterOptions<Place, Way, Recorder>> = {},
  /** By default the engine draws at once. */
  schedule = (draw: () => void): unknown => draw()
) {
  const map = new TestMap(),
    overlay = document.createElement('div')
  overlay.style.pointerEvents = 'none'
  document.body.append(map.element, overlay)
  const read = vi.fn((edge: { data?: Way }) => edge.data?.way as never)
  const adapter = createMapAdapter<Place, Way, Recorder>({
    binding: { id: 'places', read: (node) => node.data },
    edgeRoute: read,
    createRenderer: () => new Recorder(),
    ...options
  })
  const store = createGraphStore<Place, Way>({
    nodes: Object.entries(places).map(([id, [longitude, latitude]]) => ({
      id,
      data: { longitude, latitude },
      attributes: { radius: 5 }
    })),
    edges: edges.map(({ way, style, ...edge }, index) => ({
      id: index,
      directed: true,
      ...edge,
      data: { way },
      attributes: { ...style }
    }))
  })
  const engine = createGraphEngine<Place, Way>({
    store,
    renderer: adapter.renderer,
    renderScheduler: {
      schedule: (callback) => {
        schedule(() => callback(0))
        return 0
      },
      cancel() {}
    }
  })
  adapter.attach(engine, map)
  engine.mount(overlay)
  map.requestFrame()
  cleanups.push(() => {
    engine.destroy()
    adapter.dispose()
    document.body.replaceChildren()
  })
  return {
    map,
    adapter,
    store,
    engine,
    read,
    edges: () => {
      expect(adapter.getState()).toMatchObject({ status: 'ready' })
      return adapter.renderer.last!.edges
    }
  }
}

const lengthOf = (points: readonly Point[]) =>
  points
    .slice(1)
    .reduce(
      (sum, { x, y }, at) =>
        sum + Math.hypot(x - points[at]!.x, y - points[at]!.y),
      0
    )
const distanceTo = (points: readonly Point[], { x, y }: Point) =>
  Math.min(
    ...points.slice(1).map((to, at) => {
      const from = points[at]!,
        dx = to.x - from.x,
        dy = to.y - from.y,
        along = Math.max(
          0,
          Math.min(
            1,
            ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy || 1)
          )
        )
      return Math.hypot(x - from.x - along * dx, y - from.y - along * dy)
    })
  )

/** A winding way with many points, always the same. */
function windingWay(count: number): [number, number][] {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let bend = 0
  return Array.from({ length: count }, (_, at) => {
    bend = bend * 0.98 + (random() - 0.5) * 0.004
    const share = at / (count - 1)
    return [
      share * 20 + Math.sin(share * 40) * 0.6,
      50 + Math.sin(share * 9) * 4 + bend
    ]
  })
}

describe('edges along a route', () => {
  it('runs from node to node along the points, whichever way they are listed', () => {
    const way = [
      [1, 5],
      [10, 12],
      [19, 5]
    ]
    const places = { a: [0, 0], b: [20, 0] } as const
    const there = show(places, [
      { source: 'a', target: 'b', way },
      { source: 'a', target: 'b', way: [...way].reverse() },
      { source: 'a', target: 'b' }
    ])
    there.map.moveTo({ zoom: 5 })
    const [first, second, straight] = there.edges()
    const { project } = there.map
    const expected = [[0, 0], ...way, [20, 0]].map(([longitude, latitude]) =>
      project({ longitude: longitude!, latitude: latitude! })
    )
    for (const edge of [first!, second!]) {
      expect(edge.route).toHaveLength(5)
      for (const [at, point] of edge.route!.entries()) {
        expect(point.x).toBeCloseTo(expected[at]!.x, 6)
        expect(point.y).toBeCloseTo(expected[at]!.y, 6)
      }
      expect(edge.style.arrow.end).toBe(true)
    }
    expect(straight!.route).toHaveLength(2)
  })

  it.each([4, 6, 8, 11, 14, 17])(
    'draws few points and stays within a pixel of the route at zoom %i',
    (zoom) => {
      const way = windingWay(20000)
      const { map, edges } = show({ a: [0, 50], b: [20, 50] }, [
        { source: 'a', target: 'b', way }
      ])
      const [longitude, latitude] = way[9000]!
      map.moveTo({ zoom, longitude, latitude })
      const [edge] = edges()
      expect(edge!.route!.length).toBeLessThanOrEqual(250)
      const inView = way
        .map(([longitude, latitude]) => map.project({ longitude, latitude }))
        .filter(({ x, y }) => x > 0 && y > 0 && x < WIDTH && y < HEIGHT)
        // Next to a node the line goes straight to it.
        .filter((point) =>
          [edge!.sourcePoint, edge!.targetPoint].every(
            (end) => Math.hypot(point.x - end.x, point.y - end.y) > 40
          )
        )
      expect(inView.length).toBeGreaterThan(0)
      for (const point of inView.filter((_, at) => at % 7 === 0))
        expect(distanceTo(edge!.route!, point)).toBeLessThan(1)
    }
  )

  it('keeps the length while the map moves, so dashes and names stay in place', () => {
    const { map, edges } = show({ a: [0, 50], b: [20, 50] }, [
      { source: 'a', target: 'b', way: windingWay(5000) }
    ])
    const lengths = [2, 6, 10, 14, 19].map((longitude) => {
      map.moveTo({ zoom: 9, longitude, latitude: 50 })
      return lengthOf(edges()[0]!.route!)
    })
    for (const length of lengths) expect(length).toBeCloseTo(lengths[0]!, 2)
  })

  it('keeps hidden parts outside the view', () => {
    // Far to the left, up, and back: nothing of it may cut through the view.
    const { map, edges } = show({ a: [0, 0], b: [10, 0] }, [
      {
        source: 'a',
        target: 'b',
        way: [
          [-60, 0],
          [-62, 3],
          [-61, 6],
          [-60, 40],
          [0, 40],
          [5, 41],
          [10, 40]
        ]
      }
    ])
    map.moveTo({ zoom: 6 })
    const route = edges()[0]!.route!
    expect(distanceTo(route, { x: WIDTH / 2, y: HEIGHT / 4 })).toBeGreaterThan(
      HEIGHT / 4 - 1
    )
  })

  it('crosses the date line, also when the list goes on past 180', () => {
    for (const way of [
      [
        [170, 10],
        [-170, 10]
      ],
      [
        [170, 10],
        [190, 10]
      ]
    ]) {
      const { map, edges } = show({ a: [160, 0], b: [-160, 0] }, [
        { source: 'a', target: 'b', way }
      ])
      map.moveTo({ zoom: 3, longitude: 180 })
      expect(edges()).toHaveLength(1)
      expect(edges()[0]!.route).toHaveLength(4)
      map.moveTo({ zoom: 3, longitude: 0 })
      const [out, back] = edges()
      expect(edges()).toHaveLength(2)
      expect(out!.route!.at(-1)!.x).toBeCloseTo(WIDTH / 2 + map.size / 2)
      expect(back!.route![0]!.x).toBeCloseTo(WIDTH / 2 - map.size / 2)
      expect(out!.route!.at(-1)!.y).toBeCloseTo(back!.route![0]!.y)
      expect([out!.style.arrow.end, back!.style.arrow.end]).toEqual([
        false,
        true
      ])
    }
  })

  it('goes straight when the nodes cover the route', () => {
    const { map, edges } = show({ a: [0, 0], b: [0.2, 0] }, [
      { source: 'a', target: 'b', way: [[0.1, 0.05]] }
    ])
    map.moveTo({ zoom: 3 })
    expect(edges()[0]!.route).toHaveLength(2)
    map.moveTo({ zoom: 14 })
    expect(edges()[0]!.route).toHaveLength(3)
  })

  it('draws a round trip from a node back to itself', () => {
    const { map, edges } = show({ a: [0, 0] }, [
      {
        source: 'a',
        target: 'a',
        way: [
          [5, 5],
          [10, 0],
          [5, -5]
        ]
      }
    ])
    map.moveTo({ zoom: 6 })
    expect(edges()[0]!.route).toHaveLength(5)
  })

  it('names what is wrong with a route and draws a straight line', () => {
    const { adapter, edges } = show({ a: [0, 0], b: [20, 0] }, [
      { source: 'a', target: 'b', way: 'north' },
      { source: 'a', target: 'b', way: [{ longitude: 1, latitude: 2 }] },
      {
        source: 'a',
        target: 'b',
        way: [
          [1, 2],
          [3, 91]
        ]
      },
      { source: 'a', target: 'b', way: [] }
    ])
    expect(edges().map((edge) => edge.route!.length)).toEqual([2, 2, 2, 2])
    expect(
      adapter.getState().routeIssues.map(({ id, message }) => [id, message])
    ).toEqual([
      [0, expect.stringContaining('geometry.coordinates')],
      [
        1,
        expect.stringContaining(
          'Point 0 of the route must be [longitude, latitude]'
        )
      ],
      [2, expect.stringContaining('latitude 91')]
    ])
  })

  it('reads a route once until its edge changes or the app asks', () => {
    const { map, store, read, adapter, edges } = show(
      { a: [0, 0], b: [20, 0] },
      [
        { source: 'a', target: 'b', way: [[10, 10]] },
        { source: 'b', target: 'a', way: [[10, -10]] }
      ]
    )
    expect(read).toHaveBeenCalledTimes(2)
    map.moveTo({ zoom: 4 })
    store.updateNodeData('a', { longitude: 1, latitude: 0 })
    map.requestFrame()
    expect(read).toHaveBeenCalledTimes(2)
    store.updateEdgeData(0, { way: [[10, 20]] })
    map.requestFrame()
    expect(read).toHaveBeenCalledTimes(3)
    expect(edges()[0]!.route![1]!.y).toBeCloseTo(
      map.project({ longitude: 10, latitude: 20 }).y
    )
    adapter.refresh()
    map.requestFrame()
    expect(read).toHaveBeenCalledTimes(5)
  })

  it('refuses more points than the limit allows', () => {
    const { adapter } = show(
      { a: [0, 0], b: [20, 0] },
      [{ source: 'a', target: 'b', way: windingWay(100) }],
      { presentationLimits: { maxRoutePoints: 99 } }
    )
    expect(adapter.getState()).toMatchObject({
      status: 'suspended',
      reason: 'route-point-budget'
    })
    expect(() =>
      createMapAdapter({
        binding: { id: 'x', read: () => null },
        edgeRoute: [] as never
      })
    ).toThrow('edgeRoute must be a function.')
  })

  it('puts the name on the longest part of a route that the world border cuts', () => {
    const { map, edges, adapter } = show({ a: [179, 0], b: [-100, 0] }, [
      {
        source: 'a',
        target: 'b',
        way: [
          [-170, 9],
          [-130, 9]
        ],
        label: 'Cable'
      }
    ])
    map.moveTo({ zoom: 2, longitude: 0 })
    const [short, long] = edges()
    expect(lengthOf(short!.route!)).toBeLessThan(lengthOf(long!.route!))
    const { labels, theme } = adapter.renderer.last!
    expect(labels.map(({ ownerKey }) => ownerKey)).toEqual([long!.key])
    // The map shows through, so names bring the background of the theme along.
    expect(theme.backgroundColor).toBe('rgba(0,0,0,0)')
    expect(theme.labelHaloColor).toMatch(/^#/)
  })

  it('shows layers that fit on a map, which can place things while they draw', () => {
    let place: (() => void) | undefined
    class Layers extends Recorder {
      addLayer = () => ({ enabled: true, disposed: false, dispose() {} })
      override render(snapshot: RenderSnapshot<Place, Way>) {
        super.render(snapshot)
        place?.()
      }
    }
    const { map, adapter } = show({ a: [0, 0], b: [20, 0] }, [], {
      createRenderer: () => new Layers()
    })
    const add = (id: string, fitsMaps?: boolean) =>
      adapter.renderer.addLayer!({
        id,
        type: 'canvas',
        order: 'overlay',
        fitsMaps,
        draw() {}
      } as never)
    const seen: Point[] = []
    place = () =>
      seen.push(adapter.projectGeo({ longitude: 10, latitude: 0 }) as Point)
    add('rings', true)
    map.moveTo({ longitude: 10 })
    expect(adapter.getState().status).toBe('ready')
    expect(seen.at(-1)).toEqual({ x: WIDTH / 2, y: HEIGHT / 2 })
    add('unknown')
    map.moveTo({ longitude: 11 })
    expect(adapter.getState().reason).toBe('unlisted-layer')
  })

  it('keeps a click right after a hover while the map repaints on its own', () => {
    const waiting: (() => void)[] = []
    class Picking extends Recorder {
      override pick = ((
        point: Point,
        { edges }: RenderSnapshot<Place, Way>
      ) => ({
        type: 'edge',
        edgeId: edges[0]!.id,
        edge: edges[0],
        screenPoint: point,
        worldPoint: point,
        distance: 0
      })) as never
    }
    const { map, adapter } = show(
      { a: [0, 0], b: [20, 0] },
      [{ source: 'a', target: 'b' }],
      { createRenderer: () => new Picking() },
      (callback) => waiting.push(callback)
    )
    waiting.splice(0).forEach((run) => run())
    map.requestFrame()
    const onEdgeClick = vi.fn()
    adapter.attachInput({
      surface: document.body.lastElementChild as HTMLElement,
      callbacks: () => ({ onEdgeClick })
    })
    const event = (type: string) => {
      const event = new MouseEvent(type, { button: 0, buttons: 0 })
      map.element.dispatchEvent(event)
      return event
    }
    const point = { x: 410, y: 300 }
    map.events!.hover(point, event('mousemove'))
    // The hover still waits to be drawn, but the map paints, as with moving dots.
    adapter.renderer.invalidate?.()
    map.events!.frame()
    map.events!.click(point, event('click'))
    expect(onEdgeClick).toHaveBeenCalledTimes(1)
  })
})
