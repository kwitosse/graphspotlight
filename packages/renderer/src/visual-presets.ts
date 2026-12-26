import type { RenderNode } from './contract.js'
import type { CanvasImageAsset } from './image-assets.js'
import { snapshotSvgVectors, type GraphSvgPrimitive } from './svg-primitives.js'
import {
  imageVisualSvgLayers,
  type CanvasNodeVisual,
  type CanvasNodeVisualContext,
  type CanvasVisualBounds,
  type CanvasVisualFrame,
  type ImageVisualSvgLayers
} from './custom-visuals.js'

export interface CanvasRingVisualOptions {
  readonly radius: number
  readonly innerRadius?: number
}

/** A pickable ring with an empty center; inherits resolved node fill and stroke. */
export function createCanvasRingVisual<N = unknown, E = unknown>(
  options: CanvasRingVisualOptions
): CanvasNodeVisual<N, E> {
  const radius = positive(options.radius, 'Ring radius')
  const inner = options.innerRadius ?? radius / 2
  if (!Number.isFinite(inner) || inner < 0 || inner >= radius)
    throw new RangeError(
      'Inner radius must be nonnegative and smaller than the radius.'
    )
  const bounds = rectangle(radius * 2, radius * 2)
  return Object.freeze<CanvasNodeVisual<N, E>>({
    bounds: () => bounds,
    svg(visual) {
      const circle = (r: number) =>
        [
          ['M', r, 0],
          ['A', r, r, 0, 1, 0, -r, 0],
          ['A', r, r, 0, 1, 0, r, 0],
          ['Z']
        ] as const
      return [
        {
          type: 'path',
          commands: [...circle(radius), ...(inner > 0 ? circle(inner) : [])],
          fill: visual.node.style.fill,
          stroke: visual.node.style.stroke,
          strokeWidth:
            visual.node.style.strokeWidth / visual.snapshot.viewport.zoom,
          fillRule: 'evenodd'
        }
      ]
    },
    draw(context: CanvasRenderingContext2D, visual) {
      context.beginPath()
      context.arc(0, 0, radius, 0, Math.PI * 2)
      if (inner > 0) context.arc(0, 0, inner, 0, Math.PI * 2)
      context.fill('evenodd')
      if (visual.node.style.strokeWidth <= 0) return
      context.strokeStyle = visual.node.style.stroke
      context.lineWidth =
        visual.node.style.strokeWidth / visual.snapshot.viewport.zoom
      context.beginPath()
      context.arc(0, 0, radius, 0, Math.PI * 2)
      context.stroke()
      if (inner > 0) {
        context.beginPath()
        context.arc(0, 0, inner, 0, Math.PI * 2)
        context.stroke()
      }
    },
    hitTest(point: { x: number; y: number }) {
      const distance = Math.hypot(point.x, point.y)
      return distance >= inner && distance <= radius
    }
  })
}

export type CanvasIconKind = 'server' | 'document' | 'image'
export interface CanvasIconVisualOptions {
  readonly size: number
  readonly icon: CanvasIconKind
  readonly foreground?: string
}

const frame = [
  [-0.3, -0.3],
  [0.3, -0.3],
  [0.3, 0.3],
  [-0.3, 0.3],
  [-0.3, -0.3]
] as const
const bar = (half: number, y: number) =>
  [
    [-half, y],
    [half, y]
  ] as const
/** Lines of each icon in a box of size one around the origin. */
const iconStrokes: Record<
  CanvasIconKind,
  readonly (readonly (readonly [number, number])[])[]
> = {
  server: [frame, bar(0.3, -0.1), bar(0.3, 0.1)],
  document: [frame, bar(0.15, -0.1), bar(0.15, 0.08)],
  image: [
    frame,
    [
      [-0.3, 0.3],
      [0, -0.05],
      [0.3, 0.3]
    ]
  ]
}

