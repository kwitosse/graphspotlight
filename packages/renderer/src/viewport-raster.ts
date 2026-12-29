import type { GraphBackdrop, RenderSnapshot } from './contract.js'
import type { ViewportState } from './viewport.js'
import { MIN_VIEWPORT_RASTER_ITEMS } from './large-graphs.js'
import { recordedCanvases } from './recorded-canvases.js'
import { drawVectors } from './vector-picture.js'

const MAX_BACKING_PIXELS = 8_388_608
const REST_DELAY_MS = 64
/** Between two turns of a wheel, a slow page can need more than a rest. */
const PICTURE_REST_DELAY_MS = 160
/** Mobile browsers show nothing on a larger canvas. */
const MAX_PICTURE_PIXELS = 16_777_216
/** What a picture adds on each side, as a share of the page. */
const MARGIN = 0.25
const MIN_MARGIN = 0.05
/** Vectors take no more room when they reach further. */
const VECTOR_MARGIN = 1
/** Strokes and names keep their size on screen, so a zoom soon needs new ones. */
const MAX_PICTURE_SCALE = 1.5
/** A picture that the page leaves sooner than this was not worth its margin. */
const MIN_PICTURE_FRAMES = 3
/** Paints without a margin after that, until the next try. */
const FRAMES_WITHOUT_PICTURE = 30

/** Paints the graph for a camera that sees more than the page. */
export type PaintPicture = (
  context: CanvasRenderingContext2D,
  viewport: ViewportState,
  ratio: number
) => void

export interface PictureOptions {
  /** Whether painting only the page can be better on a slow computer. */
  readonly optional?: boolean
  /** Whether two snapshots differ in nothing but the camera. */
  readonly isSame?: (a: RenderSnapshot, b: RenderSnapshot) => boolean
  /** Whether SVG can show all of it, which moves without any painting. */
  readonly vectors?: () => boolean
}

interface Picture {
  readonly surface: HTMLCanvasElement
  /** Lies over the page and cuts off the margin. */
  readonly frame: HTMLElement
  /** A canvas, or an element around vectors. */
  readonly content: HTMLElement
  readonly viewport: ViewportState
  readonly snapshot: RenderSnapshot
  frames: number
  /** The last one, to tell a pan from a zoom. */
  scale?: number
}

/** One bounded copy of the last exact paint, reused across camera-only frames. */
export class CanvasViewportRaster {
  private bitmap: HTMLCanvasElement | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private settle = false
  private picture: Picture | undefined
  private framesWithoutPicture = 0
  /** The size of the canvas below a vector picture, which is empty meanwhile. */
  private emptied:
    { surface: HTMLCanvasElement; width: number; height: number } | undefined
  /** Something behind the canvas shows through, so no color may cover it. */
  backdrop: GraphBackdrop | null = null

  preview(
    surface: HTMLCanvasElement,
    context: CanvasRenderingContext2D,
    previous: RenderSnapshot,
    next: RenderSnapshot,
    repaint: () => void,
    /** Few items, but slow ones. */
    slow = false
  ): boolean {
    if (
      this.settle ||
      (!slow &&
        previous.nodes.length + previous.edges.length <
          MIN_VIEWPORT_RASTER_ITEMS) ||
      !sameContent(previous, next) ||
      surface.width === 0 ||
      surface.height === 0 ||
      surface.width * surface.height > MAX_BACKING_PIXELS
    )
      return false

    const destination = rasterDestination(
      previous.viewport,
      next.viewport,
      surface
    )
    if (!destination) return false

    if (this.bitmap === undefined) {
      const copy = surface.ownerDocument.createElement('canvas')
      copy.width = surface.width
      copy.height = surface.height
      const target = copy.getContext('2d')
      if (!target) return false
      target.drawImage(surface, 0, 0)
      this.bitmap = copy
    }

    const { x, y, width, height } = destination
    const left = Math.max(0, x)
    const top = Math.max(0, y)
    const right = Math.min(surface.width, x + width)
    const bottom = Math.min(surface.height, y + height)
    context.save()
    try {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.globalAlpha = 1
      context.clearRect(0, 0, surface.width, surface.height)
      context.fillStyle = this.colorBehind(next)
      context.fillRect(0, 0, surface.width, top)
      context.fillRect(0, bottom, surface.width, surface.height - bottom)
      context.fillRect(0, top, left, bottom - top)
      context.fillRect(right, top, surface.width - right, bottom - top)
      context.drawImage(this.bitmap, x, y, width, height)
    } finally {
      context.restore()
    }

    this.repaintAtRest(repaint, REST_DELAY_MS)
    return true
  }

