import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveEdgeGeometries,
  type GraphRenderer,
  type RenderSnapshot,
  type StyleTransitionChannel
} from '@graphspotlight/renderer'
import {
  EDGE_VERTEX_FLOATS,
  NODE_INSTANCE_FLOATS,
  WEBGL_RENDERER_CAPABILITIES,
  WebGLGraphRenderer,
  buildWebGLScene,
  createColorResolver,
  createGraphRenderer,
  detectUnsupportedFeatures,
  isWebGL2Available,
  parseSerializedColor,
  rendererWebGLPackageInfo
} from '@graphspotlight/renderer-webgl'

const colors = createColorResolver(undefined)

function capture(
  graph: GraphEngineOptions['graph'],
  extra: Partial<GraphEngineOptions> = {}
) {
  const frames: RenderSnapshot[] = []
  const renderer: GraphRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render(snapshot) {
      frames.push(snapshot)
    },
    pick: () => null
  }
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({ width: 400, height: 300 }),
    ...extra
  })
  const current = () => {
    engine.render()
    return frames.at(-1)!
  }
  return { engine, frames, current }
}

const triangle: NonNullable<GraphEngineOptions['graph']> = {
  nodes: [
    { id: 'a', position: { x: -80, y: 0 } },
    {
      id: 'b',
      position: { x: 80, y: 0 },
      attributes: { 'graphora:style': { shape: 'square' as const } }
    },
    {
      id: 'c',
      position: { x: 0, y: 70 },
      attributes: {
        'graphora:style': { shape: 'diamond' as const, opacity: 0.5 }
      }
    }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b', directed: true },
    {
      id: 'bc',
      source: 'b',
      target: 'c',
      attributes: { 'graphora:style': { curved: true } }
    },
    { id: 'cc', source: 'c', target: 'c' }
  ]
}