/** Small deterministic vector icons; no network, fonts or asset resources. */
export function createCanvasIconVisual<N = unknown, E = unknown>(
  options: CanvasIconVisualOptions
): CanvasNodeVisual<N, E> {
  const size = positive(options.size, 'Icon size')
  if (!['server', 'document', 'image'].includes(options.icon))
    throw new TypeError('Unknown Canvas icon.')
  const kind = options.icon
  const foreground = options.foreground ?? '#ffffff'
  const bounds = rectangle(size, size)
  const strokes = iconStrokes[kind].map((points) =>
    points.map(([x, y]) => [x * size, y * size] as const)
  )
  return Object.freeze<CanvasNodeVisual<N, E>>({
    bounds: () => bounds,
    svg({ node, snapshot }) {
      const box = {
        type: 'rect' as const,
        x: bounds.minX,
        y: bounds.minY,
        width: size,
        height: size
      }
      return [
        { ...box, stroke: 'none' },
        ...strokes.map((points) => ({
          type: 'polyline' as const,
          points,
          fill: 'none',
          stroke: foreground,
          strokeWidth: Math.max(size / 18, 0.5)
        })),
        ...(node.style.strokeWidth > 0
          ? [
              {
                ...box,
                fill: 'none',
                stroke: node.style.stroke,
                strokeWidth: node.style.strokeWidth / snapshot.viewport.zoom
              }
            ]
          : [])
      ]
    },
    draw(context: CanvasRenderingContext2D, visual) {
      context.fillRect(bounds.minX, bounds.minY, size, size)
      context.save()
      try {
        context.strokeStyle = foreground
        context.fillStyle = foreground
        context.lineWidth = Math.max(size / 18, 0.5)
        context.beginPath()
        for (const [start, ...points] of strokes) {
          context.moveTo(start[0], start[1])
          for (const [x, y] of points) context.lineTo(x, y)
        }
        context.stroke()
      } finally {
        context.restore()
      }
      outline(context, bounds, visual)
    },
    hitTest: (point: { x: number; y: number }) => contains(bounds, point)
  })
}

export interface CanvasMeterVisualOptions<N = unknown> {
  readonly width: number
  readonly height: number
  readonly value: (node: RenderNode<N>) => number
  readonly min?: number
  readonly max?: number
  readonly trackColor?: string
  readonly fillColor?: string
}

/** A bounded rectangular metric; finite values are clamped to the chosen range. */
export function createCanvasMeterVisual<N = unknown, E = unknown>(
  options: CanvasMeterVisualOptions<N>
): CanvasNodeVisual<N, E> {
  const bounds = rectangle(options.width, options.height)
  const width = bounds.maxX - bounds.minX,
    height = bounds.maxY - bounds.minY
  const min = options.min ?? 0,
    max = options.max ?? 1
  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    max <= min ||
    !Number.isFinite(max - min)
  )
    throw new RangeError('Meter range must have finite min < max.')
  const { value, trackColor = '#e2e8f0', fillColor = '#0f766e' } = options
  if (typeof value !== 'function')
    throw new TypeError('Meter value must be a function.')
  const ratioFor = (node: RenderNode<N>) => {
    const current = value(node)
    if (!Number.isFinite(current))
      throw new TypeError('Meter value must be finite.')
    return Math.max(0, Math.min(1, (current - min) / (max - min)))
  }
  return Object.freeze<CanvasNodeVisual<N, E>>({
    bounds: () => bounds,
    svg(visual) {
      return [
        {
          type: 'rect',
          x: bounds.minX,
          y: bounds.minY,
          width,
          height,
          fill: trackColor
        },
        {
          type: 'rect',
          x: bounds.minX,
          y: bounds.minY,
          width: width * ratioFor(visual.node),
          height,
          fill: fillColor
        },
        {
          type: 'rect',
          x: bounds.minX,
          y: bounds.minY,
          width,
          height,
          fill: 'none',
          stroke: visual.node.style.stroke,
          strokeWidth:
            visual.node.style.strokeWidth / visual.snapshot.viewport.zoom
        }
      ]
    },
    draw(context, visual) {
      const ratio = ratioFor(visual.node)
      context.fillStyle = trackColor
      context.fillRect(bounds.minX, bounds.minY, width, height)
      context.fillStyle = fillColor
      context.fillRect(bounds.minX, bounds.minY, width * ratio, height)
      outline(context, bounds, visual)
    },
    hitTest: (point) => contains(bounds, point)
  })
}

