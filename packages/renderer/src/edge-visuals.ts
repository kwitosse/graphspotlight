import type { RenderEdge, RenderNode } from './contract.js'
import {
  STILL,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext
} from './custom-visuals.js'
import {
  setEdgeDrawer,
  type EdgeDrawer,
  type EdgeDrawing
} from './edge-drawer.js'
import {
  resolveEdgeMarkerGeometries,
  strokedEdgeGeometry,
  type EdgeMarkerGeometry
} from './edge-decorations.js'
import {
  distanceToEdgePath,
  edgePathBounds,
  renderNodesByKey,
  traceEdgePath,
  type EdgePathGeometry
} from './edge-geometry.js'
import { HALO_OPACITY } from './item-painter.js'
import { samplePath } from './label-placement.js'
import {
  circle,
  dot,
  measurePath,
  paintMarks,
  polyline,
  svgMarks,
  type Mark,
  type MeasuredPath,
  type PathMark
} from './visual-marks.js'

type Of<EdgeData, Value> = (edge: RenderEdge<EdgeData>) => Value

export interface EdgeVisualOptions<E = unknown> {
  /** Defaults to the line color of the edge. */
  readonly color?: string | Of<E, string | undefined>
  /** CSS pixels. Defaults to the line width of the edge. */
  readonly width?: number | Of<E, number | undefined>
}
export interface MovingEdgeVisualOptions<
  E = unknown
> extends EdgeVisualOptions<E> {
  /**
   * CSS pixels per second from source to target. Negative values run backward,
   * 0 stands still.
   */
  readonly speed?: number
}

interface Kit<N, E> {
  readonly visual: CanvasEdgeVisualContext<N, E>
  readonly color: string
  readonly width: number
  /** The visible line, cut where an arrowhead covers it. */
  readonly geometry: EdgePathGeometry
  readonly line: PathMark['trace']
  /** Milliseconds of motion. */
  readonly timeMs: number
  /** The path as points, with its length. */
  path(): MeasuredPath
}

/**
 * `reach` is how far the drawing extends to each side of the path in CSS
 * pixels. It defines culling, clipping and picking.
 */
function edgeVisual<N, E>(
  options: EdgeVisualOptions<E>,
  reach: (width: number) => number,
  draw: (kit: Kit<N, E>) => readonly PathMark[],
  extra: {
    animated?: boolean
    markers?: false
    /** What an arrowhead has to cover. Default: the width. */
    solid?: (width: number) => number
    markerColor?: (visual: CanvasEdgeVisualContext<N, E>) => string
    /** Whether it depends on more than the edge. */
    readsNodes?: boolean
  } = {}
): CanvasEdgeVisual<N, E> {
  const { solid = (width) => width } = extra
  const colorOf = (edge: RenderEdge<E>) =>
    (typeof options.color === 'function'
      ? options.color(edge)
      : options.color) ?? edge.style.stroke
  const widthOf = (edge: RenderEdge<E>) => {
    const own =
      typeof options.width === 'function' ? options.width(edge) : options.width
    // Selected and hovered edges get wider, as built-in ones do.
    return own !== undefined && Number.isFinite(own) && own >= 0
      ? Math.max(own, edge.style.strokeWidth)
      : edge.style.strokeWidth
  }
  const markersOf = ({
    edge,
    geometry,
    snapshot
  }: CanvasEdgeVisualContext<N, E>) => {
    if (extra.markers === false) return []
    const { style } = edge
    // The plain arrowhead has a fixed size. A wider drawing needs a larger one.
    const size = Math.max(style.arrow.size, solid(widthOf(edge)) * 2.4)
    return resolveEdgeMarkerGeometries(
      size > style.arrow.size && style.arrow.size > 0
        ? { ...edge, style: { ...style, arrow: { ...style.arrow, size } } }
        : edge,
      geometry,
      snapshot.displayDetail?.arrows ?? true
    )
  }
  const drawing = (
    visual: CanvasEdgeVisualContext<N, E>,
    timeMs: number
  ): EdgeDrawing => {
    const { edge } = visual
    const color = colorOf(edge),
      width = widthOf(edge)
    const markers = markersOf(visual)
    const geometry = strokedEdgeGeometry(visual.geometry, markers, solid(width))
    const line: PathMark['trace'] = (path) => traceEdgePath(path, geometry)
    const halo = edge.style.haloWidth ?? 0
    let path: MeasuredPath | undefined
    const marks: PathMark[] = [
      ...(halo > 0
        ? [
            {
              trace: line,
              stroke: edge.style.stroke,
              width: width + halo * 2,
              cap: 'round',
              opacity: HALO_OPACITY
            } as const
          ]
        : []),
      ...draw({
        visual,
        color,
        width,
        geometry,
        line,
        timeMs,
        path: () => (path ??= measurePath(samplePath(geometry)))
      })
    ]
    return {
      marks,
      markers,
      markerColor: extra.markerColor?.(visual) ?? color
    }
  }
  const marks = (visual: CanvasEdgeVisualContext<N, E>, timeMs: number) => {
    const { marks, markers, markerColor } = drawing(visual, timeMs)
    return [
      ...marks,
      ...markers.map((marker) => markerMark(marker, markerColor))
    ]
  }
  const extent = (edge: RenderEdge<E>) =>
    Math.max(
      reach(widthOf(edge)),
      widthOf(edge) / 2 + (edge.style.haloWidth ?? 0)
    )
  const result = Object.freeze<CanvasEdgeVisual<N, E>>({
    animated: extra.animated ?? false,
    bounds(visual) {
      const bounds = edgePathBounds(visual.geometry, extent(visual.edge) + 2)
      return markersOf(visual).reduce(
        (all, { bounds }) => ({
          minX: Math.min(all.minX, bounds.minX),
          minY: Math.min(all.minY, bounds.minY),
          maxX: Math.max(all.maxX, bounds.maxX),
          maxY: Math.max(all.maxY, bounds.maxY)
        }),
        bounds
      )
    },
    draw: (context, visual, { timeMs } = STILL) =>
      paintMarks(context, marks(visual, timeMs), 1),
    svg: (visual, { timeMs } = STILL) => svgMarks(marks(visual, timeMs)),
    hitTest(point, { edge, geometry }) {
      const distance = distanceToEdgePath(point, geometry)
      return distance <= Math.max(6, extent(edge)) ? distance : false
    }
  })
  setEdgeDrawer(result, {
    draw: drawing as EdgeDrawer['draw'],
    animated: extra.animated === true,
    readsNodes: extra.readsNodes === true
  })
  return result
}

