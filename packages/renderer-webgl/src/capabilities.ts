/**
 * Support level of one renderer capability in the WebGL backend.
 *
 * @experimental
 */
export type WebGLCapabilitySupport = 'gpu' | 'canvas-pass' | 'canvas-fallback'

/** @experimental */
export interface WebGLCapability {
  readonly feature: string
  readonly support: WebGLCapabilitySupport
  readonly note: string
}

/**
 * Explicit capability matrix (ADR 0074). `gpu`: drawn by WebGL2.
 * `canvas-pass`: the WebGL backend delegates this part to Canvas 2D with the
 * shared contract code. `canvas-fallback`: the whole frame is painted by the
 * internal CanvasGraphRenderer, or the option is not offered.
 *
 * @experimental
 */
export const WEBGL_RENDERER_CAPABILITIES: readonly WebGLCapability[] =
  Object.freeze(
    [
      [
        'node shapes',
        'gpu',
        'all built-in shapes and measured rectangles as SDF instances with fill, stroke and opacity'
      ],
      [
        'icons, images and badges',
        'gpu',
        'painted once per look into a texture and drawn with their nodes; Canvas 2D above all nodes with reduced detail, close up, or when they do not fit'
      ],
      [
        'edge paths',
        'gpu',
        'line, curve, parallel, self-loop and routed polyline paths from the shared edge geometry'
      ],
      [
        'edge markers',
        'gpu',
        'triangle, circle, diamond and bar markers from the shared marker geometry'
      ],
      [
        'interaction styles',
        'gpu',
        'hover, selection, focus and highlight arrive resolved in the snapshot'
      ],
      ['pan', 'gpu', 'pure pans reuse uploaded buffers with a new offset'],
      [
        'labels',
        'canvas-pass',
        'shared label layout and collision policy, glyphs on a Canvas 2D overlay; from 1,000 visible labels on, textures of these glyphs drawn by WebGL2'
      ],
      [
        'picking',
        'canvas-pass',
        'CPU picking through the internal CanvasGraphRenderer, identical results'
      ],
      [
        'image and SVG export',
        'canvas-pass',
        'exports are produced by the Canvas backend for identical output'
      ],
      [
        'dashed edges',
        'gpu',
        'one repeat of the dashes per look, painted once into the same texture; Canvas for the whole frame with worldEdgeStroke'
      ],
      [
        'custom visuals',
        'gpu',
        'still node drawings and createCanvasEdgePatternVisual, painted once into the same texture; Canvas for the whole frame with other edge drawings, moving drawings, reduced detail, close up, or when they do not fit'
      ],
      [
        'no WebGL2 or context loss',
        'canvas-fallback',
        'Canvas paints until the context is restored'
      ],
      [
        'layers, edge flow, style transitions, crossings',
        'canvas-fallback',
        'not offered by WebGLGraphRenderer; use CanvasGraphRenderer'
      ]
    ].map(([feature, support, note]) =>
      Object.freeze({ feature, support, note } as WebGLCapability)
    )
  )