export interface CanvasNodeBadgeOptions {
  readonly x: number
  readonly y: number
  readonly radius: number
  readonly text?: string
  readonly fill?: string
  readonly textColor?: string
}

/** Decorate a visual with a round badge. It may reach past the node body. */
export function withCanvasNodeBadge<N = unknown, E = unknown>(
  base: CanvasNodeVisual<N, E>,
  options: CanvasNodeBadgeOptions
): CanvasNodeVisual<N, E> {
  const radius = positive(options.radius, 'Badge radius')
  const { x, y, text = '', fill = '#be123c', textColor = '#ffffff' } = options
  if (!Number.isFinite(x) || !Number.isFinite(y))
    throw new RangeError('Badge center must be finite.')
  const baseBounds = base.bounds.bind(base),
    baseDraw = base.draw.bind(base),
    baseHit = base.hitTest.bind(base)
  return Object.freeze<CanvasNodeVisual<N, E>>({
    bounds(node) {
      const bounds = baseBounds(node)
      return {
        minX: Math.min(bounds.minX, x - radius),
        minY: Math.min(bounds.minY, y - radius),
        maxX: Math.max(bounds.maxX, x + radius),
        maxY: Math.max(bounds.maxY, y + radius)
      }
    },
    draw(context, visual, frame) {
      baseDraw(context, { ...visual, bounds: baseBounds(visual.node) }, frame)
      context.save()
      try {
        context.fillStyle = fill
        context.beginPath()
        context.arc(x, y, radius, 0, Math.PI * 2)
        context.fill()
        if (text) {
          context.fillStyle = textColor
          context.font = `600 ${radius}px system-ui`
          context.textAlign = 'center'
          context.textBaseline = 'middle'
          context.fillText(text, x, y, radius * 1.6)
        }
      } finally {
        context.restore()
      }
    },
    hitTest(point, visual) {
      const bounds = baseBounds(visual.node)
      return (
        Math.hypot(point.x - x, point.y - y) <= radius ||
        (contains(bounds, point) && baseHit(point, { ...visual, bounds }))
      )
    },
    ...(base.svg
      ? {
          svg: (
            visual: CanvasNodeVisualContext<N, E>,
            frame?: CanvasVisualFrame
          ) => [
            ...base.svg!({ ...visual, bounds: baseBounds(visual.node) }, frame),
            {
              type: 'circle' as const,
              cx: x,
              cy: y,
              r: radius,
              fill,
              stroke: 'none'
            },
            ...(text
              ? [
                  {
                    type: 'text' as const,
                    x,
                    // Middle of the em box, which Canvas centers on.
                    y: y + radius * 0.35,
                    text,
                    fontSize: radius,
                    fontFamily: 'system-ui',
                    textAnchor: 'middle' as const,
                    fill: textColor,
                    stroke: 'none'
                  }
                ]
              : [])
          ]
        }
      : {}),
    ...(base.body ? { body: base.body.bind(base) } : {}),
    ...(base.animated ? { animated: true } : {}),
    ...(base.measuredBody ? { measuredBody: base.measuredBody } : {}),
    ...(base.simplified ? { simplified: base.simplified } : {}),
    ...(base.exportStatus ? { exportStatus: () => base.exportStatus!() } : {})
  })
}

export interface CanvasImageVisualOptions {
  readonly width: number
  readonly height: number
  readonly fit?: 'contain' | 'cover'
  readonly background?: string
  /** App-authored vector companion in final node-local coordinates for SVG export. */
  readonly svgPrimitives?: readonly Exclude<
    GraphSvgPrimitive,
    { type: 'image' }
  >[]
}

