import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  type GraphRenderer,
  type RenderSnapshot,
  type StyleTransitionChannel
} from '@graphspotlight/renderer'
import {
  WEBGL_RENDERER_CAPABILITIES,
  WebGLGraphRenderer,
  createGraphRenderer,
  detectUnsupportedFeatures,
  isWebGL2Available
} from '@graphspotlight/renderer-webgl'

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

describe('@graphspotlight/renderer-webgl', () => {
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

  it('keeps style transitions explicit to the Canvas renderer, without a label transition channel', () => {
    const webgl = new WebGLGraphRenderer({ disableWebGL: true })
    expect(typeof webgl.setVisuals).toBe('function')
    expect(webgl).not.toHaveProperty('setStyleTransitions')
    // Only own drawings can move.
    expect(webgl.frame).toBeUndefined()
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

  it.each(['canvas', 'webgl'] as const)(
    'uses custom visuals to find the node under the pointer, %s',
    (preference) => {
      const asked: unknown[] = []
      const renderer = createGraphRenderer({
        renderer: preference,
        visuals: {
          node: ({ id }) => {
            asked.push(id)
            return null
          }
        }
      })
      const { current } = capture({
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 50, y: 0 } }
        ]
      })
      renderer.pick({ x: 200, y: 150 }, current())
      expect(new Set(asked)).toEqual(new Set(['a', 'b']))
    }
  )

  it('publishes an explicit capability matrix', () => {
    const features = WEBGL_RENDERER_CAPABILITIES.map((entry) => entry.feature)
    expect(features).toContain('labels')
    expect(features).toContain('picking')
    expect(features).toContain('image and SVG export')
    expect(features).toContain('no WebGL2 or context loss')
    expect(WEBGL_RENDERER_CAPABILITIES).toContainEqual({
      feature: 'layers, edge flow, style transitions, crossings',
      support: 'canvas-fallback',
      note: 'not offered by WebGLGraphRenderer; use CanvasGraphRenderer'
    })
    for (const entry of WEBGL_RENDERER_CAPABILITIES)
      expect(['gpu', 'canvas-pass', 'canvas-fallback']).toContain(entry.support)
  })
})