  /**
   * Moves a picture that reaches beyond the page, so that edges between the
   * elements of an app stay with them and nothing is missing at the border. The
   * browser moves it like those elements, without painting. A new picture is only
   * painted when the page leaves the old one.
   */
  move(
    surface: HTMLCanvasElement,
    previous: RenderSnapshot,
    next: RenderSnapshot,
    ratio: number,
    paint: PaintPicture,
    repaint: () => void,
    { optional = false, vectors, isSame = sameContent }: PictureOptions = {}
  ): boolean {
    const { viewport } = next
    if (
      this.settle ||
      !isSame(previous, next) ||
      sameCamera(previous.viewport, viewport) ||
      recordedCanvases.has(surface) ||
      surface.width === 0 ||
      surface.height === 0
    )
      return false
    const kept = this.picture
    let place =
      kept &&
      isSame(kept.snapshot, next) &&
      // After a zoom, its lines are thicker or thinner than what is shown.
      (kept.frame.style.display !== 'none' ||
        Math.abs(previous.viewport.zoom / kept.viewport.zoom - 1) < 0.02)
        ? placeOf(kept, viewport)
        : undefined
    if (!place) {
      if (optional) {
        if (this.picture && this.picture.frames < MIN_PICTURE_FRAMES)
          this.framesWithoutPicture = FRAMES_WITHOUT_PICTURE
        if (this.framesWithoutPicture > 0) {
          this.framesWithoutPicture--
          return false
        }
      }
      this.picture =
        (vectors?.() && this.drawPicture(surface, next, paint)) ||
        this.paintPicture(surface, next, ratio, paint)
      place = this.picture && placeOf(this.picture, viewport)
      if (!place) return false
    }
    const picture = this.picture!
    picture.frames++
    const { x, y, scale } = place
    const { style } = picture.content
    style.transform = `matrix(${scale},0,0,${scale},${x},${y})`
    // Then the browser only moves its layer. It would not sharpen one in a zoom.
    const layer = picture.scale === scale ? 'transform' : ''
    if (style.willChange !== layer) style.willChange = layer
    picture.scale = scale
    this.show(picture)
    this.repaintAtRest(repaint, PICTURE_REST_DELAY_MS)
    return true
  }

  /** The browser copies a canvas for each frame, even one that nobody sees. */
  private show({ surface, frame, content }: Picture): void {
    if (frame.style.display === 'none') frame.style.display = ''
    if (!frame.parentNode) surface.after(frame)
    // Still there for the pointer.
    surface.style.opacity = '0'
    if (this.emptied || isCanvas(content)) return
    const { width, height } = surface
    this.emptied = { surface, width, height }
    surface.width = surface.height = 1
  }

  private fillSurface(): void {
    if (!this.emptied) return
    const { surface, width, height } = this.emptied
    surface.width = width
    surface.height = height
    this.emptied = undefined
  }

  private drawPicture(
    surface: HTMLCanvasElement,
    next: RenderSnapshot,
    paint: PaintPicture
  ): Picture | undefined {
    const { ownerDocument } = surface
    const measure = surface.getContext('2d')
    if (!measure) return undefined
    const { viewport } = next
    // More names would need more time to find their places.
    const margin = next.labels.some(({ style }) => style.visible)
      ? MARGIN
      : VECTOR_MARGIN
    const wide = {
      ...viewport,
      width: Math.ceil(viewport.width * (1 + 2 * margin)),
      height: Math.ceil(viewport.height * (1 + 2 * margin))
    }
    const vectors = drawVectors(ownerDocument, measure, (context) =>
      paint(context, wide, 1)
    )
    if (!vectors) return undefined
    vectors.setAttribute('width', `${wide.width}`)
    vectors.setAttribute('height', `${wide.height}`)
    // Nothing of what the page sets for its own drawings.
    vectors.style.all = 'initial'
    vectors.style.display = 'block'
    // The browser moves a box without looking at the styles of the shapes.
    const content = ownerDocument.createElement('div')
    Object.assign(content.style, PLACE, { background: this.colorBehind(next) })
    content.append(vectors)
    return this.framed(surface, content, next, wide)
  }

  private framed(
    surface: HTMLCanvasElement,
    content: Picture['content'],
    snapshot: RenderSnapshot,
    viewport: ViewportState
  ): Picture {
    const old = this.picture
    if (old?.content === content)
      return { ...old, snapshot, viewport, frames: 0 }
    old?.frame.remove()
    const frame = createFrame(surface.ownerDocument)
    // Style sheets of the page do not reach the shapes there.
    const isVector = !isCanvas(content)
    ;(isVector ? frame.attachShadow({ mode: 'open' }) : frame).append(content)
    return { surface, frame, content, viewport, snapshot, frames: 0 }
  }