/** Paint only export-approved ready assets; otherwise draw a deterministic icon. */
export function createCanvasImageVisual<N = unknown, E = unknown>(
  asset: CanvasImageAsset,
  options: CanvasImageVisualOptions
): CanvasNodeVisual<N, E> {
  const bounds = rectangle(options.width, options.height)
  const width = bounds.maxX - bounds.minX,
    height = bounds.maxY - bounds.minY
  const fit = options.fit ?? 'contain'
  if (fit !== 'contain' && fit !== 'cover')
    throw new TypeError('Image fit must be contain or cover.')
  const background = options.background ?? '#e2e8f0'
  const sourceVectors = options.svgPrimitives
  const vectors =
    sourceVectors === undefined
      ? undefined
      : snapshotSvgVectors(sourceVectors).map((primitive) =>
          Object.freeze({ ...primitive, stroke: primitive.stroke ?? 'none' })
        )
  const box = {
    type: 'rect' as const,
    x: bounds.minX,
    y: bounds.minY,
    width,
    height
  }
  const fallback = createCanvasIconVisual<N, E>({
    size: Math.min(width, height),
    icon: 'image'
  })
  const svgLayers =
    vectors &&
    ((visual: CanvasNodeVisualContext<N, E>): ImageVisualSvgLayers => {
      const { style } = visual.node
      const backgroundRect = { ...box, fill: background, stroke: 'none' }
      if (style.strokeWidth <= 0) return [backgroundRect, vectors]
      return [
        backgroundRect,
        vectors,
        {
          ...box,
          fill: 'none',
          stroke: style.stroke,
          strokeWidth: style.strokeWidth / visual.snapshot.viewport.zoom
        }
      ]
    })
  return Object.freeze<CanvasNodeVisual<N, E>>({
    bounds: () => bounds,
    ...(svgLayers && {
      svg: Object.assign(
        (visual: CanvasNodeVisualContext<N, E>) => {
          const [background, artwork, outline] = svgLayers(visual)
          return outline
            ? [background, ...artwork, outline]
            : [background, ...artwork]
        },
        { [imageVisualSvgLayers]: svgLayers }
      )
    }),
    draw(context, visual) {
      context.fillStyle = background
      context.fillRect(bounds.minX, bounds.minY, width, height)
      const state = asset.getState()
      if (state.status !== 'ready' || state.exportReady !== true) {
        context.fillStyle = state.status === 'loading' ? '#64748b' : '#be123c'
        fallback.draw(context, visual)
        outline(context, bounds, visual)
        return
      }
      if (fit === 'contain') {
        const scale = Math.min(width / state.width, height / state.height)
        const drawWidth = state.width * scale,
          drawHeight = state.height * scale
        context.drawImage(
          state.source,
          -drawWidth / 2,
          -drawHeight / 2,
          drawWidth,
          drawHeight
        )
      } else {
        const scale = Math.max(width / state.width, height / state.height)
        const sourceWidth = width / scale,
          sourceHeight = height / scale
        context.drawImage(
          state.source,
          (state.width - sourceWidth) / 2,
          (state.height - sourceHeight) / 2,
          sourceWidth,
          sourceHeight,
          bounds.minX,
          bounds.minY,
          width,
          height
        )
      }
      outline(context, bounds, visual)
    },
    exportStatus() {
      const state = asset.getState()
      return state.status === 'ready' && state.exportReady === true
        ? { status: 'ready' as const }
        : {
            status: 'fallback' as const,
            reason: state.status,
            assetUrl: state.url
          }
    },
    hitTest: (point) => contains(bounds, point)
  })
}

function outline(
  context: CanvasRenderingContext2D,
  bounds: CanvasVisualBounds,
  visual: CanvasNodeVisualContext
): void {
  if (visual.node.style.strokeWidth <= 0) return
  context.strokeStyle = visual.node.style.stroke
  context.lineWidth =
    visual.node.style.strokeWidth / visual.snapshot.viewport.zoom
  context.beginPath()
  context.rect(
    bounds.minX,
    bounds.minY,
    bounds.maxX - bounds.minX,
    bounds.maxY - bounds.minY
  )
  context.stroke()
}

function positive(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`${name} must be positive and finite.`)
  return value
}
function rectangle(width: number, height: number): CanvasVisualBounds {
  positive(width, 'Visual width')
  positive(height, 'Visual height')
  return Object.freeze({
    minX: -width / 2,
    minY: -height / 2,
    maxX: width / 2,
    maxY: height / 2
  })
}
function contains(
  bounds: CanvasVisualBounds,
  point: { x: number; y: number }
): boolean {
  return (
    point.x >= bounds.minX &&
    point.x <= bounds.maxX &&
    point.y >= bounds.minY &&
    point.y <= bounds.maxY
  )
}
