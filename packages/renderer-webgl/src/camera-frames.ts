import { linkProgram, required, type GlProgram } from './gl-program.js'

/** Where the scene origin is on screen in CSS pixels, and the zoom. */
export interface CameraPlacement {
  readonly scale: number
  readonly offsetX: number
  readonly offsetY: number
}

interface ViewSize {
  readonly width: number
  readonly height: number
}

/** An image is a little larger than the page. */
export interface ImageSize extends ViewSize {
  /** Width and height in device pixels. */
  readonly pixels: readonly [number, number]
}

/** Paints a share of the scene into the bound framebuffer. */
export type PaintPart = (
  camera: CameraPlacement,
  part: { readonly from: number; readonly to: number },
  longest: number,
  size: ImageSize
) => void

/** How to paint the next image. */
export interface ImagePlan {
  /** Work for the graphics card, see `PART_WORK`. */
  readonly work: number
  /** See `DrawOptions`. With 0, the image shows everything. */
  readonly longest: number
  /**
   * Whether one frame has time for a whole image. Then the page never shows an
   * empty border.
   */
  readonly whole: boolean
}

const VERTEX = `#version 300 es
in vec2 aCorner;
uniform vec4 uRect;
uniform vec4 uPart;
out vec2 vPoint;
void main() {
  vec2 corner = aCorner * 0.5 + 0.5;
  vPoint = mix(uPart.xy, uPart.zw, corner);
  gl_Position = vec4(mix(uRect.xy, uRect.zw, corner), 0.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vPoint;
uniform sampler2D uImage;
out vec4 outColor;
void main() { outColor = texture(uImage, vPoint); }`

/** Left, bottom, width and height, in device pixels. */
export type PixelArea = readonly [number, number, number, number]

/** What an image shows. */
interface View {
  /** The camera of the page in its middle. */
  readonly camera: CameraPlacement
  /** Whether it reaches beyond that page. */
  readonly wide: boolean
}

interface Image {
  readonly texture: WebGLTexture
  readonly framebuffer: WebGLFramebuffer
}

/** What an image adds on each side, as a share of the page. */
const MARGIN = 0.1
/** Larger images would need too much memory. */
const MAX_IMAGE_PIXELS = 12_000_000
/** An image is shown until the next one is there, so it looks ahead of both. */
const LEAD = 1.5
/** How much an image grows before a new one has to be there. */
const MAX_BLUR = 1.5
/** Nobody sees a border that is narrower than this, in CSS pixels. */
const EDGE = 0.01
const MIN_PARTS = 8
const MAX_PARTS = 512
/**
 * Work for one part, about 4 ms on a laptop of 2025. The unit is a CSS pixel of
 * line, on a screen with two device pixels for each.
 */
export const PART_WORK = 2_000_000
const MIN_PART_WORK = PART_WORK / 16
/** Parts get larger up to this factor while nothing moves. */
const REST_FACTOR = 3
/** After two slower frames than this in a row, parts get smaller. */
const SLOW_FRAME_MS = 22
/** A longer pause belongs to the application, not to a slow frame. */
const PAUSE_MS = 250

/**
 * Keeps very large scenes moving while the camera does. Each frame shows the
 * last complete image under the new camera, and paints one part of the next
 * image. Once that is complete, it takes over.
 */
