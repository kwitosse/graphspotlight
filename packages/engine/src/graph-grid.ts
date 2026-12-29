import type { Point } from '@graphspotlight/core'
import type {
  GraphBackdrop,
  GraphSvgPathCommand,
  RenderSnapshot
} from '@graphspotlight/renderer'

import type { GraphEngine } from './graph-engine.js'
import { create, graphSurface } from './graph-items.js'
import { setGrid } from './underlay.js'

export interface GraphGridOptions {
  /** Defaults to `dots`. */
  readonly pattern?: 'dots' | 'lines'
  /**
   * Distance in graph units, or one for each direction. Give it the same value as
   * `snapDrag: { grid }`, and nodes snap to what people see. Defaults to 20.
   */
  readonly size?: number | Readonly<Point>
  /** Any CSS color that SVG knows. Defaults to the color of edges in the theme. */
  readonly color?: string
  /** From 0 to 1. Defaults to 0.55 for dots and 0.22 for lines. */
  readonly opacity?: number
  /**
   * Diameter of a dot or width of a line in CSS pixels, at every zoom. Defaults
   * to 2 for dots and 1 for lines.
   */
  readonly thickness?: number
}

export interface GraphGridHandle {
  /** Takes the grid away. */
  (): void
  /** Changes how it looks. Options that are left out return to their default. */
  update(options: GraphGridOptions): void
}

/** Closer than this on screen, every second dot or line is gone. */
const GONE_PX = 8
/** From here on, all of them are fully visible. */
const FULL_PX = 12

interface ResolvedGrid {
  readonly isDots: boolean
  readonly size: Readonly<Point>
  readonly color: string | undefined
  readonly opacity: number
  readonly thickness: number
}

/** Dots and lines of one strength. A dash without length is a dot. */
interface GridMarks {
  readonly opacity: number
  /** From and to, in CSS pixels. */
  readonly lines: readonly (readonly [number, number, number, number])[]
  readonly dash?: number
}

function resolveGrid(options: GraphGridOptions): ResolvedGrid {
  const { pattern = 'dots', size = 20, color } = options
  if (pattern !== 'dots' && pattern !== 'lines')
    throw new TypeError("The pattern of a grid must be 'dots' or 'lines'.")
  const isDots = pattern === 'dots'
  const { opacity = isDots ? 0.55 : 0.22, thickness = isDots ? 2 : 1 } = options
  const both = typeof size === 'number' ? { x: size, y: size } : size
  for (const value of [both.x, both.y, thickness])
    if (!(value > 0 && Number.isFinite(value)))
      throw new RangeError(
        'The size and the thickness of a grid must be positive numbers.'
      )
  if (!(opacity >= 0 && opacity <= 1))
    throw new RangeError('The opacity of a grid must be from 0 to 1.')
  return { isDots, size: both, color, opacity, thickness }
}

/** Where every `step` lies on screen along one axis, with its number. */
function ticks(
  step: number,
  center: number,
  length: number,
  zoom: number
): { readonly at: number; readonly isOdd: boolean }[] {
  const reach = length / 2 / zoom
  const last = Math.floor((center + reach) / step + 1)
  const found = []
  for (
    let index = Math.ceil((center - reach) / step - 1);
    index <= last;
    index++
  )
    found.push({
      at: length / 2 + (index * step - center) * zoom,
      isOdd: index % 2 !== 0
    })
  return found
}

/**
 * What to draw for a camera. When people zoom out, every second mark fades until
 * the others stand twice as far apart, so nothing appears at once and the grid
 * never gets dense.
 */
function gridMarks(
  { isDots, size, opacity }: ResolvedGrid,
  { viewport }: RenderSnapshot
): readonly GridMarks[] {
  const { center, zoom, width, height } = viewport
  if (!(width > 0 && height > 0)) return []
  const onScreen = Math.min(size.x, size.y) * zoom
  const factor = 2 ** Math.max(0, Math.ceil(Math.log2(GONE_PX / onScreen)))
  const faint =
    opacity * Math.min(1, (onScreen * factor - GONE_PX) / (FULL_PX - GONE_PX))
  const columns = ticks(size.x * factor, center.x, width, zoom)
  const rows = ticks(size.y * factor, center.y, height, zoom)
  if (!isDots) {
    const lines = (odd: boolean) => [
      ...columns
        .filter(({ isOdd }) => isOdd === odd)
        .map(({ at }) => [at, 0, at, height] as const),
      ...rows
        .filter(({ isOdd }) => isOdd === odd)
        .map(({ at }) => [0, at, width, at] as const)
    ]
    return [
      { opacity, lines: lines(false) },
      { opacity: faint, lines: lines(true) }
    ]
  }
  const gap = size.x * factor * zoom
  const end = columns.at(-1)!.at
  const first = (odd: boolean) =>
    columns.find(({ isOdd }) => isOdd === odd)?.at ?? end
  const line = (from: number, y: number) => [from, y, end + 1, y] as const
  const even = rows.filter(({ isOdd }) => !isOdd)
  const odd = rows.filter(({ isOdd }) => isOdd)
  return [
    {
      opacity,
      dash: 2 * gap,
      lines: even.map(({ at }) => line(first(false), at))
    },
    {
      opacity: faint,
      dash: 2 * gap,
      lines: even.map(({ at }) => line(first(true), at))
    },
    {
      opacity: faint,
      dash: gap,
      lines: odd.map(({ at }) => line(columns[0].at, at))
    }
  ]
}

