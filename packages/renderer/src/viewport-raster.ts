import type { GraphBackdrop, RenderSnapshot } from './contract.js'
import type {
  PositionedRenderLabel,
  resolveRenderLabelLayouts
} from './label-rendering.js'
import type { ViewportState } from './viewport.js'
import { MIN_VIEWPORT_RASTER_ITEMS } from './large-graphs.js'
import { recordedCanvases } from './recorded-canvases.js'
import { drawVectors } from './vector-picture.js'

const MAX_BACKING_PIXELS = 8_388_608
const REST_DELAY_MS = 64
/** Between two turns of a wheel, a slow page can need more than a rest. */
const PICTURE_REST_DELAY_MS = 160
/** A longer pause between two frames is a rest, even on a slow computer. */
const MAX_FRAME_MS = 1_000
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
const FRAMES_WITHOUT_PICTURE = 5

/** The next picture is painted in this many frames, or fewer if it is urgent. */
const PICTURE_PARTS = 12
/** It starts once so much of the way to a limit of the shown one is used. */
const MAX_USED = 0.35
/** What the next picture may use of its margin to look ahead of the camera. */
const MAX_LEAD = 0.6

/** A camera at rest for this long gets a picture for its next move. */
const PREPARE_DELAY_MS = 250
/** Leaves room for other work between two parts. */
const PREPARE_STEP_MS = 16
/** Such a picture takes memory, so it goes if nobody moves the camera. */
const KEEP_MS = 60_000

/** One of several steps that paint a picture, as shares of its work. */
export interface PicturePart {
  from: number
  to: number
  /** What the first part resolves for all of them. */
  snapshot?: RenderSnapshot
  labels?: ReturnType<typeof resolveRenderLabelLayouts>
}

/** Paints the graph for a camera that sees more than the page, and tells its names. */
export type PaintPicture = (
  context: CanvasRenderingContext2D,
  viewport: ViewportState,
  ratio: number,
  /** Another snapshot than the one to show. */
  calm?: RenderSnapshot,
  /** Only this, on top of the parts before. */
  part?: PicturePart
) => readonly PositionedRenderLabel[]

export interface TopEdges {
  /** The last snapshot with nothing under the pointer. */
  readonly calm: RenderSnapshot | null
  /** Draws what covers the old look. Throws if something else changed. */
  readonly paint: (
    context: CanvasRenderingContext2D,
    before: RenderSnapshot,
    viewport: ViewportState
  ) => void
}

export interface PictureOptions {
  /** Whether painting only the page can be better on a slow computer. */
  readonly optional?: boolean
  /** Whether two snapshots differ in nothing but the camera. */
  readonly isSame?: IsSame
  /** Whether SVG can show all of it, which moves without any painting. */
  readonly vectors?: () => boolean
  /** Whether vectors can also stay at rest, see `hold`. */
  readonly canHold?: () => boolean
}

interface Picture {
  readonly surface: HTMLCanvasElement
  /** Lies over the page and cuts off the margin. */
  readonly frame: HTMLElement
  /** A canvas, or an element around vectors. */
  readonly content: HTMLElement
  readonly viewport: ViewportState
  /** In the pixels of the picture. */
  readonly labels: readonly PositionedRenderLabel[]
  snapshot: RenderSnapshot
  frames: number
  /** The last one, to tell a pan from a zoom. */
  scale?: number
  transform?: string
  /** Edges that lie over it with another look, such as under the pointer. */
  top?: { readonly element: SVGElement; snapshot: RenderSnapshot }
  /** What the page shows of it, or null while it waits below the canvas. */
  shown: RenderSnapshot | null
}

/** The next picture, while the page still moves the last one. */
interface PendingPicture extends CanvasContent {
  readonly snapshot: RenderSnapshot
  /** How many parts are there. */
  done: number
  /** Complete once all parts are. */
  labels: readonly PositionedRenderLabel[]
  readonly paint: (parts: number) => void
}