  private paintPicture(
    surface: HTMLCanvasElement,
    next: RenderSnapshot,
    ratio: number,
    paint: PaintPicture
  ): Picture | undefined {
    this.fillSurface()
    const { viewport } = next
    const room = Math.sqrt(
      MAX_PICTURE_PIXELS / (surface.width * surface.height)
    )
    const margin = Math.min(MARGIN, (room - 1) / 2)
    if (margin < MIN_MARGIN) return undefined
    // Whole pixels, so that a picture at rest is as sharp as the page.
    const x = Math.floor(surface.width * margin),
      y = Math.floor(surface.height * margin)
    const old = this.picture?.content
    const canvas =
      old && isCanvas(old) ? old : createPictureCanvas(surface.ownerDocument)
    const context = canvas.getContext('2d')
    if (!context) return undefined
    canvas.width = surface.width + 2 * x
    canvas.height = surface.height + 2 * y
    context.fillStyle = this.colorBehind(next)
    context.fillRect(0, 0, canvas.width, canvas.height)
    const wide = {
      ...viewport,
      width: viewport.width + (2 * x) / ratio,
      height: viewport.height + (2 * y) / ratio
    }
    paint(context, wide, ratio)
    canvas.style.width = `${wide.width}px`
    canvas.style.height = `${wide.height}px`
    return this.framed(surface, canvas, next, wide)
  }

  private colorBehind({ theme }: RenderSnapshot): string {
    return this.backdrop ? 'transparent' : theme.backgroundColor
  }

  private repaintAtRest(repaint: () => void, delay: number): void {
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.settle = true
      repaint()
    }, delay)
  }

  /**
   * The canvas shows the graph itself again. Vectors wait for the next move,
   * because drawing them costs more than keeping them.
   */
  rest(): void {
    const { picture } = this
    if (!picture || isCanvas(picture.content)) return this.clear()
    this.stop()
    picture.frame.style.display = 'none'
    picture.surface.style.opacity = ''
  }

  private stop(): void {
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
    this.settle = false
    this.fillSurface()
    if (this.bitmap) this.bitmap.width = this.bitmap.height = 0
    this.bitmap = undefined
  }

  clear(): void {
    this.stop()
    const { picture } = this
    if (!picture) return
    if (isCanvas(picture.content)) {
      const canvas = picture.content
      canvas.width = canvas.height = 0
    }
    picture.surface.style.opacity = ''
    picture.frame.remove()
    this.picture = undefined
  }
}

export function createViewportRaster(): CanvasViewportRaster {
  return new CanvasViewportRaster()
}

function sameContent(a: RenderSnapshot, b: RenderSnapshot): boolean {
  return (
    a.nodes === b.nodes &&
    a.edges === b.edges &&
    a.labels === b.labels &&
    a.interaction === b.interaction &&
    a.theme.backgroundColor === b.theme.backgroundColor
  )
}

function sameCamera(a: ViewportState, b: ViewportState): boolean {
  return (
    a.zoom === b.zoom && a.center.x === b.center.x && a.center.y === b.center.y
  )
}

const isCanvas = (content: HTMLElement): content is HTMLCanvasElement =>
  'getContext' in content

const PLACE = {
  position: 'absolute',
  left: '0',
  top: '0',
  maxWidth: 'none',
  transformOrigin: '0 0'
} as const

function createFrame(document: Document): HTMLElement {
  const frame = document.createElement('div')
  frame.setAttribute('aria-hidden', 'true')
  Object.assign(frame.style, {
    position: 'absolute',
    inset: '0',
    overflow: 'hidden',
    pointerEvents: 'none'
  })
  return frame
}

function createPictureCanvas(document: Document): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  Object.assign(canvas.style, PLACE)
  return canvas
}

/** Where a picture belongs on the page. Undefined if it does not cover it. */
function placeOf({ viewport }: Picture, next: ViewportState) {
  const scale = next.zoom / viewport.zoom
  if (!(scale <= MAX_PICTURE_SCALE && scale >= 1 / MAX_PICTURE_SCALE))
    return undefined
  // Both cameras look at the middle of their page.
  const x =
    (next.width - viewport.width * scale) / 2 +
    (viewport.center.x - next.center.x) * next.zoom
  const y =
    (next.height - viewport.height * scale) / 2 +
    (viewport.center.y - next.center.y) * next.zoom
  return x <= 0 &&
    y <= 0 &&
    x + viewport.width * scale >= next.width &&
    y + viewport.height * scale >= next.height
    ? { x, y, scale }
    : undefined
}

function rasterDestination(
  previous: ViewportState,
  next: ViewportState,
  surface: HTMLCanvasElement
): { x: number; y: number; width: number; height: number } | undefined {
  if (
    previous.width !== next.width ||
    previous.height !== next.height ||
    next.width <= 0 ||
    next.height <= 0
  )
    return undefined
  const scale = next.zoom / previous.zoom
  const dx = (previous.center.x - next.center.x) * next.zoom
  const dy = (previous.center.y - next.center.y) * next.zoom
  if (
    ![scale, dx, dy].every(Number.isFinite) ||
    (scale === 1 && dx === 0 && dy === 0) ||
    scale < 0.65 ||
    scale > 1.5 ||
    Math.abs(dx) > next.width / 3 ||
    Math.abs(dy) > next.height / 3
  )
    return undefined
  return {
    x: (1 - scale) * (surface.width / 2) + (dx * surface.width) / next.width,
    y: (1 - scale) * (surface.height / 2) + (dy * surface.height) / next.height,
    width: surface.width * scale,
    height: surface.height * scale
  }
}