/** Some programs leave out dashes that have no length at all. */
const DOT_LENGTH = 0.01

interface GridPainter extends GraphBackdrop {
  /** With the pixels per CSS pixel, lines stay sharp while the graph moves. */
  draw(
    context: CanvasRenderingContext2D,
    snapshot: RenderSnapshot,
    ratio?: number
  ): void
}

function createBackdrop(grid: ResolvedGrid): GridPainter {
  const colorOf = ({ theme }: RenderSnapshot) => grid.color ?? theme.edge.stroke
  const visible = (snapshot: RenderSnapshot) =>
    gridMarks(grid, snapshot).filter(
      ({ opacity, lines }) => opacity > 0 && lines.length > 0
    )
  return {
    draw(context, snapshot, ratio) {
      const place = (at: number) => {
        if (!ratio || grid.isDots) return at
        const isOdd = Math.round(grid.thickness * ratio) % 2 !== 0
        return (Math.floor(at * ratio) + (isOdd ? 0.5 : 0)) / ratio
      }
      context.save()
      context.strokeStyle = colorOf(snapshot)
      context.lineWidth = grid.thickness
      if (grid.isDots) context.lineCap = 'round'
      for (const { opacity, lines, dash } of visible(snapshot)) {
        context.globalAlpha = opacity
        context.setLineDash(dash ? [DOT_LENGTH, dash - DOT_LENGTH] : [])
        context.beginPath()
        for (const [fromX, fromY, toX, toY] of lines) {
          context.moveTo(place(fromX), place(fromY))
          context.lineTo(place(toX), place(toY))
        }
        context.stroke()
      }
      context.restore()
    },
    svg: (snapshot) =>
      visible(snapshot).map(({ opacity, lines, dash }) => ({
        type: 'path',
        commands: lines.flatMap(
          ([fromX, fromY, toX, toY]): GraphSvgPathCommand[] => [
            ['M', fromX, fromY],
            ['L', toX, toY]
          ]
        ),
        fill: 'none',
        stroke: colorOf(snapshot),
        strokeWidth: grid.thickness,
        opacity,
        ...(dash && {
          strokeLineCap: 'round',
          strokeDash: [DOT_LENGTH, dash - DOT_LENGTH]
        })
      }))
  }
}

/**
 * Shows a grid of dots or lines behind the graph. It moves and scales with the
 * camera. When people zoom out, every second dot or line fades away, so it stays
 * calm. Exports leave it out unless they get `backdrop: true`. Works with Canvas
 * and WebGL. Call it once the graph is on the page.
 */
export function attachGraphGrid<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  options: GraphGridOptions = {}
): GraphGridHandle {
  let grid = resolveGrid(options)
  let backdrop = createBackdrop(grid)
  const surface = graphSurface(engine)
  if (!surface) throw new Error('Show the graph before you attach a grid.')
  const { renderer } = engine['state']
  if (!renderer?.setBackdrop)
    throw new Error('This renderer cannot show a grid behind the graph.')
  const document = surface.ownerDocument
  const window = document.defaultView!
  const canvas = create(
    document,
    'canvas',
    'position:absolute;left:0;top:0;pointer-events:none;'
  )
  canvas.setAttribute('aria-hidden', 'true')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('A grid needs a 2D canvas context.')
  const before = surface.style.position
  const isStatic = window.getComputedStyle(surface).position === 'static'
  if (isStatic) surface.style.position = 'relative'
  // First in the surface, and the drawing of the graph positioned as well, so
  // that it lies on top. A negative `z-index` would need a stacking context.
  surface.prepend(canvas)
  // The list of items for the keyboard can lie between the two.
  const drawing = surface.querySelector<HTMLElement>(
    ':scope > [data-graphora-renderer]'
  )
  const placed = drawing?.style.position === ''
  if (placed) drawing!.style.position = 'relative'

  let shown = ''
  const draw = () => {
    const viewport = engine.getViewport()
    const theme = engine.getTheme()
    const { width, height, center, zoom } = viewport
    const ratio = window.devicePixelRatio || 1
    const next = [
      width,
      height,
      center.x,
      center.y,
      zoom,
      ratio,
      theme.backgroundColor,
      theme.edge.stroke
    ].join()
    // Highlights and hovering draw the graph again, but not the grid.
    if (next === shown) return
    shown = next
    canvas.style.background = theme.backgroundColor
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    // A new size also clears it.
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    context.scale(ratio, ratio)
    backdrop.draw(context, { viewport, theme } as RenderSnapshot, ratio)
  }
  const show = () => {
    shown = ''
    draw()
    setGrid(renderer, { canvas, backdrop })
  }
  show()
  const stopRender = engine.onLifecycle('render:after', draw)
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => dispose())

  let active = true
  const dispose = () => {
    if (!active) return
    active = false
    stopRender()
    stopDestroy()
    canvas.remove()
    if (placed) drawing!.style.position = ''
    if (isStatic) surface.style.position = before
    setGrid(renderer, null)
  }
  return Object.assign(dispose, {
    update(next: GraphGridOptions) {
      const wanted = resolveGrid(next)
      // A component calls this each time that it renders.
      if (!active || JSON.stringify(wanted) === JSON.stringify(grid)) return
      grid = wanted
      backdrop = createBackdrop(grid)
      show()
    }
  })
}