function markerMark(marker: EdgeMarkerGeometry, color: string): Mark {
  if (marker.kind === 'circle')
    return {
      trace: circle(marker.center.x, marker.center.y, marker.radius),
      fill: color
    }
  if (marker.kind === 'path')
    return {
      trace: (path) => {
        for (const { points, closed } of marker.lines)
          polyline(
            points.map(({ x, y }) => [x, y] as const),
            closed
          )(path)
      },
      ...(marker.filled
        ? { fill: color }
        : { stroke: color, width: marker.strokeWidth })
    }
  if (marker.kind === 'segment')
    return {
      trace: polyline([
        [marker.source.x, marker.source.y],
        [marker.target.x, marker.target.y]
      ]),
      stroke: color,
      width: marker.strokeWidth
    }
  return {
    trace: polyline(
      marker.points.map(({ x, y }) => [x, y] as const),
      true
    ),
    fill: color
  }
}

function checkedSpeed(speed: number): number {
  if (!Number.isFinite(speed)) throw new RangeError('Speed must be finite.')
  return speed
}

/** Distance between points that follow the path. */
const stepOf = (geometry: EdgePathGeometry) =>
  geometry.kind === 'line' ? Infinity : 6

/** Points beside the path, on its left for positive offsets. */
function besides(
  path: MeasuredPath,
  offset: (share: number, distance: number) => number,
  step: number
): [number, number][] {
  const count = Math.min(512, Math.max(1, Math.ceil(path.length / step)))
  return Array.from({ length: count + 1 }, (_, i) => {
    const share = i / count
    const { x, y, tx, ty } = path.at(path.length * share)
    const side = offset(share, path.length * share)
    return [x + ty * side, y - tx * side]
  })
}

export interface GradientEdgeVisualOptions<
  N = unknown,
  E = unknown
> extends Omit<EdgeVisualOptions<E>, 'color'> {
  /** Color at the source. Defaults to the fill of the source node. */
  readonly from?: string | ((node: RenderNode<N> | undefined) => string)
  /** Color at the target. Defaults to the fill of the target node. */
  readonly to?: string | ((node: RenderNode<N> | undefined) => string)
}

