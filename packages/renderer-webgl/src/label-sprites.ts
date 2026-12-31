import type {
  LabelTextLayout,
  PositionedRenderLabel
} from '@graphspotlight/renderer'
import { drawLabels } from '@graphspotlight/renderer/internal'

import { linkProgram, required, type GlProgram } from './gl-program.js'

// Fewer labels are painted quickly enough as text.
export const MIN_SPRITES = 1_000
/** How many pictures one frame may add, about 2 ms of work. */
const MAX_NEW = 500
/** How long the picture rests before more of them are made in between. */
const REST_MS = 50
/** Width and height of a texture. Four of them hold two 4K screens of text. */
const PAGE = 2048
const PAGES = 4
/** Height of the canvas that the text is painted on before it is uploaded. */
const STRIP = 512
/** With more labels as text, a frame would take too long to sort them out. */
const MAX_TEXTS = 200
/** Left, top, page column, page row, width and height, in device pixels. */
const FIELDS = 6
const BYTES = FIELDS * 2

const VERTEX = `#version 300 es
in vec2 aCorner;
in vec2 aPlace;
in vec4 aPicture;
uniform vec2 uPixels;
out vec2 vTexel;
flat out int vPage;
void main() {
  vec2 inside = aCorner * aPicture.zw;
  vec2 p = (aPlace + inside) / uPixels * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vPage = int(aPicture.y) / ${PAGE};
  vTexel = vec2(aPicture.x, aPicture.y - float(vPage * ${PAGE})) + inside;
}`

