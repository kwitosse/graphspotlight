/** Everything that needs a browser: color names, text widths and pictures. */
type Bytes = Uint8Array<ArrayBuffer>

export interface Pixels {
  readonly width: number
  readonly height: number
  readonly color: Bytes
  /** Omitted: every pixel is opaque. */
  readonly alpha?: Bytes
}

export interface CanvasText {
  readonly text: string
  readonly font: string
  readonly direction: 'ltr' | 'rtl'
  readonly align: CanvasTextAlign
  /** In paint order. */
  readonly paints: readonly {
    readonly color: string
    /** Omitted: fill. */
    readonly strokeWidth?: number
  }[]
}

export interface TextPicture extends Pixels {
  /** Place of the picture relative to the start point on the baseline. */
  readonly x: number
  readonly y: number
  /** Pixels per unit. */
  readonly scale: number
}

/** 384 dots per inch in the finished document, sharp when printed. */
const TEXT_SCALE = 4

export class BrowserTools {
  private readonly context: CanvasRenderingContext2D | null

  constructor() {
    this.context =
      typeof document === 'undefined'
        ? null
        : document
            .createElement('canvas')
            .getContext('2d', { willReadFrequently: true })
  }

  private canvas(purpose: string): CanvasRenderingContext2D {
    if (!this.context)
      throw new Error(`${purpose} in a PDF need a browser with Canvas.`)
    return this.context
  }

  /** Red, green, blue and opacity, each from 0 to 255. */
  color(value: string): readonly number[] {
    const context = this.canvas(`CSS colors such as ${JSON.stringify(value)}`)
    context.canvas.width = 1
    context.canvas.height = 1
    context.fillStyle = '#000000'
    context.fillStyle = value
    context.fillRect(0, 0, 1, 1)
    return [...context.getImageData(0, 0, 1, 1).data]
  }

  textWidth(text: string, font: string): number | null {
    if (!this.context) return null
    this.context.font = font
    return this.context.measureText(text).width
  }

  drawText(input: CanvasText): TextPicture | null {
    const context = this.canvas('Texts without a font')
    const apply = () => {
      context.font = input.font
      context.textAlign = input.align
      context.direction = input.direction
      context.lineJoin = 'round'
    }
    apply()
    const size = context.measureText(input.text)
    const stroke = Math.max(
      0,
      ...input.paints.map((paint) => (paint.strokeWidth ?? 0) / 2)
    )
    const margin = stroke + 1
    const left = Math.ceil(size.actualBoundingBoxLeft + margin),
      top = Math.ceil(size.actualBoundingBoxAscent + margin)
    const width = left + Math.ceil(size.actualBoundingBoxRight + margin),
      height = top + Math.ceil(size.actualBoundingBoxDescent + margin)
    if (!(width > 0 && height > 0)) return null
    const scale = Math.min(TEXT_SCALE, 8192 / width, 8192 / height)
    context.canvas.width = Math.ceil(width * scale)
    context.canvas.height = Math.ceil(height * scale)
    // A new canvas size resets every setting.
    apply()
    context.scale(scale, scale)
    for (const paint of input.paints) {
      if (paint.strokeWidth === undefined) {
        context.fillStyle = paint.color
        context.fillText(input.text, left, top)
      } else {
        context.strokeStyle = paint.color
        context.lineWidth = paint.strokeWidth
        context.strokeText(input.text, left, top)
      }
    }
    return { ...this.read(context), x: -left, y: -top, scale }
  }

  async decode(blob: Blob): Promise<Pixels> {
    const context = this.canvas('Images')
    const image = await createImageBitmap(blob)
    context.canvas.width = image.width
    context.canvas.height = image.height
    context.drawImage(image, 0, 0)
    image.close()
    return this.read(context)
  }

  private read(context: CanvasRenderingContext2D): Pixels {
    const { width, height } = context.canvas
    const { data } = context.getImageData(0, 0, width, height)
    const color = new Uint8Array(width * height * 3),
      alpha = new Uint8Array(width * height)
    let opaque = true
    for (let pixel = 0; pixel < alpha.length; pixel++) {
      color[pixel * 3] = data[pixel * 4]
      color[pixel * 3 + 1] = data[pixel * 4 + 1]
      color[pixel * 3 + 2] = data[pixel * 4 + 2]
      alpha[pixel] = data[pixel * 4 + 3]
      if (alpha[pixel] < 255) opaque = false
    }
    if (opaque) return { width, height, color }
    spreadColor(color, alpha, width)
    return { width, height, color, alpha }
  }

  dispose(): void {
    // Safari keeps the memory of a canvas until its size is zero.
    if (!this.context) return
    this.context.canvas.width = 0
    this.context.canvas.height = 0
  }
}

/**
 * Gives invisible pixels the color of the nearest visible ones. A viewer that
 * scales the picture mixes neighbors, and black ones would leave a dark edge.
 */
function spreadColor(color: Bytes, alpha: Bytes, width: number): void {
  const known = alpha.map((value) => Number(value > 0))
  const count = known.length
  for (const step of [1, -1, width, -width]) {
    for (let index = 0; index < count; index++) {
      const pixel = step > 0 ? index : count - 1 - index
      const from = pixel - step
      if (known[pixel] || from < 0 || from >= count || !known[from]) continue
      color.copyWithin(pixel * 3, from * 3, from * 3 + 3)
      known[pixel] = 1
    }
  }
}