/** A line that blends from the color of its source into that of its target. */
export function createGradientEdgeVisual<N = unknown, E = unknown>(
  options: GradientEdgeVisualOptions<N, E> = {}
): CanvasEdgeVisual<N, E> {
  const ends = ({ edge, snapshot }: CanvasEdgeVisualContext<N, E>) => {
    const nodes = renderNodesByKey(snapshot.nodes)
    const pick = (
      color: GradientEdgeVisualOptions<N, E>['from'],
      key: string
    ) => {
      const node = nodes.get(key)
      return typeof color === 'function'
        ? color(node)
        : (color ?? node?.style.fill ?? edge.style.stroke)
    }
    return {
      start: pick(options.from, edge.sourceKey),
      end: pick(options.to, edge.targetKey)
    }
  }
  const { width } = options
  return edgeVisual<N, E>(
    { width },
    (width) => width / 2,
    ({ visual, geometry, line, width }) => {
      const points = samplePath(geometry)
      const { start, end } = ends(visual)
      return [
        {
          trace: line,
          stroke: start,
          width,
          cap: 'round',
          blend: {
            from: points[0],
            to: points[points.length - 1],
            start,
            end,
            points
          }
        }
      ]
    },
    { markerColor: (visual) => ends(visual).end, readsNodes: true }
  )
}

/** Dashes that run along the line. */
export function createFlowEdgeVisual<N = unknown, E = unknown>(
  options: MovingEdgeVisualOptions<E> = {}
): CanvasEdgeVisual<N, E> {
  const speed = checkedSpeed(options.speed ?? 40)
  return edgeVisual(
    options,
    (width) => width / 2,
    ({ line, color, width, timeMs }) => {
      const dash = 4 + width * 2,
        cycle = dash * 2
      return [
        { trace: line, stroke: color, width, cap: 'round', opacity: 0.25 },
        {
          trace: line,
          stroke: color,
          width,
          dash: [dash, dash],
          dashOffset: -((timeMs * speed) / 1000) % cycle
        }
      ]
    },
    { animated: speed !== 0 }
  )
}

export interface CometEdgeVisualOptions<
  E = unknown
> extends MovingEdgeVisualOptions<E> {
  /** CSS pixels between two comets. Default: 160. */
  readonly spacing?: number
}

const COMET_PIECES = 6

/** Bright dots with a tail that travel along a pale line. */
export function createCometEdgeVisual<N = unknown, E = unknown>(
  options: CometEdgeVisualOptions<E> = {}
): CanvasEdgeVisual<N, E> {
  const speed = checkedSpeed(options.speed ?? 90)
  const { spacing = 160 } = options
  if (!Number.isFinite(spacing) || spacing < 40)
    throw new RangeError('Comet spacing must be at least 40 pixels.')
  const direction = speed < 0 ? -1 : 1
  return edgeVisual(
    options,
    (width) => width + 1.5,
    ({ line, color, width, timeMs, path: measured }) => {
      const path = measured()
      const tail = Math.min(44, path.length / 2),
        head = width / 2 + 1.5
      // One lap leads the tail fully out of the line before the next comet.
      const lap = Math.max(spacing, path.length + tail)
      const count = Math.max(1, Math.min(32, Math.round(lap / spacing)))
      const marks: PathMark[] = [
        { trace: line, stroke: color, width, cap: 'round', opacity: 0.28 }
      ]
      for (let i = 0; i < count; i++) {
        const way =
          ((timeMs * Math.abs(speed)) / 1000 +
            path.length * 0.55 +
            (lap * i) / count) %
          lap
        const at = (behind: number) =>
          direction > 0 ? way - behind : path.length - way + behind
        for (let piece = 0; piece < COMET_PIECES; piece++) {
          // Longer and shorter strokes add up to a tail that fades out.
          const a = at((tail * (piece + 1)) / COMET_PIECES),
            b = at(0)
          const low = Math.min(a, b),
            high = Math.max(a, b)
          if (high <= 0 || low >= path.length) continue
          marks.push({
            trace: (sink) => path.trace(sink, low, high),
            stroke: color,
            width: width + 1,
            opacity: 0.24
          })
        }
        if (way > path.length) continue
        const { x, y } = path.at(at(0))
        marks.push(dot(x, y, head, color))
      }
      return marks
    },
    { animated: speed !== 0 }
  )
}