// A picture lies exactly on the pixels of the screen, so nothing blurs it.
const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec2 vTexel;
flat in int vPage;
uniform sampler2D uPages[${PAGES}];
out vec4 outColor;
void main() {
  ivec2 at = ivec2(vTexel);
  ${Array.from(
    { length: PAGES },
    (_, page) =>
      `if (vPage == ${page}) outColor = texelFetch(uPages[${page}], at, 0);`
  ).join('\n  else ')}
}`

interface Sprite {
  /** Everything besides the text layout that changes the picture. */
  readonly style: PositionedRenderLabel['style']
  readonly rotation: number | undefined
  readonly haloWidth: number | undefined
  readonly borderWidth: number | undefined
  readonly belowNode: boolean
  /** Column, and row counted through all pages. */
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/**
 * Paints many labels on the GPU. Canvas 2D draws each label once, with all its
 * scripts, fonts and halos, into a texture. Every frame after that only says
 * where the pictures go.
 */
export class LabelSprites {
  private readonly program: GlProgram
  private readonly vao: WebGLVertexArrayObject
  private readonly corners: WebGLBuffer
  private readonly buffer: WebGLBuffer
  private readonly strip: CanvasRenderingContext2D
  private readonly textures: WebGLTexture[] = []
  private readonly sprites = new Map<string, Sprite>()
  /** Saves the key. A label keeps its layout while its text and font stay. */
  private known = new WeakMap<LabelTextLayout, Sprite>()
  private readonly styleKeys = new WeakMap<object, string>()
  /** Missing in the frame before. One that is new every time gets no picture. */
  private seen = new Set<string>()
  private data = new Int16Array(0)
  private look = ''
  private x = 0
  private y = 0
  private rowHeight = 0
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly gl: WebGL2RenderingContext,
    document: Document
  ) {
    const canvas = document.createElement('canvas')
    canvas.width = PAGE
    canvas.height = STRIP
    this.strip = required(canvas.getContext('2d'), 'label canvas')
    this.program = linkProgram(
      gl,
      VERTEX,
      FRAGMENT,
      ['uPixels', 'uPages'],
      ['aCorner', 'aPlace', 'aPicture']
    )
    this.vao = required(gl.createVertexArray(), 'label vertex array')
    this.corners = required(gl.createBuffer(), 'label corner buffer')
    this.buffer = required(gl.createBuffer(), 'label buffer')
    const { aCorner, aPlace, aPicture } = this.program.attributes
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      gl.STATIC_DRAW
    )
    gl.enableVertexAttribArray(aCorner)
    gl.vertexAttribPointer(aCorner, 2, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    for (const [location, size, offset] of [
      [aPlace, 2, 0],
      [aPicture, 4, 4]
    ]) {
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, size, gl.SHORT, false, BYTES, offset)
      gl.vertexAttribDivisor(location, 1)
    }
    gl.bindVertexArray(null)
  }

  /**
   * Paints the labels over the canvas. Returns those that are left to paint as
   * text above it: labels too large for a picture, and later ones that lie over
   * them. Returns null, and paints none, while many pictures are missing. They
   * follow over the next frames, or as soon as the camera rests, so that it
   * moves smoothly the next time.
   */
  paint(
    labels: readonly PositionedRenderLabel[],
    ratio: number,
    backgroundColor: string
  ): PositionedRenderLabel[] | null {
    clearTimeout(this.timer)
    const { gl } = this
    // The browser gives a very large canvas fewer pixels than it asks for. That
    // moves the pictures off their nodes and tears holes into thin letters.
    if (
      gl.drawingBufferWidth < gl.canvas.width ||
      gl.drawingBufferHeight < gl.canvas.height
    )
      return null
    const look = `${ratio} ${backgroundColor}`
    if (this.look !== look) {
      this.look = look
      this.clear()
    }
    if (this.data.length < labels.length * FIELDS)
      this.data = new Int16Array(Math.ceil(labels.length * 1.5) * FIELDS)
    const { data } = this
    const missing: PositionedRenderLabel[] = []
    const texts: PositionedRenderLabel[] = []
    let used = 0
    let at = 0
    for (const label of labels) {
      const sprite = this.spriteOf(label)
      if (
        (!sprite && isTooLarge(label, ratio)) ||
        texts.some((text) => overlap(text, label))
      ) {
        texts.push(label)
        if (texts.length > MAX_TEXTS) return null
      } else if (!sprite) missing.push(label)
      else {
        used += sprite.width * sprite.height
        at = place(data, at, label, sprite, ratio)
      }
    }
    if (missing.length > 0) {
      if (!this.addSeen(missing, ratio, backgroundColor, used)) {
        this.addWhenResting(labels, ratio, backgroundColor)
        return null
      }
      // The new ones belong between the others, in the order of the labels.
      at = 0
      const isText = new Set(texts)
      for (const label of labels)
        if (!isText.has(label))
          at = place(data, at, label, this.spriteOf(label)!, ratio)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const { program, uniforms } = this.program
    gl.useProgram(program)
    gl.uniform2f(
      uniforms.uPixels,
      gl.drawingBufferWidth,
      gl.drawingBufferHeight
    )
    gl.uniform1iv(
      uniforms.uPages,
      Array.from({ length: PAGES }, (_, page) => page)
    )
    this.bindPages(this.textures[0])
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW, 0, at)
    gl.bindVertexArray(this.vao)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, at / FIELDS)
    gl.bindVertexArray(null)
    this.bindPages(null)
    return texts
  }

  /** Forgets all pictures, for example because a font has loaded. */
  clear(): void {
    clearTimeout(this.timer)
    this.sprites.clear()
    this.known = new WeakMap()
    this.x = this.y = this.rowHeight = 0
  }

  dispose(): void {
    clearTimeout(this.timer)
    const { gl } = this
    for (const texture of this.textures) gl.deleteTexture(texture)
    gl.deleteBuffer(this.corners)
    gl.deleteBuffer(this.buffer)
    gl.deleteVertexArray(this.vao)
    gl.deleteProgram(this.program.program)
  }

  private spriteOf(label: PositionedRenderLabel): Sprite | undefined {
    const { textLayout } = label
    const known = this.known.get(textLayout)
    if (
      known &&
      known.style === label.style &&
      known.rotation === label.rotation &&
      known.haloWidth === label.haloWidth &&
      known.borderWidth === borderWidth(label) &&
      known.belowNode === isBelowNode(label)
    )
      return known
    const sprite = this.sprites.get(this.keyOf(label))
    if (!sprite) return undefined
    const own =
      sprite.style === label.style ? sprite : { ...sprite, style: label.style }
    this.known.set(textLayout, own)
    return own
  }

  /** Labels with the same key look the same. */
  private keyOf(label: PositionedRenderLabel): string {
    const { style, rotation, haloWidth, authoredFontSize, text } = label
    let look = this.styleKeys.get(style)
    if (look === undefined)
      this.styleKeys.set(style, (look = JSON.stringify(style)))
    return `${look} ${rotation} ${haloWidth} ${borderWidth(label)} ${isBelowNode(label)} ${authoredFontSize} ${text}`
  }

  /** Returns whether every label has a picture afterwards. */
  private addSeen(
    missing: readonly PositionedRenderLabel[],
    ratio: number,
    backgroundColor: string,
    used: number
  ): boolean {
    if (missing.length <= MAX_NEW)
      return this.add(missing, ratio, backgroundColor, used)
    const { seen } = this
    this.seen = new Set()
    const again = missing.filter((label) => {
      const key = this.keyOf(label)
      this.seen.add(key)
      return seen.has(key)
    })
    this.add(again.slice(0, MAX_NEW), ratio, backgroundColor, used)
    return false
  }

  private addWhenResting(
    labels: readonly PositionedRenderLabel[],
    ratio: number,
    backgroundColor: string,
    delay = REST_MS
  ): void {
    this.timer = setTimeout(() => {
      if (this.gl.isContextLost()) return
      const missing = labels.filter(
        (label) => !this.spriteOf(label) && !isTooLarge(label, ratio)
      )
      const next = missing.slice(0, MAX_NEW)
      if (
        this.add(next, ratio, backgroundColor, Infinity) &&
        next.length < missing.length
      )
        this.addWhenResting(labels, ratio, backgroundColor, 0)
    }, delay)
  }

  /** Returns false if there is no room for all. */
  private add(
    added: readonly PositionedRenderLabel[],
    ratio: number,
    backgroundColor: string,
    used: number
  ): boolean {
    const { strip } = this
    const batch: { label: PositionedRenderLabel; sprite: Sprite }[] = []
    let full = false
    // Rows of equal height leave no gaps.
    const sizes = [
      ...new Map(added.map((label) => [this.keyOf(label), label])).values()
    ]
      .map((label) => ({ label, ...pictureSize(label, ratio) }))
      .sort((a, b) => b.height - a.height)
    for (const { label, width, height } of sizes) {
      if (this.x + width > PAGE || height > this.rowHeight) {
        this.y += this.rowHeight
        this.x = 0
        // Leaves room for later labels that are a little higher.
        this.rowHeight = Math.ceil(height / 8) * 8
        const nextPage = (Math.floor(this.y / PAGE) + 1) * PAGE
        if (this.y + this.rowHeight > nextPage) this.y = nextPage
        if (this.y >= PAGES * PAGE) {
          this.rowHeight = 0
          full = true
          break
        }
      }
      batch.push({
        label,
        sprite: {
          style: label.style,
          rotation: label.rotation,
          haloWidth: label.haloWidth,
          borderWidth: borderWidth(label),
          belowNode: isBelowNode(label),
          x: this.x,
          y: this.y,
          width,
          height
        }
      })
      this.x += width
    }
    for (let from = 0; from < batch.length;) {
      const { x, y: top } = batch[from].sprite
      const page = Math.floor(top / PAGE)
      const limit = Math.min(top + STRIP, (page + 1) * PAGE)
      let to = from
      let firstRowEnd = top
      let secondRow: number | undefined
      let end = top
      for (; to < batch.length; to++) {
        const { y, height } = batch[to].sprite
        if (y + height > limit) break
        end = Math.max(end, y + height)
        if (y === top) firstRowEnd = end
        else secondRow ??= y
      }
      strip.setTransform(1, 0, 0, 1, 0, 0)
      strip.clearRect(0, 0, PAGE, end - top)
      strip.setTransform(ratio, 0, 0, ratio, 0, 0)
      const group = batch.slice(from, to)
      drawLabels(
        strip,
        group.map(({ label, sprite }) => ({
          ...label,
          screenPoint: {
            x: (sprite.x + sprite.width / 2) / ratio,
            y: (sprite.y - top + sprite.height / 2) / ratio
          }
        })),
        () => backgroundColor
      )
      // The first row can start behind pictures of an earlier frame.
      this.upload(page, x, top, top, firstRowEnd)
      if (secondRow !== undefined) this.upload(page, 0, secondRow, top, end)
      for (const { label, sprite } of group)
        this.sprites.set(this.keyOf(label), sprite)
      from = to
    }
    // Starting over is of use only if most pictures are no longer visible.
    if (full && used < (PAGES * PAGE * PAGE) / 2) this.clear()
    return !full
  }

  /** Copies rows of the strip from column `x` on to the same place in a page. */
  private upload(
    page: number,
    x: number,
    from: number,
    top: number,
    to: number
  ): void {
    if (to <= from) return
    const { gl } = this
    gl.activeTexture(gl.TEXTURE0)
    while (this.textures.length <= page) {
      const texture = required(gl.createTexture(), 'label texture')
      this.textures.push(texture)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, PAGE, PAGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    }
    gl.bindTexture(gl.TEXTURE_2D, this.textures[page])
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x)
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, from - top)
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      x,
      from - page * PAGE,
      PAGE - x,
      to - from,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.strip.canvas
    )
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0)
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
    gl.bindTexture(gl.TEXTURE_2D, null)
  }

  /** Every unit the shader reads gets a texture, also before all exist. */
  private bindPages(first: WebGLTexture | null): void {
    const { gl } = this
    for (let page = 0; page < PAGES; page++) {
      gl.activeTexture(gl.TEXTURE0 + page)
      gl.bindTexture(gl.TEXTURE_2D, first && (this.textures[page] ?? first))
    }
    gl.activeTexture(gl.TEXTURE0)
  }
}

function borderWidth(label: PositionedRenderLabel): number {
  return label.backgroundBorderWidth ?? label.backgroundStrokeWidth ?? 0
}

/** Text below a node hangs from its top. Any other is centered, see `drawLabels`. */
function isBelowNode(label: PositionedRenderLabel): boolean {
  return label.ownerType === 'node' && label.layoutCenter === undefined
}

/** Size in device pixels, with room for the halo, the border and smoothing. */
function pictureSize(
  label: PositionedRenderLabel,
  ratio: number
): { width: number; height: number } {
  const { width, height } = label.screenExtent ?? label.textLayout
  const halo = label.haloWidth ?? 0
  const margin = Math.max(halo, borderWidth(label)) + 2 / ratio
  // With even sizes, the center of a label lies between two pixels in both the
  // picture and the page.
  const even = (size: number) => 2 * Math.ceil(((size + margin) * ratio) / 2)
  return { width: even(width), height: even(height) }
}

function isTooLarge(label: PositionedRenderLabel, ratio: number): boolean {
  const { width, height } = pictureSize(label, ratio)
  return width > PAGE || height > STRIP
}

function overlap(a: PositionedRenderLabel, b: PositionedRenderLabel): boolean {
  const one = pictureSize(a, 1)
  const two = pictureSize(b, 1)
  return (
    Math.abs(a.screenPoint.x - b.screenPoint.x) * 2 < one.width + two.width &&
    Math.abs(a.screenPoint.y - b.screenPoint.y) * 2 < one.height + two.height
  )
}

function place(
  data: Int16Array,
  at: number,
  { screenPoint }: PositionedRenderLabel,
  { x, y, width, height }: Sprite,
  ratio: number
): number {
  data[at] = Math.round(screenPoint.x * ratio) - width / 2
  data[at + 1] = Math.round(screenPoint.y * ratio) - height / 2
  data[at + 2] = x
  data[at + 3] = y
  data[at + 4] = width
  data[at + 5] = height
  return at + FIELDS
}