describe('@graphspotlight/renderer-webgl', () => {
  it('declares a renderer-area package', () => {
    expect(rendererWebGLPackageInfo).toEqual({
      name: '@graphspotlight/renderer-webgl',
      area: 'renderer'
    })
  })

  it('parses serialized Canvas colors', () => {
    expect(parseSerializedColor('#ff0000')).toEqual([1, 0, 0, 1])
    expect(parseSerializedColor('#0f08')).toEqual([0, 1, 0, 136 / 255])
    expect(parseSerializedColor('rgba(0, 0, 255, 0.25)')).toEqual([
      0, 0, 1, 0.25
    ])
    expect(parseSerializedColor('rgb(255 0 0 / 50%)')).toEqual([1, 0, 0, 0.5])
    expect(parseSerializedColor('transparent')).toEqual([0, 0, 0, 0])
    expect(parseSerializedColor('rebeccapurple')).toBeNull()
    expect(colors('not-a-color')).toEqual([0, 0, 0, 1])
  })

  it('reads colors that the browser does not serialize as rgb from a pixel', () => {
    let fillStyle = ''
    const context = {
      get fillStyle() {
        return fillStyle
      },
      set fillStyle(value: string) {
        // Browsers ignore what they cannot parse.
        if (value !== 'nonsense') fillStyle = value
      },
      clearRect() {},
      fillRect() {},
      getImageData: () => ({ data: [0, 191, 84, 255] })
    }
    const resolve = createColorResolver({
      createElement: () => ({ getContext: () => context })
    } as unknown as Document)
    expect(resolve('oklch(0.7 0.2 150)')).toEqual([0, 191 / 255, 84 / 255, 1])
    expect(resolve('nonsense')).toEqual([0, 0, 0, 1])
  })

  it('builds node instances in screen pixels with shared body extents', () => {
    const { current } = capture(triangle)
    const snapshot = current()
    const scene = buildWebGLScene(snapshot, colors)
    expect(scene.unsupported).toEqual([])
    expect(scene.nodeCount).toBe(3)
    expect(scene.nodes.length).toBe(3 * NODE_INSTANCE_FLOATS)
    snapshot.nodes.forEach((node, index) => {
      const base = index * NODE_INSTANCE_FLOATS
      const { viewport } = snapshot
      expect(scene.nodes[base]).toBeCloseTo(
        (node.position.x - viewport.center.x) * viewport.zoom +
          viewport.width / 2,
        4
      )
      expect(scene.nodes[base + 2]).toBeCloseTo(node.radius * viewport.zoom, 4)
    })
    const shapes = [0, 1, 2].map(
      (index) => scene.nodes[index * NODE_INSTANCE_FLOATS + 4]
    )
    expect(shapes).toEqual([0, 1, 2])
    const opacity = scene.nodes[2 * NODE_INSTANCE_FLOATS + 9]
    expect(opacity).toBeCloseTo(0.5, 5)
  })

  it('tessellates lines, curves, loops and markers from the shared geometry', () => {
    const { current } = capture(triangle)
    const snapshot = current()
    const scene = buildWebGLScene(snapshot, colors)
    expect(scene.edgeVertexCount % 3).toBe(0)
    expect(scene.edges.length).toBe(scene.edgeVertexCount * EDGE_VERTEX_FLOATS)
    // line (6) + arrow (3) + curve and loop segments
    expect(scene.edgeVertexCount).toBeGreaterThan(6 + 3 + 4 * 6 + 6 * 6)
    const geometry = resolveEdgeGeometries(snapshot).get(
      snapshot.edges.find((edge) => edge.id === 'ab')!.key
    )!
    expect(geometry.kind).toBe('line')
    // every vertex stays near the edge envelope of the viewport
    for (let i = 0; i < scene.edges.length; i += EDGE_VERTEX_FLOATS) {
      expect(Number.isFinite(scene.edges[i])).toBe(true)
      expect(Number.isFinite(scene.edges[i + 1])).toBe(true)
      expect(scene.edges[i + 5]).toBeGreaterThan(0)
    }
  })

  it('skips hidden and transparent items like Canvas', () => {
    const { current } = capture({
      nodes: [
        {
          id: 'a',
          position: { x: 0, y: 0 },
          attributes: { 'graphora:style': { visible: false } }
        },
        {
          id: 'b',
          position: { x: 40, y: 0 },
          attributes: { 'graphora:style': { opacity: 0 } }
        }
      ],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          attributes: { 'graphora:style': { visible: false } }
        }
      ]
    })
    const scene = buildWebGLScene(current(), colors)
    expect(scene.nodeCount).toBe(0)
    expect(scene.edgeVertexCount).toBe(0)
  })

  it('reports dashed strokes as a Canvas fallback feature', () => {
    const { current } = capture({
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 50, y: 0 } }
      ],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          attributes: { 'graphora:style': { strokeDash: [4, 2] } }
        }
      ]
    })
    expect(detectUnsupportedFeatures(current())).toEqual(['edge-dash'])
  })

  it('writes resolved selection colors to WebGL buffers and keeps dashed selection on the Canvas path', () => {
    const { current, engine } = capture(
      {
        nodes: [
          { id: 'a', position: { x: -50, y: 0 } },
          { id: 'b', position: { x: 50, y: 0 } }
        ],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      },
      {
        interactionStyles: {
          selection: {
            node: { fill: '#ff00ff', opacity: 0.5, haloWidth: 0 },
            edge: { stroke: '#00ffff', strokeWidth: 4, haloWidth: 0 }
          }
        }
      }
    )
    try {
      engine.setInteractionState({
        selectedNodeIds: ['a'],
        selectedEdgeIds: ['ab']
      })
      const frame = current()
      const scene = buildWebGLScene(frame, colors)
      const nodeIndex = frame.nodes.findIndex(({ id }) => id === 'a')
      const base = nodeIndex * NODE_INSTANCE_FLOATS
      expect([...scene.nodes.slice(base + 6, base + 10)]).toEqual([
        1, 0, 1, 0.5
      ])
      expect([...scene.edges.slice(2, EDGE_VERTEX_FLOATS)]).toEqual([
        0, 1, 1, 1
      ])
      expect(scene.unsupported).toEqual([])

      const [edge] = frame.edges
      expect(
        detectUnsupportedFeatures({
          ...frame,
          edges: [{ ...edge, style: { ...edge.style, strokeDash: [4, 2] } }]
        })
      ).toEqual(['edge-dash'])
    } finally {
      engine.destroy()
    }
  })

  it('keeps custom visuals and style transitions explicit to the Canvas renderer, without a label transition channel', () => {
    const webgl = new WebGLGraphRenderer({ disableWebGL: true })
    expect(webgl).not.toHaveProperty('setVisuals')
    expect(webgl).not.toHaveProperty('setStyleTransitions')
    expect(webgl).not.toHaveProperty('frame')
    webgl.destroy()

    const canvas = new CanvasGraphRenderer()
    expect(typeof canvas.setVisuals).toBe('function')
    expect(() =>
      canvas.setStyleTransitions({
        enabled: true,
        channels: ['label.fill' as StyleTransitionChannel]
      })
    ).toThrow(/style transition channels/i)
    canvas.destroy()
  })

  it('keeps Canvas as the default and degrades without a document', () => {
    expect(isWebGL2Available(undefined)).toBe(false)
    expect(createGraphRenderer()).toBeInstanceOf(CanvasGraphRenderer)
    expect(createGraphRenderer({ renderer: 'auto' })).toBeInstanceOf(
      CanvasGraphRenderer
    )
    expect(createGraphRenderer({ renderer: 'webgl' }).constructor.name).toBe(
      'WebGLGraphRenderer'
    )
  })

  it('hands custom visuals to the Canvas renderer', () => {
    const asked: unknown[] = []
    const renderer = createGraphRenderer({
      visuals: {
        node: ({ id }) => {
          asked.push(id)
          return null
        }
      }
    })
    const { current } = capture(triangle)
    renderer.pick({ x: 200, y: 150 }, current())
    expect(new Set(asked)).toEqual(new Set(['a', 'b', 'c']))
  })

  it('publishes an explicit capability matrix', () => {
    const features = WEBGL_RENDERER_CAPABILITIES.map((entry) => entry.feature)
    expect(features).toContain('labels')
    expect(features).toContain('picking')
    expect(features).toContain('image and SVG export')
    expect(features).toContain('no WebGL2 or context loss')
    expect(WEBGL_RENDERER_CAPABILITIES).toContainEqual({
      feature:
        'custom visuals, layers, edge flow, style transitions, crossings',
      support: 'canvas-fallback',
      note: 'not offered by WebGLGraphRenderer; use CanvasGraphRenderer'
    })
    for (const entry of WEBGL_RENDERER_CAPABILITIES)
      expect(['gpu', 'canvas-pass', 'canvas-fallback']).toContain(entry.support)
  })
})