/** Wide at the source and thin at the target: direction without arrowheads. */
export function createTaperedEdgeVisual<N = unknown, E = unknown>(
  options: EdgeVisualOptions<E> = {}
): CanvasEdgeVisual<N, E> {
  const wide = (width: number) =>
    options.width === undefined ? width * 4 : width
  return edgeVisual(
    options,
    (width) => wide(width) / 2,
    ({ color, width, geometry, path }) => {
      const half = (share: number) =>
        (wide(width) / 2) * (1 - share) + 0.4 * share
      return [
        {
          trace: polyline(
            [
              ...besides(path(), half, stepOf(geometry)),
              ...besides(
                path(),
                (share) => -half(share),
                stepOf(geometry)
              ).reverse()
            ],
            true
          ),
          fill: color,
          shape: {
            kind: 'taper',
            path: path(),
            start: half(0) * 2,
            end: half(1) * 2
          }
        }
      ]
    },
    { markers: false }
  )
}

export interface DoubleEdgeVisualOptions<
  E = unknown
> extends EdgeVisualOptions<E> {
  /** CSS pixels between the two lines. Default: 3. */
  readonly gap?: number
}

/** Two parallel lines, for strong or two-way relations. */
export function createDoubleEdgeVisual<N = unknown, E = unknown>(
  options: DoubleEdgeVisualOptions<E> = {}
): CanvasEdgeVisual<N, E> {
  const gap = nonnegative(options.gap ?? 3, 'gap')
  return edgeVisual(
    options,
    (width) => gap / 2 + width,
    ({ color, width, geometry, path }) =>
      [1, -1].map((side) => ({
        trace: polyline(
          besides(path(), () => (side * (gap + width)) / 2, stepOf(geometry))
        ),
        stroke: color,
        width
      })),
    { solid: (width) => gap + width * 2 }
  )
}

export interface RoadEdgeVisualOptions<
  E = unknown
> extends EdgeVisualOptions<E> {
  /** Color of the rim. Default: the line color of the edge. */
  readonly rim?: string
  /** Color of a dashed line in the middle. Default: none. */
  readonly centerLine?: string
}

/** A wide line with a rim, as roads on a map. */
export function createRoadEdgeVisual<N = unknown, E = unknown>(
  options: RoadEdgeVisualOptions<E> = {}
): CanvasEdgeVisual<N, E> {
  const { rim, centerLine } = options
  return edgeVisual(
    { ...options, width: options.width ?? 8 },
    (width) => width / 2 + 1.5,
    ({ visual, line, color, width }) => [
      {
        trace: line,
        stroke: rim ?? visual.edge.style.stroke,
        width: width + 3,
        cap: 'round'
      },
      { trace: line, stroke: color, width, cap: 'round' },
      ...(centerLine
        ? [
            {
              trace: line,
              stroke: centerLine,
              width: Math.max(1, width * 0.14),
              dash: [8, 7]
            }
          ]
        : [])
    ],
    { markers: false }
  )
}

/** A line with cross ties, as railways on a map. */
export function createRailEdgeVisual<N = unknown, E = unknown>(
  options: EdgeVisualOptions<E> = {}
): CanvasEdgeVisual<N, E> {
  const tie = (width: number) => 3 + width * 1.5
  return edgeVisual(options, tie, ({ line, color, width, path: measured }) => [
    { trace: line, stroke: color, width, cap: 'round' },
    {
      trace(sink) {
        const path = measured(),
          side = tie(width)
        for (const { x, y, tx, ty } of along(path, 9)) {
          sink.moveTo(x + ty * side, y - tx * side)
          sink.lineTo(x - ty * side, y + tx * side)
        }
      },
      stroke: color,
      width
    }
  ])
}

const MAX_REPEATS = 256

/** Evenly spaced places on a path, moved by `shift`. */
function along(path: MeasuredPath, spacing: number, shift = 0) {
  const step = Math.max(spacing, path.length / MAX_REPEATS)
  const first = (((step / 2 + shift) % step) + step) % step
  const places = []
  for (let at = first; at < path.length; at += step) places.push(path.at(at))
  return places
}

/** Small angles along the line that point to the target. */
export function createChevronEdgeVisual<N = unknown, E = unknown>(
  options: MovingEdgeVisualOptions<E> = {}
): CanvasEdgeVisual<N, E> {
  const speed = checkedSpeed(options.speed ?? 0)
  const side = (width: number) => 2.5 + width * 1.2
  return edgeVisual(
    options,
    (width) => side(width) + width,
    ({ line, color, width, timeMs, path: measured }) => [
      { trace: line, stroke: color, width, cap: 'round', opacity: 0.25 },
      {
        trace(sink) {
          const size = side(width),
            back = speed < 0 ? size : -size
          for (const { x, y, tx, ty } of along(
            measured(),
            size * 3.6,
            (timeMs * speed) / 1000
          )) {
            sink.moveTo(x + tx * back + ty * size, y + ty * back - tx * size)
            sink.lineTo(x, y)
            sink.lineTo(x + tx * back - ty * size, y + ty * back + tx * size)
          }
        },
        stroke: color,
        width,
        cap: 'round'
      }
    ],
    { animated: speed !== 0, markers: false }
  )
}

