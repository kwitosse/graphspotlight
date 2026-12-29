import type { GraphBackdrop, RenderSnapshot } from './contract.js'
import type { ViewportState } from './viewport.js'
import { MIN_VIEWPORT_RASTER_ITEMS } from './large-graphs.js'

const MAX_BACKING_PIXELS = 8_388_608
const REST_DELAY_MS = 64
/** Between two turns of a wheel, a slow page can need more than a rest. */
const PICTURE_REST_DELAY_MS = 160
/** Mobile browsers show nothing on a larger canvas. */
const MAX_PICTURE_PIXELS = 16_777_216
/** What a picture adds on each side, as a share of the page. */
const MARGIN = 0.25
const MIN_MARGIN = 0.05
/** Strokes and names keep their size on screen, so a zoom soon needs new ones. */
const MAX_PICTURE_SCALE = 1.5
/** A picture that the page leaves sooner than this was not worth its margin. */
const MIN_PICTURE_FRAMES = 3
/** Paints without a margin after that, until the next try. */
const FRAMES_WITHOUT_PICTURE = 30

/** The next picture is painted in this many frames, or fewer if it is urgent. */
const PICTURE_PARTS = 12
/** It starts once so much of the way to a limit of the shown one is used. */
const MAX_USED = 0.35
/** What the next picture may use of its margin to look ahead of the camera. */
const MAX_LEAD = 0.6

/**
 * Paints the graph for a camera that sees more than the page. The result paints
 * one share of the work on top of the shares before it.
 */
export type PaintPicture = (
  viewport: ViewportState
) => (context: CanvasRenderingContext2D, from: number, to: number) => void

interface Picture {
  readonly surface: HTMLCanvasElement
  /** Lies over the page and cuts off the margin. */
  readonly frame: HTMLElement
  readonly canvas: HTMLCanvasElement
  readonly viewport: ViewportState
  frames: number
}

/** The next picture, while the page still moves the last one. */
interface PendingPicture extends Picture {
  readonly paint: (parts: number) => void
  parts: number
}

