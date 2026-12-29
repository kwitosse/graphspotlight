import { linkProgram, required, type GlProgram } from './gl-program.js'

/** Where the scene origin is on screen in CSS pixels, and the zoom. */
export interface CameraPlacement {
  readonly scale: number
  readonly offsetX: number
  readonly offsetY: number
}

/** Paints a share of the scene into the bound framebuffer. */
export type PaintPart = (
  camera: CameraPlacement,
  part: { readonly from: number; readonly to: number },
  longest: number
) => void

/** How to paint the next image. */
export interface ImagePlan {
  /** Work for the graphics card, see `PART_WORK`. */
  readonly work: number
  /** See `DrawOptions`. With 0, the image shows everything. */
  readonly longest: number
}

const VERTEX = `#version 300 es
in vec2 aCorner;
uniform vec4 uRect;
out vec2 vPoint;
void main() {
  vPoint = aCorner * 0.5 + 0.5;
  gl_Position = vec4(mix(uRect.xy, uRect.zw, vPoint), 0.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vPoint;
uniform sampler2D uImage;
out vec4 outColor;
void main() { outColor = texture(uImage, vPoint); }`

interface Image {
  readonly texture: WebGLTexture
  readonly framebuffer: WebGLFramebuffer
}

const MIN_PARTS = 8
const MAX_PARTS = 512
/**
 * Work for one part, about 4 ms on a laptop of 2025. The unit is a CSS pixel of
 * line, on a screen with two device pixels for each.
 */
const PART_WORK = 2_000_000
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
  private width = 0
  private height = 0
  private shown: CameraPlacement | null = null
  /** Whether the shown image has all lines. */
  private complete = false
  private next: {
    readonly camera: CameraPlacement
    readonly longest: number
    done: number
  } | null = null
  /** What one frame has time for. Less on a slower graphics card. */
  partWork = PART_WORK
  private lastFrame = -Infinity
  private wasSlow = false
  /** Grows from frame to frame while the camera rests. */
  private restFactor = 1

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.program = linkProgram(
      gl,
      VERTEX,
      FRAGMENT,
      ['uRect', 'uImage'],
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
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, this.width, this.height)
    gl.bindTexture(gl.TEXTURE_2D, null)
    this.shown = camera
    this.complete = complete
  }

  /** Forgets the images, for example because the scene changed. */
  reset(): void {
    this.shown = null
    this.next = null
  }

  /**
   * Paints a frame of a moving camera. Returns false, and paints nothing, if
   * the last image shows too little of this view.
   */
  paint(
    camera: CameraPlacement,
    size: { readonly width: number; readonly height: number },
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
    this.paintNext(camera, plan, paintPart)
    this.present(this.shown!, camera, size, background)
    return true
  }

  /**
   * Paints a part of the image with all lines, but nothing on the canvas.
   * Returns true once it is there.
   */
  refine(
    camera: CameraPlacement,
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
    this.paintNext(
      camera,
      { work: work / this.restFactor, longest: 0 },
      paintPart
    )
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null)
    return this.next === null
  }

  /** Forgets the unfinished image, because items look different now. */
  restart(): void {
    this.next = null
  }

  /** Whether the last image shows enough of this view. */
  covers(
    camera: CameraPlacement,
    size: { readonly width: number; readonly height: number }
  ): boolean {
    const { gl, shown } = this
    return (
      shown !== null &&
      this.width === gl.drawingBufferWidth &&
      this.height === gl.drawingBufferHeight &&
      covers(shown, camera, size)
    )
  }

  /** Whether an image of exactly this view exists. */
  shows(camera: CameraPlacement): boolean {
    const { gl, shown } = this
    return (
      shown !== null &&
      this.width === gl.drawingBufferWidth &&
      this.height === gl.drawingBufferHeight &&
      sameCamera(shown, camera)
    )
  }

  /** Whether that image has all lines, too. */
  isComplete(camera: CameraPlacement): boolean {
    return this.complete && this.shows(camera)
  }

  /** Paints the last image under this camera. */
  show(
    camera: CameraPlacement,
    size: { readonly width: number; readonly height: number },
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
    shown: CameraPlacement,
    camera: CameraPlacement,
    size: { readonly width: number; readonly height: number },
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
    const { left, right, top, bottom } = placed(shown, camera, size)
    gl.uniform4f(
      uniforms.uRect,
      (left / size.width) * 2 - 1,
      1 - (bottom / size.height) * 2,
      (right / size.width) * 2 - 1,
      1 - (top / size.height) * 2
    )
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
    const isSlow = pause > SLOW_FRAME_MS && pause < PAUSE_MS
    if (isSlow && this.wasSlow)
      this.partWork = Math.max(MIN_PART_WORK, this.partWork * 0.8)
    this.wasSlow = isSlow
  }

  private paintNext(
    camera: CameraPlacement,
    { work, longest }: ImagePlan,
    paintPart: PaintPart
  ): void {
    const { gl, samples } = this
    const next = (this.next ??= { camera, longest, done: 0 })
    const parts = Math.min(MAX_PARTS, Math.max(MIN_PARTS, work / this.partWork))
    gl.bindFramebuffer(gl.FRAMEBUFFER, samples!.target)
    const from = next.done
    next.done = Math.min(1, from + 1 / parts)
    // Rounding must not leave a last part of nearly nothing.
    if (next.done > 1 - 1e-6) next.done = 1
    paintPart(next.camera, { from, to: next.done }, next.longest)
    if (next.done < 1) return
    const [shown, spare] = this.images!
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, samples!.target)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, spare.framebuffer)
    gl.blitFramebuffer(
      0,
      0,
      this.width,
      this.height,
      0,
      0,
      this.width,
      this.height,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST
    )
    this.images = [spare, shown]
    this.shown = next.camera
    this.complete = next.longest === 0
    this.next = null
  }

  /** Returns false if this context cannot paint into images. */
  private allocate(): boolean {
    const { gl } = this
    const width = gl.drawingBufferWidth,
      height = gl.drawingBufferHeight
    if (this.images && this.width === width && this.height === height)
      return true
    this.release()
    this.width = width
    this.height = height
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

/** The rectangle of an image taken at `from`, under the camera `to`. */
function placed(
  from: CameraPlacement,
  to: CameraPlacement,
  { width, height }: { readonly width: number; readonly height: number }
) {
  const factor = to.scale / from.scale
  const left = to.offsetX - from.offsetX * factor
  const top = to.offsetY - from.offsetY * factor
  return {
    left,
    top,
    right: left + width * factor,
    bottom: top + height * factor
  }
}

/** Whether the image is sharp enough and fills at least half of the view. */
function covers(
  from: CameraPlacement,
  to: CameraPlacement,
  size: { readonly width: number; readonly height: number }
): boolean {
  const factor = to.scale / from.scale
  if (!(factor <= 2)) return false
  const { left, top, right, bottom } = placed(from, to, size)
  const width = Math.min(right, size.width) - Math.max(left, 0)
  const height = Math.min(bottom, size.height) - Math.max(top, 0)
  return (
    width > 0 && height > 0 && width * height >= (size.width * size.height) / 2
  )
}