export interface WaveEdgeVisualOptions<
  E = unknown
> extends EdgeVisualOptions<E> {
  /** Default: sine. */
  readonly shape?: 'sine' | 'zigzag'
  /** Height to each side in CSS pixels. Default: 4. */
  readonly amplitude?: number
  /** Length of one wave in CSS pixels. Default: 14. */
  readonly wavelength?: number
}

/** A wavy or zigzag line, for uncertain or tense relations. */
export function createWaveEdgeVisual<N = unknown, E = unknown>(
  options: WaveEdgeVisualOptions<E> = {}
): CanvasEdgeVisual<N, E> {
  const { shape = 'sine' } = options
  const amplitude = nonnegative(options.amplitude ?? 4, 'amplitude')
  const wavelength = options.wavelength ?? 14
  if (!Number.isFinite(wavelength) || wavelength < 4)
    throw new RangeError('The wavelength must be at least 4 pixels.')
  return edgeVisual(
    options,
    (width) => amplitude + width / 2,
    ({ color, width, path: measured }) => {
      const path = measured()
      const { length } = path
      // Whole waves, flat at both ends so that the arrowhead stays centered.
      const waves = Math.max(
        1,
        Math.min(shape === 'sine' ? 64 : 128, Math.round(length / wavelength))
      )
      return [
        {
          trace: polyline(
            besides(
              path,
              (share, at) => {
                const calm = Math.min(
                  1,
                  at / wavelength,
                  (length - at) / wavelength
                )
                const phase = share * waves
                return (
                  amplitude *
                  calm *
                  (shape === 'sine'
                    ? Math.sin(phase * Math.PI * 2)
                    : 1 - 4 * Math.abs(((((phase + 0.25) % 1) + 1) % 1) - 0.5))
                )
              },
              length / waves / (shape === 'sine' ? 8 : 4)
            )
          ),
          stroke: color,
          width,
          cap: 'round'
        }
      ]
    }
  )
}

export interface ProgressEdgeVisualOptions<
  E = unknown
> extends EdgeVisualOptions<E> {
  /** Share of the way from 0 to 1. Missing values show an empty line. */
  readonly value: Of<E, number | null | undefined>
}

/** A line that is filled up to a share of its way, with a dot at the front. */
export function createProgressEdgeVisual<N = unknown, E = unknown>(
  options: ProgressEdgeVisualOptions<E>
): CanvasEdgeVisual<N, E> {
  return edgeVisual(
    { ...options, width: options.width ?? 4 },
    (width) => width + 1,
    ({ visual, line, color, width, path: measured }) => {
      const value = options.value(visual.edge)
      const track: PathMark = {
        trace: line,
        stroke: color,
        width,
        cap: 'round',
        opacity: 0.22
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) return [track]
      const path = measured()
      const end = path.length * Math.min(1, Math.max(0, value))
      const { x, y } = path.at(end)
      return [
        track,
        {
          trace: (sink) => path.trace(sink, 0, end),
          stroke: color,
          width,
          cap: 'round'
        },
        dot(x, y, width, color)
      ]
    },
    { markers: false }
  )
}

/** A bright line in a soft light. It looks best on a dark background. */
export function createNeonEdgeVisual<N = unknown, E = unknown>(
  options: EdgeVisualOptions<E> = {}
): CanvasEdgeVisual<N, E> {
  return edgeVisual(
    options,
    (width) => width / 2 + 7,
    ({ line, color, width }) => [
      ...(
        [
          [14, 0.1],
          [8, 0.16],
          [4, 0.28]
        ] as const
      ).map(
        ([more, opacity]) =>
          ({
            trace: line,
            stroke: color,
            width: width + more,
            cap: 'round',
            opacity
          }) as const
      ),
      { trace: line, stroke: color, width, cap: 'round' },
      {
        trace: line,
        stroke: '#ffffff',
        width: width * 0.4,
        cap: 'round',
        opacity: 0.75
      }
    ]
  )
}

function nonnegative(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0)
    throw new RangeError(`The ${name} must be finite and nonnegative.`)
  return value
}