/** One bounded copy of the last exact paint, reused across camera-only frames. */
export class CanvasViewportRaster {
  private bitmap: HTMLCanvasElement | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private settle = false
  private picture: Picture | undefined
  private pending: PendingPicture | undefined
  /** The canvas of the last picture, for the next one. */
  private spare: HTMLCanvasElement | undefined
  /** The camera of the last frame, and what it used of the shown picture. */
  private last: { viewport: ViewportState; used: number } | undefined
  private framesWithoutPicture = 0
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
    /** Whether painting only the page can be better on a slow computer. */
    optional = false
  ): boolean {
    const { viewport } = next
    if (
      this.settle ||
      !sameContent(previous, next) ||
      sameCamera(previous.viewport, viewport) ||
      surface.width === 0 ||
      surface.height === 0
    )
      return false
    let place = this.picture && placeOf(this.picture, next.viewport)
    if (this.prepareNext(place, surface, next, ratio, paint))
      place = placeOf(this.picture!, next.viewport)
    if (!place) {
      if (optional) {
        if (this.picture && this.picture.frames < MIN_PICTURE_FRAMES)
          this.framesWithoutPicture = FRAMES_WITHOUT_PICTURE
        if (this.framesWithoutPicture > 0) {
          this.framesWithoutPicture--
          return false
        }
      }
      this.paintPicture(surface, next, ratio, paint)
      place = this.picture && placeOf(this.picture, next.viewport)
      if (!place) return false
    }
    this.picture!.frames++
    const { x, y, scale, used } = place
    this.last = { viewport, used }
    this.picture!.canvas.style.transform = `matrix(${scale},0,0,${scale},${x},${y})`
    this.repaintAtRest(repaint, PICTURE_REST_DELAY_MS)
    return true
  }

  /**
   * Paints a part of the next picture, so that no frame has to wait for all of
   * it. Shows it and returns true once it is complete.
   */
  private prepareNext(
    place: Place | undefined,
    surface: HTMLCanvasElement,
    next: RenderSnapshot,
    ratio: number,
    paint: PaintPicture
  ): boolean {
    const { picture, last } = this
    if (!picture || !last) return false
    if (!this.pending && place && place.used > MAX_USED)
      this.pending = this.startPicture(surface, next, ratio, paint, last)
    const { pending } = this
    if (!pending) return false
    if (!placeOf(pending, next.viewport)) {
      // The camera went elsewhere.
      this.spare = pending.canvas
      this.pending = undefined
      return false
    }
    const framesLeft = place
      ? Math.max(1, (1 - place.used) / Math.max(1e-6, place.used - last.used))
      : 1
    pending.paint(
      Math.max(1, Math.ceil((PICTURE_PARTS - pending.parts) / framesLeft))
    )
    if (pending.parts < PICTURE_PARTS) return false
    this.show(pending)
    return true
  }

  private show(picture: Picture): void {
    const last = this.picture?.canvas
    if (last) last.style.opacity = '0'
    picture.canvas.style.opacity = ''
    this.spare = last
    this.picture = picture
    this.pending = undefined
  }

  private paintPicture(
    surface: HTMLCanvasElement,
    next: RenderSnapshot,
    ratio: number,
    paint: PaintPicture
  ): void {
    const picture = this.startPicture(surface, next, ratio, paint)
    if (!picture) return
    picture.paint(PICTURE_PARTS)
    this.show(picture)
    // Still there for the pointer.
    surface.style.opacity = '0'
  }

  /** An empty picture in the page that nobody sees yet. */
  private startPicture(
    surface: HTMLCanvasElement,
    next: RenderSnapshot,
    ratio: number,
    paint: PaintPicture,
    /** Where the camera comes from, for a picture of where it goes. */
    from?: { readonly viewport: ViewportState }
  ): PendingPicture | undefined {
    const { viewport } = next
    const room = Math.sqrt(
      MAX_PICTURE_PIXELS / (surface.width * surface.height)
    )
    const margin = Math.min(MARGIN, (room - 1) / 2)
    if (margin < MIN_MARGIN) return undefined
    // Whole pixels, so that a picture at rest is as sharp as the page.
    const x = Math.floor(surface.width * margin),
      y = Math.floor(surface.height * margin)
    const frame = this.picture?.frame ?? createFrame(surface)
    const canvas = this.spare ?? createPictureCanvas(surface)
    this.spare = undefined
    const context = canvas.getContext('2d')
    if (!context) return undefined
    canvas.width = surface.width + 2 * x
    canvas.height = surface.height + 2 * y
    context.fillStyle = this.colorBehind(next)
    context.fillRect(0, 0, canvas.width, canvas.height)
    const width = viewport.width + (2 * x) / ratio,
      height = viewport.height + (2 * y) / ratio
    const wide = {
      ...(from
        ? cameraAhead(from.viewport, viewport, width, height)
        : viewport),
      width,
      height
    }
    canvas.style.width = `${wide.width}px`
    canvas.style.height = `${wide.height}px`
    // The browser only draws a canvas in time that is part of the page.
    canvas.style.opacity = '0'
    if (!canvas.parentNode) frame.append(canvas)
    if (!frame.parentNode) surface.after(frame)
    const paintPart = paint(wide)
    return {
      surface,
      frame,
      canvas,
      viewport: wide,
      frames: 0,
      parts: 0,
      paint(parts) {
        const to = Math.min(PICTURE_PARTS, this.parts + parts)
        paintPart(context, this.parts / PICTURE_PARTS, to / PICTURE_PARTS)
        this.parts = to
      }
    }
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

  clear(): void {
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
    this.settle = false
    for (const canvas of [
      this.bitmap,
      this.picture?.canvas,
      this.pending?.canvas,
      this.spare
    ])
      if (canvas) canvas.width = canvas.height = 0
    if (this.picture) {
      this.picture.surface.style.opacity = ''
      this.picture.frame.remove()
    }
    this.bitmap = this.picture = this.pending = this.spare = undefined
    this.last = undefined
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

function createFrame({ ownerDocument }: HTMLCanvasElement): HTMLElement {
  const frame = ownerDocument.createElement('div')
  frame.setAttribute('aria-hidden', 'true')
  Object.assign(frame.style, {
    position: 'absolute',
    inset: '0',
    overflow: 'hidden',
    pointerEvents: 'none'
  })
  return frame
}

function createPictureCanvas({
  ownerDocument
}: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = ownerDocument.createElement('canvas')
  Object.assign(canvas.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    maxWidth: 'none',
    transformOrigin: '0 0'
  })
  return canvas
}

/** Where the camera will be soon, if a picture from there shows the page now. */
function cameraAhead(
  last: ViewportState,
  now: ViewportState,
  width: number,
  height: number
): ViewportState {
  for (let frames = PICTURE_PARTS; frames >= 1; frames /= 2) {
    const ahead = {
      ...now,
      zoom: now.zoom * (now.zoom / last.zoom) ** frames,
      center: {
        x: now.center.x + (now.center.x - last.center.x) * frames,
        y: now.center.y + (now.center.y - last.center.y) * frames
      }
    }
    const place = placeOf({ viewport: { ...ahead, width, height } }, now)
    if (place && place.used <= MAX_LEAD) return ahead
  }
  return now
}

interface Place {
  readonly x: number
  readonly y: number
  readonly scale: number
  /** 0 for the camera it was painted for, 1 where it stops to be of use. */
  readonly used: number
}

/** Where a picture belongs on the page. Undefined if it does not cover it. */
function placeOf(
  { viewport }: Pick<Picture, 'viewport'>,
  next: ViewportState
): Place | undefined {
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
  const roomX = Math.min(-x, x + viewport.width * scale - next.width),
    roomY = Math.min(-y, y + viewport.height * scale - next.height)
  if (!(roomX >= 0 && roomY >= 0)) return undefined
  const used = Math.max(
    1 - (2 * roomX) / (viewport.width - next.width),
    1 - (2 * roomY) / (viewport.height - next.height),
    Math.abs(Math.log(scale)) / Math.log(MAX_PICTURE_SCALE)
  )
  return { x, y, scale, used }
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
