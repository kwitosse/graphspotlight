import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  resolveEdgeGeometries,
  resolveRenderLabelLayouts,
  type NodeStyleInput,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { largestNodeSize } from '@graphspotlight/renderer/internal'

const WIDTH = 900
const HEIGHT = 600
const CENTER = { x: WIDTH / 2, y: HEIGHT / 2 }

function snapshotOf(options: GraphEngineOptions, zoom: number): RenderSnapshot {
  let latest: RenderSnapshot | undefined
  const engine = createGraphEngine({
    ...options,
    viewport: createViewport({
      width: WIDTH,
      height: HEIGHT,
      zoom,
      maxZoom: 100
    }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => {
        latest = snapshot
      },
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  return latest!
}

const styled = (style: object) => ({ 'graphora:style': style })

/** One node in the middle of the page, another one to its right. */
const pair = (style: NodeStyleInput, edge: object = {}) => ({
  graph: {
    nodes: [
      {
        id: 'a',
        label: 'Name',
        position: { x: 0, y: 0 },
        attributes: styled({ radius: 10, strokeWidth: 2, ...style })
      },
      {
        id: 'b',
        position: { x: 100, y: 0 },
        attributes: styled({ radius: 10, strokeWidth: 2, ...style })
      }
    ],
    edges: [{ id: 'e', source: 'a', target: 'b', ...edge }]
  }
})

const distance = (point: ScreenPoint, from: ScreenPoint = CENTER) =>
  Math.hypot(point.x - from.x, point.y - from.y)

/** The first node as SVG draws it. */
function exportedRadius(style: NodeStyleInput, zoom: number): number {
  const context = new Proxy(
    { measureText: () => ({ width: 20 }) },
    { get: (target, key) => Reflect.get(target, key) ?? (() => undefined) }
  )
  const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
  renderer.mount({
    style: {},
    appendChild() {},
    removeChild() {},
    ownerDocument: {
      createElement: () => ({
        style: {},
        setAttribute() {},
        getContext: () => context
      })
    }
  } as unknown as HTMLElement)
  renderer.resize({ width: WIDTH, height: HEIGHT })
  renderer.render(snapshotOf(pair(style), zoom))
  const { svg } = renderer.exportSvg()
  renderer.destroy()
  const [, right] = /<path d="M([\d.]+) [^>]*stroke-width="2"/.exec(svg)!
  return Number(right) - CENTER.x
}

describe('the largest size of nodes', () => {
  it.each([
    [1, 10],
    [2, 20],
    [3, 20],
    [8, 20]
  ])('holds them back at zoom %s', (zoom, radius) => {
    const [node] = resolveBodies(snapshotOf(pair({ maxSize: 40 }), zoom))
    expect(node).toBeCloseTo(radius)
    expect(exportedRadius({ maxSize: 40 }, zoom)).toBeCloseTo(radius, 1)
  })

  it('is less than the smallest size if both fit nothing else', () => {
    const [node] = resolveBodies(
      snapshotOf(pair({ maxSize: 10, minSize: 30 }), 4)
    )
    expect(node).toBeCloseTo(15)
  })

  it.each([
    [{}, 2, 20],
    [{}, 6, 20],
    [{ icon: 'server' }, 6, 20],
    // Still limited, but by the smallest size.
    [{ minSize: 60 }, 6, 30],
    [{ maxSize: 0 }, 6, 60],
    [{ image: '/face.png' }, 6, 60],
    [{ image: 'none' }, 6, 20],
    // In a graph with a much smaller unit, a pixel says nothing.
    [{ radius: 0.5 }, 60, 30]
  ])(
    'is twice the size of plain nodes: %j at zoom %s',
    (style, zoom, radius) => {
      const [node] = resolveBodies(snapshotOf(pair(style), zoom))
      expect(node).toBeCloseTo(radius)
    }
  )

  it('does not hold back closed groups', () => {
    const { graph } = pair({})
    const snapshot = snapshotOf(
      {
        graph: {
          nodes: [...graph.nodes, { id: 'c', position: { x: 0, y: 90 } }],
          edges: graph.edges
        },
        viewGroups: {
          groups: [{ id: 'g', label: 'Group', nodeIds: ['a', 'c'] }],
          collapsedGroupIds: ['g']
        }
      },
      6
    )
    const group = snapshot.nodes.find(({ id }) => id !== 'b')!
    expect(largestNodeSize(group)).toBe(Infinity)
  })

  it('does not hold back nodes with a size of their own', () => {
    const snapshot = snapshotOf(
      {
        graph: {
          nodes: [
            {
              id: 'a',
              position: { x: 0, y: 0 },
              attributes: {
                ...styled({ maxSize: 40 }),
                [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 60, height: 20 }
              }
            },
            { id: 'b', position: { x: 100, y: 0 } }
          ],
          edges: [{ id: 'e', source: 'a', target: 'b' }]
        }
      },
      4
    )
    expect(snapshot.nodes[0]!.boundary).toBe('rectangle')
    expect(resolveBodies(snapshot)[0]).toBeCloseTo(120)
  })

  it.each([
    ['line', {}],
    ['curve', { shape: 'curve' }],
    ['curve-horizontal', { shape: 'curve-horizontal' }]
  ])('lets a %s end at the drawn border', (_, style) => {
    const snapshot = snapshotOf(
      pair({ maxSize: 40 }, { attributes: styled(style) }),
      6
    )
    const geometry = resolveEdgeGeometries(snapshot).get(
      snapshot.edges[0]!.key
    )!
    if (geometry.kind === 'loop') throw new Error('Not a loop')
    expect(distance(geometry.source)).toBeCloseTo(20)
    expect(
      distance(geometry.target, { x: CENTER.x + 600, y: CENTER.y })
    ).toBeCloseTo(20)
  })

  it('keeps a loop at the drawn border', () => {
    const snapshot = snapshotOf(pair({ maxSize: 40 }, { target: 'a' }), 6)
    const geometry = resolveEdgeGeometries(snapshot).get(
      snapshot.edges[0]!.key
    )!
    expect(distance(geometry.target)).toBeCloseTo(20)
  })

  it.each([
    ['anchor', { sourceAnchor: { x: 6, y: -8 } }],
    [
      'route',
      {
        route: [
          { x: 6, y: -8 },
          { x: 50, y: -40 },
          { x: 100, y: 0 }
        ]
      }
    ]
  ])('takes the start of an edge with an %s along', (_, extra) => {
    const snapshot = snapshotOf(pair({ maxSize: 40 }), 6)
    const [edge] = snapshot.edges
    const geometry = resolveEdgeGeometries({
      ...snapshot,
      edges: [{ ...edge!, ...extra }]
    }).get(edge!.key)!
    if (geometry.kind === 'loop') throw new Error('Not a loop')
    expect(distance(geometry.source)).toBeCloseTo(20, 0)
  })

  it('leaves the space around a node to the canvas and its edges', () => {
    const snapshot = snapshotOf(pair({ maxSize: 40 }), 6)
    const pick = (x: number, y: number) =>
      new CanvasGraphRenderer().pick(
        { x: CENTER.x + x, y: CENTER.y + y },
        snapshot
      )
    expect(pick(0, 18)).toMatchObject({ type: 'node' })
    expect(pick(0, 30)?.type).not.toBe('node')
    expect(pick(30, 0)).toMatchObject({ type: 'edge' })
  })

  it('keeps the name next to the node', () => {
    const below = (zoom: number) =>
      resolveRenderLabelLayouts(
        snapshotOf(pair({ maxSize: 40 }), zoom),
        (text) => ({ width: text.length * 7 })
      ).labels[0]!.screenPoint.y
    expect(below(8)).toBeCloseTo(below(2))
  })

  it('refuses a style rule without a number', () => {
    expect(() =>
      createGraphEngine({
        styleRules: { node: [{ style: { maxSize: '40px' } }] }
      } as never)
    ).toThrow()
  })
})

/** Half the width of the nodes, from where a straight edge ends. */
function resolveBodies(snapshot: RenderSnapshot): number[] {
  const geometry = resolveEdgeGeometries(snapshot).get(snapshot.edges[0]!.key)!
  if (geometry.kind !== 'line') throw new Error('Not a line')
  return [distance(geometry.source)]
}