export class CameraFrames {
  private readonly program: GlProgram
  private readonly corners: WebGLBuffer
  private readonly vao: WebGLVertexArrayObject
  private images: [Image, Image] | null = null
  private samples: {
    buffer: WebGLRenderbuffer
    target: WebGLFramebuffer
  } | null = null
  /** The page in device pixels, and what an image adds on each side. */
  private width = 0
  private height = 0
  private marginX = 0
  private marginY = 0
  private shown: View | null = null
  /** The camera of the last frame. */
  private before: CameraPlacement | null = null
  /** Whether the shown image has all lines. */
  private complete = false
  private next: {
    readonly camera: CameraPlacement
    readonly wide: true
    readonly longest: number
    done: number
  } | null = null
  /** What one frame has time for. Less on a slower graphics card. */
  partWork = PART_WORK
  /** How long the last frame took, or 0 after a pause. */
  frameTime = 0
  private lastFrame = -Infinity
  private wasSlow = false
  /** Grows from frame to frame while the camera rests. */
  private restFactor = 1

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.program = linkProgram(
      gl,
      VERTEX,
      FRAGMENT,
      ['uRect', 'uPart', 'uImage'],
      ['aCorner']
    )
    this.corners = required(gl.createBuffer(), 'image corner buffer')
    this.vao = required(gl.createVertexArray(), 'image vertex array')
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    )
    const { aCorner } = this.program.attributes
    gl.enableVertexAttribArray(aCorner)
    gl.vertexAttribPointer(aCorner, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)
  }

  /** Remembers what was just painted on the canvas as a complete image. */
  capture(camera: CameraPlacement, complete: boolean): void {
    const { gl } = this
    this.next = null
    this.shown = null
    if (!this.allocate()) return
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, this.images![0].texture)
    const { width, height, marginX, marginY } = this
    gl.copyTexSubImage2D(
      gl.TEXTURE_2D,
      ...([0, marginX, marginY, 0, 0, width, height] as const)
    )
    gl.bindTexture(gl.TEXTURE_2D, null)
    this.shown = { camera, wide: false }
    this.before = camera
    this.complete = complete
  }

  /** Takes over a rectangle of the canvas, in device pixels from the bottom. */
  patch([x, y, width, height]: PixelArea): void {
    const { gl } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, this.images![0].texture)
    const { marginX, marginY } = this
    gl.copyTexSubImage2D(
      gl.TEXTURE_2D,
      ...([0, marginX + x, marginY + y, x, y, width, height] as const)
    )
    gl.bindTexture(gl.TEXTURE_2D, null)
  }

  /** Forgets the images, for example because the scene changed. */
  reset(): void {
    this.shown = null
    this.next = null
    this.before = null
  }

  /**
   * Paints a frame of a moving camera. Returns false, and paints nothing, if
   * the last image shows too little of this view.
   */
  paint(
    camera: CameraPlacement,
    size: ViewSize,
    background: readonly [number, number, number, number],
    now: number,
    plan: ImagePlan,
    paintPart: PaintPart
  ): boolean {
    if (!this.covers(camera, size)) return false
    // An image with all lines takes too long while the camera moves.
    if (plan.longest > 0 && this.next?.longest === 0) this.next = null
    this.pace(now)
    this.restFactor = 1
    let parts = this.partsFor(plan.work)
    if (plan.whole) {
      const left = this.framesLeft(camera, size)
      if (left === 0 && this.next && this.room(this.next, camera, size) < 0)
        this.next = null
      // The rest of the next image is there before the shown one is too small.
      parts = Math.min(parts, Math.max(1, left) / (1 - (this.next?.done ?? 0)))
    }
    const ahead = this.next ? camera : this.ahead(camera, size, parts * LEAD)
    this.before = camera
    this.paintNext(ahead, size, plan.longest, parts, paintPart)
    this.present(this.shown!, camera, size, background)
    return true
  }

  /**
   * Paints a part of the image with all lines, but nothing on the canvas.
   * Returns true once it is there.
   */
  refine(
    camera: CameraPlacement,
    size: ViewSize,
    now: number,
    work: number,
    paintPart: PaintPart
  ): boolean {
    const { next } = this
    if (next && (next.longest !== 0 || !sameCamera(next.camera, camera)))
      this.next = null
    this.pace(now)
    if (this.wasSlow) this.restFactor = Math.max(1, this.restFactor * 0.7)
    else this.restFactor = Math.min(REST_FACTOR, this.restFactor * 1.05)
    const parts = this.partsFor(work / this.restFactor)
    this.paintNext(camera, size, 0, parts, paintPart)
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null)
    return this.next === null
  }

  /** Forgets the unfinished image, because items look different now. */
  restart(): void {
    this.next = null
  }

  /** Whether the last image shows enough of this view. */
  covers(camera: CameraPlacement, size: ViewSize): boolean {
    const { gl, shown } = this
    return (
      shown !== null &&
      this.width === gl.drawingBufferWidth &&
      this.height === gl.drawingBufferHeight &&
      this.showsHalf(shown, camera, size)
    )
  }

  /** Whether an image of exactly this view exists. */
  shows(camera: CameraPlacement): boolean {
    const { gl, shown } = this
    return (
      shown !== null &&
      this.width === gl.drawingBufferWidth &&
      this.height === gl.drawingBufferHeight &&
      sameCamera(shown.camera, camera)
    )
  }

  /** Whether that image has all lines, too. */
  isComplete(camera: CameraPlacement): boolean {
    return this.complete && this.shows(camera)
  }

  /** Paints the last image under this camera. */
  show(
    camera: CameraPlacement,
    size: ViewSize,
    background: readonly [number, number, number, number]
  ): void {
    this.present(this.shown!, camera, size, background)
  }

  dispose(): void {
    const { gl } = this
    this.release()
    gl.deleteBuffer(this.corners)
    gl.deleteVertexArray(this.vao)
    gl.deleteProgram(this.program.program)
  }

  private present(
    shown: View,
    camera: CameraPlacement,
    size: ViewSize,
    background: readonly [number, number, number, number]
  ): void {
    const { gl } = this
    const [r, g, b, a] = background
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.width, this.height)
    gl.clearColor(r * a, g * a, b * a, a)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.disable(gl.BLEND)
    const { program, uniforms } = this.program
    gl.useProgram(program)
    const { left, right, top, bottom } = this.placed(shown, camera, size)
    gl.uniform4f(
      uniforms.uRect,
      (left / size.width) * 2 - 1,
      1 - (bottom / size.height) * 2,
      (right / size.width) * 2 - 1,
      1 - (top / size.height) * 2
    )
    const x = shown.wide ? 0 : this.marginX / (this.width + 2 * this.marginX)
    const y = shown.wide ? 0 : this.marginY / (this.height + 2 * this.marginY)
    gl.uniform4f(uniforms.uPart, x, y, 1 - x, 1 - y)
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform1i(uniforms.uImage, 0)
    gl.bindTexture(gl.TEXTURE_2D, this.images![0].texture)
    gl.bindVertexArray(this.vao)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.bindVertexArray(null)
    gl.bindTexture(gl.TEXTURE_2D, null)
  }

  /** One slow frame has many reasons. Two in a row had too much to paint. */
  private pace(now: number): void {
    const pause = now - this.lastFrame
    this.lastFrame = now
    this.frameTime = pause < PAUSE_MS ? pause : 0
    const isSlow = pause > SLOW_FRAME_MS && pause < PAUSE_MS
    if (isSlow && this.wasSlow)
      this.partWork = Math.max(MIN_PART_WORK, this.partWork * 0.8)
    this.wasSlow = isSlow
  }

  private partsFor(work: number): number {
    return Math.min(MAX_PARTS, Math.max(MIN_PARTS, work / this.partWork))
  }

  /** Where the camera will be soon, if an image from there fills the page now. */
  private ahead(
    camera: CameraPlacement,
    size: ViewSize,
    frames: number
  ): CameraPlacement {
    const { before } = this
    if (!before || sameCamera(before, camera)) return camera
    const factor = camera.scale / before.scale
    for (let lead = frames; lead >= 1; lead /= 2) {
      // The offsets follow the same steps as the point of the scene they show.
      const zoom = factor ** lead
      const steps =
        Math.abs(factor - 1) < 1e-9 ? lead : (zoom - 1) / (factor - 1)
      const next = (now: number, last: number) =>
        now * zoom + (now - last * factor) * steps
      const there = {
        scale: camera.scale * zoom,
        offsetX: next(camera.offsetX, before.offsetX),
        offsetY: next(camera.offsetY, before.offsetY)
      }
      if (this.room({ camera: there, wide: true }, camera, size) >= 0)
        return there
    }
    return camera
  }

  private paintNext(
    camera: CameraPlacement,
    size: ViewSize,
    longest: number,
    parts: number,
    paintPart: PaintPart
  ): void {
    const { gl, samples } = this
    const next = (this.next ??= { camera, wide: true, longest, done: 0 })
    const width = this.width + 2 * this.marginX,
      height = this.height + 2 * this.marginY
    // Device pixels to CSS pixels.
    const cssX = size.width / this.width,
      cssY = size.height / this.height
    const { scale, offsetX, offsetY } = next.camera
    gl.bindFramebuffer(gl.FRAMEBUFFER, samples!.target)
    const from = next.done
    next.done = Math.min(1, from + 1 / parts)
    // Rounding must not leave a last part of nearly nothing.
    if (next.done > 1 - 1e-6) next.done = 1
    paintPart(
      {
        scale,
        offsetX: offsetX + this.marginX * cssX,
        offsetY: offsetY + this.marginY * cssY
      },
      { from, to: next.done },
      next.longest,
      { width: width * cssX, height: height * cssY, pixels: [width, height] }
    )
    if (next.done < 1) return
    const [shown, spare] = this.images!
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, samples!.target)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, spare.framebuffer)
    gl.blitFramebuffer(
      0,
      0,
      width,
      height,
      0,
      0,
      width,
      height,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST
    )
    this.images = [spare, shown]
    this.shown = next
    this.complete = next.longest === 0
    this.next = null
  }

  /** The rectangle of an image on the page of another camera. */
  private placed(
    { camera: from, wide }: View,
    to: CameraPlacement,
    { width, height }: ViewSize
  ) {
    const factor = to.scale / from.scale
    const x = wide ? (this.marginX / this.width) * width : 0,
      y = wide ? (this.marginY / this.height) * height : 0
    const left = to.offsetX - (from.offsetX + x) * factor
    const top = to.offsetY - (from.offsetY + y) * factor
    return {
      left,
      top,
      right: left + (width + 2 * x) * factor,
      bottom: top + (height + 2 * y) * factor
    }
  }

  /** Whether the image is sharp enough and fills at least half of the view. */
  private showsHalf(
    image: View,
    camera: CameraPlacement,
    size: ViewSize
  ): boolean {
    if (!(camera.scale / image.camera.scale <= 2)) return false
    const { left, top, right, bottom } = this.placed(image, camera, size)
    const width = Math.min(right, size.width) - Math.max(left, 0)
    const height = Math.min(bottom, size.height) - Math.max(top, 0)
    return (
      width > 0 &&
      height > 0 &&
      width * height >= (size.width * size.height) / 2
    )
  }

  /** What the image has beyond the nearest border. Negative if it is empty. */
  private room(image: View, camera: CameraPlacement, size: ViewSize): number {
    const { left, top, right, bottom } = this.placed(image, camera, size)
    return (
      Math.min(-left, -top, right - size.width, bottom - size.height) + EDGE
    )
  }

  /** How many frames the shown image still fills the page and is sharp enough. */
  private framesLeft(camera: CameraPlacement, size: ViewSize): number {
    const shown = this.shown!
    const reserves = (at: CameraPlacement) => [
      this.room(shown, at, size),
      Math.log((MAX_BLUR * shown.camera.scale) / at.scale)
    ]
    const now = reserves(camera)
    if (Math.min(...now) < 0) return 0
    const last = this.before ? reserves(this.before) : now
    return Math.min(
      ...now.map((reserve, index) =>
        last[index] > reserve ? reserve / (last[index] - reserve) : Infinity
      )
    )
  }

  /** Returns false if this context cannot paint into images. */
  private allocate(): boolean {
    const { gl } = this
    const pageWidth = gl.drawingBufferWidth,
      pageHeight = gl.drawingBufferHeight
    if (this.images && this.width === pageWidth && this.height === pageHeight)
      return true
    this.release()
    this.width = pageWidth
    this.height = pageHeight
    const room = Math.min(
      Math.sqrt(MAX_IMAGE_PIXELS / (pageWidth * pageHeight)),
      Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) /
        Math.max(pageWidth, pageHeight)
    )
    const margin = Math.max(0, Math.min(MARGIN, (room - 1) / 2))
    this.marginX = Math.floor(pageWidth * margin)
    this.marginY = Math.floor(pageHeight * margin)
    const width = pageWidth + 2 * this.marginX,
      height = pageHeight + 2 * this.marginY
    const createImage = (): Image => {
      const texture = required(gl.createTexture(), 'image texture')
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height)
      for (const [name, value] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
      ])
        gl.texParameteri(gl.TEXTURE_2D, name, value)
      gl.bindTexture(gl.TEXTURE_2D, null)
      const framebuffer = required(gl.createFramebuffer(), 'image framebuffer')
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        texture,
        0
      )
      return { texture, framebuffer }
    }
    this.images = [createImage(), createImage()]
    const buffer = required(gl.createRenderbuffer(), 'sample buffer')
    const target = required(gl.createFramebuffer(), 'sample framebuffer')
    this.samples = { buffer, target }
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
    gl.renderbufferStorageMultisample(
      gl.RENDERBUFFER,
      Math.min(4, Number(gl.getParameter(gl.MAX_SAMPLES))),
      gl.RGBA8,
      width,
      height
    )
    gl.bindRenderbuffer(gl.RENDERBUFFER, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.RENDERBUFFER,
      buffer
    )
    const complete =
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    if (!complete) this.release()
    return complete
  }

  private release(): void {
    const { gl } = this
    for (const { texture, framebuffer } of this.images ?? []) {
      gl.deleteTexture(texture)
      gl.deleteFramebuffer(framebuffer)
    }
    if (this.samples) {
      gl.deleteRenderbuffer(this.samples.buffer)
      gl.deleteFramebuffer(this.samples.target)
    }
    this.images = null
    this.samples = null
    this.reset()
  }
}

function sameCamera(a: CameraPlacement, b: CameraPlacement): boolean {
  return (
    a.scale === b.scale && a.offsetX === b.offsetX && a.offsetY === b.offsetY
  )
}