interface CanvasContent {
  readonly content: HTMLCanvasElement
  readonly viewport: ViewportState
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
  /** The work on a picture for the next move, while the camera rests. */
  private preparing:
    | { timer: ReturnType<typeof setTimeout>; content?: PendingPicture }
    | undefined
  /** How many prepared pictures in a row nobody needed. */
  private unused = 0
  private release: ReturnType<typeof setTimeout> | undefined
  private lastMove = -Infinity
  /** The picture before, while it fades out over the new one. */
  private fading: { stop(): void } | undefined
  /** The size of the canvas below a vector picture, which is empty meanwhile. */
  private emptied:
    { surface: HTMLCanvasElement; width: number; height: number } | undefined
  /** How to draw changed edges over vectors that stay. */
  top: TopEdges | null = null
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
    {
      optional = false,
      vectors,
      canHold,
      isSame = sameContent
    }: PictureOptions = {}
  ): boolean {
    const { viewport } = next
    if (
      this.settle ||
      sameCamera(previous.viewport, viewport) ||
      recordedCanvases.has(surface) ||
      surface.width === 0 ||
      surface.height === 0
    )
      return false
    this.finishPreparing(next, isSame)
    if (
      !isSame(previous, next) &&
      // A picture from before can show it although the page does not yet.
      !(this.picture?.shown === null && fits(this.picture, next, isSame))
    )
      return false
    const now = performance.now()
    const pause = now - this.lastMove
    this.lastMove = now
    // An exact paint between two slow frames would make both even slower.
    const restDelay =
      pause < MAX_FRAME_MS
        ? Math.max(PICTURE_REST_DELAY_MS, 1.5 * pause)
        : PICTURE_REST_DELAY_MS
    // A fast move before says nothing about this one.
    if (pause > PICTURE_REST_DELAY_MS) this.framesWithoutPicture = 0
    const kept = this.picture
    let place =
      kept &&
      fits(kept, next, isSame) &&
      (kept.shown || isSameZoom(kept.viewport, previous.viewport))
        ? placeOf(kept, viewport)
        : undefined
    if (
      kept &&
      isCanvas(kept.content) &&
      this.prepareNext(kept, place, surface, next, ratio, paint)
    )
      place = placeOf(this.picture!, viewport)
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
    this.unused = 0
    this.last = { viewport, used: place.used }
    this.fading?.stop()
    this.put(picture, next, place, true)
    this.repaintAtRest(() => {
      // As sharp as it gets. Asking for a frame would only take time.
      if (this.shown && picture.scale === 1 && canHold?.()) {
        this.settle = false
        picture.content.style.willChange = ''
      } else repaint()
    }, restDelay)
    return true
  }

  /** The names of the picture on the page, and where it lies there. */
  labelsOf(
    shown: RenderSnapshot
  ): (Place & Pick<Picture, 'labels'>) | undefined {
    const { picture } = this
    if (picture?.shown !== shown) return undefined
    const place = placeOf(picture, shown.viewport)
    return place && { ...place, labels: picture.labels }
  }

  /** What vectors on the page show, also at rest. */
  get shown(): RenderSnapshot | null {
    const { picture } = this
    return picture && !isCanvas(picture.content) ? picture.shown : null
  }

  /**
   * Lets vectors stay on the page while the camera rests. They are as sharp as
   * the canvas then, which would need a complete paint. False if the canvas has
   * to show the next snapshot.
   */
  hold(
    next: RenderSnapshot,
    paint: PaintPicture,
    isSame: IsSame,
    /** 0 if the change should be there at once. */
    fadeMs: number
  ): boolean {
    const { picture, shown } = this
    if (!picture || !shown || recordedCanvases.has(picture.surface))
      return false
    const { settle } = this
    const isStill = sameCamera(shown.viewport, next.viewport)
    const canChange = onlyInteraction(shown, next)
    const isKept =
      fits(picture, next, isSame, fadeMs) ||
      (canChange && this.drawTop(picture, next, fadeMs))
    if (!isStill && !settle) {
      // The next frame of a move.
      if (isKept) picture.shown = { ...next, viewport: shown.viewport }
      return false
    }
    if (!isKept && !canChange) return false
    let place = isKept ? placeOf(picture, next.viewport) : undefined
    // Lines and dashes have the width of the page only without a zoom.
    if (place?.scale !== 1) {
      const canFade = fadeMs > 0 && place === undefined
      const drawn = this.drawPicture(picture.surface, next, paint, canFade)
      if (!drawn) return false
      this.picture = drawn
      place = placeOf(drawn, next.viewport)
      if (!place) return false
      if (canFade) this.fadeOut(picture, fadeMs)
    }
    if (this.timer !== undefined && this.settle) clearTimeout(this.timer)
    this.settle = false
    this.put(this.picture!, next, place, false)
    return true
  }

  private drawTop(
    picture: Picture,
    next: RenderSnapshot,
    fadeMs: number
  ): boolean {
    const { surface, viewport, snapshot } = picture
    const element = this.topOf(surface, snapshot, viewport)
    if (!element) return false
    dropTop(picture, fadeMs)
    addTop(picture, element, next)
    if (fadeMs > 0) fade(element, [0, 1], fadeMs)
    return true
  }

  /** The edges that cover those of an earlier snapshot, if that is enough. */
  private topOf(
    surface: HTMLCanvasElement,
    before: RenderSnapshot,
    viewport: ViewportState
  ): SVGElement | undefined {
    const measure = surface.getContext('2d')
    const { top } = this
    if (!top || !measure) return undefined
    const element = drawVectors(surface.ownerDocument, measure, (context) =>
      top.paint(context, before, viewport)
    )
    if (element) sizeOf(element, viewport)
    return element
  }

  private fadeOut({ frame, content }: Picture, duration: number): void {
    this.fading?.stop()
    content.style.willChange = ''
    // It lies over the new one, which comes after the canvas.
    this.picture!.frame.after(frame)
    fade(frame, [1, 0], duration)
    const timer = setTimeout(() => this.fading?.stop(), duration)
    this.fading = {
      stop: () => {
        clearTimeout(timer)
        frame.remove()
        this.fading = undefined
      }
    }
  }

  private put(
    picture: Picture,
    next: RenderSnapshot,
    { x, y, scale }: { x: number; y: number; scale: number },
    isMoving: boolean
  ): void {
    const { style } = picture.content
    const transform = `matrix(${scale},0,0,${scale},${x},${y})`
    // Even the same value would cost the browser a look at the whole page.
    if (picture.transform !== transform)
      style.transform = picture.transform = transform
    // Then the browser only moves its layer. It would not sharpen one in a zoom.
    const layer = isMoving && picture.scale === scale ? 'transform' : ''
    if (style.willChange !== layer) style.willChange = layer
    picture.scale = scale
    picture.shown = next
    this.show(picture)
  }

  /** The browser copies a canvas for each frame, even one that nobody sees. */
  private show({ surface, frame, content }: Picture): void {
    if (frame.style.display === 'none') frame.style.display = ''
    if (!frame.parentNode) surface.after(frame)
    if (isCanvas(content)) {
      // Still there for the pointer.
      surface.style.opacity = '0'
      return
    }
    if (this.emptied) return
    // The page below gets the pointer then. A canvas that is there without being
    // seen would keep the browser from drawing cards and edges in one go.
    surface.style.visibility = 'hidden'
    const { width, height } = surface
    this.emptied = { surface, width, height }
    surface.width = surface.height = 1
  }

  private fillSurface(): void {
    if (!this.emptied) return
    const { surface, width, height } = this.emptied
    surface.width = width
    surface.height = height
    surface.style.visibility = ''
    this.emptied = undefined
  }

  private drawPicture(
    surface: HTMLCanvasElement,
    next: RenderSnapshot,
    paint: PaintPicture,
    /** The old one stays on the page. */
    keepOld = false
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
    // Without the edge under the pointer, which soon looks like others again.
    const calm = this.top?.calm
    const top = calm && calm !== next && this.topOf(surface, calm, wide)
    let labels: Picture['labels'] = []
    const vectors = drawVectors(ownerDocument, measure, (context) => {
      labels = paint(context, wide, 1, top ? calm : undefined)
    })
    if (!vectors) return undefined
    this.dropCanvases()
    sizeOf(vectors, wide)
    // The browser moves a box without looking at the styles of the shapes.
    const content = ownerDocument.createElement('div')
    Object.assign(content.style, PLACE, { background: this.colorBehind(next) })
    content.append(vectors)
    const base = top ? calm : next
    const picture = this.framed(surface, content, base, wide, labels, keepOld)
    if (top) addTop(picture, top, next)
    return picture
  }

  private framed(
    surface: HTMLCanvasElement,
    content: Picture['content'],
    snapshot: RenderSnapshot,
    viewport: ViewportState,
    labels: Picture['labels'],
    keepOld = false
  ): Picture {
    const old = this.picture
    if (old?.content === content)
      return { ...old, snapshot, viewport, labels, frames: 0 }
    if (!keepOld) old?.frame.remove()
    const frame = createFrame(surface.ownerDocument)
    // Style sheets of the page do not reach the shapes there.
    const isVector = !isCanvas(content)
    ;(isVector ? frame.attachShadow({ mode: 'open' }) : frame).append(content)
    return {
      surface,
      frame,
      content,
      viewport,
      labels,
      snapshot,
      frames: 0,
      shown: null
    }
  }

  /**
   * Paints a part of the next picture, so that no frame has to wait for all of
   * it. Shows it and returns true once it is complete.
   */
  private prepareNext(
    picture: Picture,
    place: Place | undefined,
    surface: HTMLCanvasElement,
    next: RenderSnapshot,
    ratio: number,
    paint: PaintPicture
  ): boolean {
    const { last } = this
    if (!last) return false
    if (!this.pending && place && place.used > MAX_USED) {
      this.pending = this.startPicture(surface, next, ratio, paint, last)
      if (this.pending) picture.frame.append(this.pending.content)
    }
    const { pending } = this
    if (!pending) return false
    if (!placeOf(pending, next.viewport)) {
      // The camera went elsewhere.
      this.keepSpare(pending.content)
      this.pending = undefined
      return false
    }
    const framesLeft = place
      ? Math.max(1, (1 - place.used) / Math.max(1e-6, place.used - last.used))
      : 1
    pending.paint(
      Math.max(1, Math.ceil((PICTURE_PARTS - pending.done) / framesLeft))
    )
    if (pending.done < PICTURE_PARTS) return false
    this.keepSpare(picture.content as HTMLCanvasElement)
    const { content, viewport, snapshot, labels } = pending
    content.style.opacity = ''
    const { frame, shown } = picture
    this.picture = {
      ...{ surface, frame, content, viewport, labels, snapshot, shown },
      frames: 0
    }
    this.pending = undefined
    return true
  }

  private keepSpare(canvas: HTMLCanvasElement): void {
    canvas.style.display = 'none'
    this.spare = canvas
  }

  private dropCanvases(): void {
    for (const canvas of [this.pending?.content, this.spare])
      if (canvas) {
        canvas.width = canvas.height = 0
        canvas.remove()
      }
    this.pending = this.spare = undefined
  }

  private paintPicture(
    surface: HTMLCanvasElement,
    next: RenderSnapshot,
    ratio: number,
    paint: PaintPicture
  ): Picture | undefined {
    this.fillSurface()
    const old = this.picture?.content
    if (old && isCanvas(old)) this.spare ??= old
    const picture = this.startPicture(surface, next, ratio, paint)
    if (!picture) return undefined
    picture.paint(PICTURE_PARTS)
    const { content, viewport, labels } = picture
    content.style.opacity = ''
    if (old && old !== content && isCanvas(old)) this.keepSpare(old)
    return this.framed(surface, content, next, viewport, labels)
  }

  /**
   * Paints a picture for the next move in short steps while the camera rests,
   * so that the first frame of the move does not have to wait for it.
   */
  prepare(
    surface: HTMLCanvasElement,
    next: RenderSnapshot,
    ratio: number,
    paint: PaintPicture,
    isSame: IsSame
  ): void {
    this.stopPreparing()
    if (recordedCanvases.has(surface)) return
    const step = () => {
      const job = this.preparing!
      try {
        if (!job.content) {
          const { picture } = this
          const place = picture && placeOf(picture, next.viewport)
          if (
            place &&
            place.used <= MAX_USED &&
            isSameZoom(picture.viewport, next.viewport) &&
            fits(picture, next, isSame)
          ) {
            this.preparing = undefined
            return
          }
          this.clear()
          this.preparing = job
          job.content = this.startPicture(surface, next, ratio, paint)
          if (!job.content) return void (this.preparing = undefined)
          this.unused++
          const { content, viewport } = job.content
          this.picture = this.framed(surface, content, next, viewport, [])
          // The browser only draws what is part of the page.
          surface.after(this.picture.frame)
        }
        job.content.paint(1)
      } catch {
        // The move paints again and tells the application.
        return this.clear()
      }
      if (job.content.done < PICTURE_PARTS)
        job.timer = setTimeout(step, PREPARE_STEP_MS)
      else this.completePrepared()
    }
    this.preparing = {
      timer: setTimeout(step, PREPARE_DELAY_MS * 2 ** Math.min(8, this.unused))
    }
  }

  private completePrepared(): void {
    const { content } = this.preparing!
    this.stopPreparing()
    const { picture } = this
    if (!content || !picture) return
    // The page draws it once more like this, below what it shows.
    content.content.style.opacity = ''
    picture.frame.style.display = 'none'
    this.picture = {
      ...picture,
      labels: content.labels,
      // Not a picture that the page left too soon.
      frames: MIN_PICTURE_FRAMES
    }
    this.releaseLater()
  }

  /** The move starts before the picture is complete. */
  private finishPreparing(next: RenderSnapshot, isSame: IsSame): void {
    const { preparing, picture } = this
    if (!preparing) return
    const { content } = preparing
    if (!content || !picture) return this.stopPreparing()
    if (placeOf(picture, next.viewport) && fits(picture, next, isSame)) {
      content.paint(PICTURE_PARTS)
      this.completePrepared()
    } else this.clear()
  }

  private stopPreparing(): void {
    clearTimeout(this.preparing?.timer)
    this.preparing = undefined
  }

  private releaseLater(): void {
    clearTimeout(this.release)
    this.release = setTimeout(() => {
      if (this.picture?.shown === null) this.clear()
    }, KEEP_MS)
  }

  /** An empty picture that nobody sees yet. */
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
    const canvas = this.spare ?? createPictureCanvas(surface.ownerDocument)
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
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    // The browser only draws a canvas in time that is part of the page.
    canvas.style.opacity = '0'
    canvas.style.display = ''
    const part: PicturePart = { from: 0, to: 0 }
    return {
      content: canvas,
      viewport: wide,
      snapshot: next,
      labels: [],
      done: 0,
      paint(parts) {
        part.from = part.to
        this.done = Math.min(PICTURE_PARTS, this.done + parts)
        part.to = this.done / PICTURE_PARTS
        this.labels = paint(context, wide, ratio, undefined, part)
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

  /**
   * The canvas shows the graph itself again. The picture waits for the next
   * move, because painting it costs more than keeping it.
   */
  rest(): void {
    const { picture } = this
    // It is not complete, and what comes next may look different.
    if (!picture || this.preparing?.content) return this.clear()
    this.stopPreparing()
    this.stop()
    this.dropCanvases()
    this.last = undefined
    picture.shown = null
    if (isCanvas(picture.content)) {
      picture.content.style.willChange = ''
      picture.frames = MIN_PICTURE_FRAMES
      this.releaseLater()
    }
    picture.frame.style.display = 'none'
    picture.surface.style.opacity = ''
  }

  private stop(): void {
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
    this.settle = false
    this.fading?.stop()
    this.fillSurface()
    if (this.bitmap) this.bitmap.width = this.bitmap.height = 0
    this.bitmap = undefined
  }

  clear(): void {
    this.stop()
    this.stopPreparing()
    clearTimeout(this.release)
    this.dropCanvases()
    this.last = undefined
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

export function sameContent(a: RenderSnapshot, b: RenderSnapshot): boolean {
  return (
    a.nodes === b.nodes &&
    a.edges === b.edges &&
    a.labels === b.labels &&
    a.interaction === b.interaction &&
    a.theme.backgroundColor === b.theme.backgroundColor
  )
}

/** Otherwise its lines are thicker or thinner than what the page shows. */
const isSameZoom = (a: ViewportState, b: ViewportState): boolean =>
  Math.abs(b.zoom / a.zoom - 1) < 0.02

function sameCamera(a: ViewportState, b: ViewportState): boolean {
  return (
    a.zoom === b.zoom && a.center.x === b.center.x && a.center.y === b.center.y
  )
}

/** Moved, new and removed items need the canvas, which is faster at them. */
const onlyInteraction = (a: RenderSnapshot, b: RenderSnapshot): boolean =>
  a.interaction !== b.interaction &&
  a.nodes.length === b.nodes.length &&
  a.edges.length === b.edges.length &&
  // The engine makes a new one for each frame.
  JSON.stringify(a.theme) === JSON.stringify(b.theme)

type IsSame = (a: RenderSnapshot, b: RenderSnapshot) => boolean

/** Whether vectors on the page or below the canvas show a snapshot. */
function fits(
  picture: Picture,
  next: RenderSnapshot,
  isSame: IsSame,
  fadeMs = 0
): boolean {
  if (picture.top && isSame(picture.top.snapshot, next)) {
    picture.top.snapshot = next
    return true
  }
  if (!isSame(picture.snapshot, next)) return false
  // Later ones are compared faster with a recent one.
  picture.snapshot = next
  dropTop(picture, fadeMs)
  return true
}

function addTop(
  picture: Picture,
  element: SVGElement,
  snapshot: RenderSnapshot
): void {
  Object.assign(element.style, { position: 'absolute', left: '0', top: '0' })
  picture.top = { element, snapshot }
  picture.content.append(element)
}

function dropTop(picture: Picture, fadeMs: number): void {
  const element = picture.top?.element
  picture.top = undefined
  if (!element) return
  if (fadeMs === 0) return element.remove()
  fade(element, [1, 0], fadeMs)
  setTimeout(() => element.remove(), fadeMs)
}

/** The browser does this without the main thread. */
function fade(element: Element, opacity: number[], duration: number): void {
  element.animate?.({ opacity }, { duration, easing: 'ease-out', fill: 'both' })
}

function sizeOf(
  vectors: SVGElement,
  { width, height }: { width: number; height: number }
): void {
  vectors.setAttribute('width', `${width}`)
  vectors.setAttribute('height', `${height}`)
  // Nothing of what the page sets for its own drawings.
  vectors.style.all = 'initial'
  vectors.style.display = 'block'
  // Otherwise, the graph would miss the wheel and the pointer.
  vectors.style.pointerEvents = 'none'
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
