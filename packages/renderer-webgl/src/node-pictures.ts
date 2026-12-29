import type { RenderNode, RenderSnapshot } from '@graphspotlight/renderer'
import {
  CanvasDecorations,
  DEFAULT_MIN_NODE_SIZE,
  decorateNode,
  imageBox,
  iconReach,
  nodeBodyExtent,
  nodeImageUrl,
  type DecorationTarget,
  type NodeDecorations
} from '@graphspotlight/renderer/internal'

import type { ColorResolver, RgbaColor } from './color.js'
import { required } from './gl-program.js'
import {
  NODE_INSTANCE_FLOATS,
  NODE_SHAPE_CODES,
  PART_CODE,
  PICTURE_CODE,
  PICTURE_PAGE as PAGE,
  TABLE_WIDTH
} from './scene.js'
import type { NodeParts, ScenePictures } from './world-scene.js'

/** 64 MB. What needs more is painted by Canvas. */
const MAX_LAYERS = 16
/** Transparent pixels between two pictures. */
const GAP = 2
/** More different pictures than this are painted by Canvas. */
const MAX_PICTURES = 4_000
/** From this many on, a moving camera waits longer for sharper pictures. */
const MANY_PICTURES = 200
/** More new pictures than this are faster to paint all together. */
const MAX_SINGLE = 32
/** Pixels of a picture per pixel on screen, for smooth lines at any place. */
const SHARPNESS = 2
/** A zoom at which nothing is too small to be drawn. */
const MEASURE_ZOOM = 1_000
/** Room around a glyph for its smoothed border. */
const ICON_MARGIN = 1.06
const TEXT_HEIGHT = 1.6

type PictureContent =
  | {
      readonly kind: 'icon'
      readonly icon: string
      readonly color: string
      readonly reach: number
      /** Only takes the place of this image if that cannot load. */
      readonly url: string | null
    }
  | {
      readonly kind: 'text'
      readonly text: string
      readonly color: string
      readonly url: null
    }
  | { readonly kind: 'image'; readonly url: string; readonly cover: boolean }

interface Picture {
  readonly id: number
  readonly content: PictureContent
  /** The longer side in graph units. No node needs it larger. */
  readonly size: number
  /** Width and height as parts of the longer side. */
  readonly width: number
  readonly height: number
  /** Smallest longer side on screen in CSS pixels, for nodes with a minimum. */
  least: number
  /** The last scene that needs it. */
  scene: number
  /** Longer side of the painted picture in pixels, or 0 if there is none. */
  painted: number
  /** Whether its image was there when it was painted. */
  status: string | undefined
  x: number
  y: number
}

interface CachedParts extends NodeParts {
  readonly pictures: readonly Picture[]
}

/**
 * Draws icons, images and badges of nodes together with their bodies, so that
 * a node in front covers all of a node behind it. Canvas 2D paints each
 * different picture once into a texture. Nodes refer to it by number, and a
 * table in a second texture says where it is. So another zoom level needs new
 * pictures, but no new nodes.
 */
export class NodePictures implements ScenePictures {
  /** Changes with everything that the textures show. */
  version = 0
  /** The pictures have the best size for the last camera. */
  exact = true
  private readonly pictures = new Map<string, Picture>()
  private parts = new WeakMap<RenderNode, CachedParts>()
  private scene = 0
  private theme: RenderSnapshot['theme'] | undefined
  private atlas: WebGLTexture | null = null
  private layers = 0
  private readonly table: WebGLTexture
  private readonly canvas: HTMLCanvasElement
  private readonly context: CanvasRenderingContext2D
  /** Where the next picture goes. Rows count through all layers. */
  private x = 0
  private y = 0
  private rowHeight = 0
  private zoom = 0
  private ratio = 0
  /** The camera when all pictures got their size. */
  private paintedZoom = 0
  private paintedRatio = 0
  private changed = true
  private fits = false

  constructor(
    private readonly gl: WebGL2RenderingContext,
    document: Document,
    private readonly images: NodeDecorations['images'],
    private readonly colors: ColorResolver
  ) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = PAGE
    this.context = required(this.canvas.getContext('2d'), 'picture canvas')
    this.table = required(gl.createTexture(), 'picture table')
  }

  /** Starts a new scene, whose nodes then ask for their parts. */
  begin(theme: RenderSnapshot['theme']): this {
    if (!this.accepts(theme) || this.pictures.size > MAX_PICTURES) this.clear()
    this.theme = theme
    this.scene++
    this.changed = true
    return this
  }

  accepts(theme: RenderSnapshot['theme']): boolean {
    return (
      this.theme?.backgroundColor === theme.backgroundColor &&
      this.theme.label.fontFamily === theme.label.fontFamily
    )
  }

  partsOf(node: RenderNode): NodeParts {
    let parts = this.parts.get(node)
    if (!parts) this.parts.set(node, (parts = this.createParts(node)))
    for (const picture of parts.pictures)
      if (picture.scene !== this.scene) {
        picture.scene = this.scene
        this.changed = true
      }
    return parts
  }

  /** An image has loaded or failed. */
  refresh(): void {
    this.changed = true
  }

  /** Paints all again, for example because a font has loaded. */
  repaint(): void {
    for (const picture of this.pictures.values()) picture.painted = 0
    this.changed = true
  }

  /**
   * Paints what this camera needs. While it moves, pictures of about the right
   * size are good enough. Returns false if they do not fit into the texture.
   */
  prepare(zoom: number, ratio: number, resting: boolean): boolean {
    const sameCamera = this.zoom === zoom && this.ratio === ratio
    if (sameCamera && !this.changed && (this.exact || !resting))
      return this.fits
    this.zoom = zoom
    this.ratio = ratio
    this.changed = false
    const pictures = [...this.pictures.values()].filter(
      ({ scene }) => scene === this.scene
    )
    this.fits = pictures.length <= MAX_PICTURES && this.requestImages(pictures)
    if (!this.fits) return false
    const missing: Picture[] = []
    const slack =
      ratio !== this.paintedRatio
        ? 0
        : pictures.length <= MANY_PICTURES
          ? 1
          : 2.5
    let tooDifferent = resting && !this.exact
    for (const picture of pictures) {
      const { content, painted } = picture
      if (painted === 0 || picture.status !== this.statusOf(content))
        missing.push(picture)
      if (painted === 0) continue
      const density = painted / this.lengthOf(picture)
      tooDifferent ||= !(density >= 1.2 / slack && density <= 4 * slack)
    }
    if (!sameCamera) this.exact = this.paintedZoom === zoom
    if (
      tooDifferent ||
      missing.length > MAX_SINGLE ||
      !missing.every((picture) => picture.painted > 0 || this.place(picture))
    ) {
      this.fits = this.arrange(pictures, SHARPNESS) || this.arrange(pictures, 1)
      if (!this.fits) {
        for (const picture of pictures) picture.painted = 0
        this.exact = true
        return false
      }
      this.paintedZoom = zoom
      this.paintedRatio = ratio
      this.exact = true
      this.paintAll(pictures)
    } else if (missing.length > 0) {
      for (const picture of missing) this.paintOne(picture)
    } else return true
    this.writeTable()
    this.version++
    return true
  }

  /** The texture with the pictures, then the table. */
  bind(first: number): void {
    const { gl } = this
    gl.activeTexture(gl.TEXTURE0 + first)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas)
    gl.activeTexture(gl.TEXTURE1 + first)
    gl.bindTexture(gl.TEXTURE_2D, this.table)
    gl.activeTexture(gl.TEXTURE0)
  }

  dispose(): void {
    this.gl.deleteTexture(this.atlas)
    this.gl.deleteTexture(this.table)
  }

  private clear(): void {
    this.pictures.clear()
    this.parts = new WeakMap()
  }

  private createParts(node: RenderNode): CachedParts {
    const { style } = node
    const { colors } = this
    const body = nodeBodyExtent(node)
    const largest = Math.max(body.x, body.y)
    const minSize = style.minSize ?? DEFAULT_MIN_NODE_SIZE
    const opacity = Math.min(1, style.opacity)
    const url = nodeImageUrl(style)
    const floats: number[] = []
    const pictures: Picture[] = []
    /** All sizes are graph units, and places relative to the center. */
    const add = (
      code: number,
      x: number,
      y: number,
      width: number,
      height: number,
      minPixels: number,
      [r, g, b, a]: RgbaColor
    ) =>
      floats.push(
        ...[0, 0, width / 2, height / 2, code + PART_CODE, minPixels],
        ...[r, g, b, a * opacity, x, y, largest, 0, minSize]
      )
    const picture = (
      content: PictureContent,
      width: number,
      height: number
    ): number => {
      const found = this.pictureFor(content, width, height)
      found.least = Math.max(
        found.least,
        (Math.max(width, height) / largest / 2) * minSize
      )
      pictures.push(found)
      return found.id * PICTURE_CODE
    }
    const square = NODE_SHAPE_CODES.square
    /** The icon of the body comes before all badges. */
    let badges = false
    const target: DecorationTarget = {
      icon: (icon, x, y, size, color) => {
        const reach = iconReach(icon) * ICON_MARGIN
        const side = size * reach
        add(
          square +
            picture(
              { kind: 'icon', icon, color, reach, url: badges ? null : url },
              side,
              side
            ),
          x,
          y,
          side,
          side,
          5 * reach,
          OPAQUE
        )
      },
      badge: ({ x, y, width, height }, color, ring, ringWidth) => {
        badges = true
        const [centerX, centerY] = [x + width / 2, y + height / 2]
        for (const [grow, fill] of [
          [ringWidth * 2, ring],
          [0, color]
        ] as const)
          add(
            NODE_SHAPE_CODES.pill,
            centerX,
            centerY,
            width + grow,
            height + grow,
            (2 * (height + grow)) / height,
            colors(fill)
          )
      },
      text: (text, x, y, size, maxWidth, color) => {
        const height = size * TEXT_HEIGHT
        add(
          square +
            picture({ kind: 'text', text, color, url: null }, maxWidth, height),
          x,
          y,
          maxWidth,
          height,
          3.5 * TEXT_HEIGHT,
          OPAQUE
        )
      }
    }
    let bodyPicture = 0
    if (url !== null) {
      const cover = style.imageFit !== 'contain'
      if (cover)
        bodyPicture = picture(
          { kind: 'image', url, cover },
          body.x * 2,
          body.y * 2
        )
      else {
        const { y, size } = imageBox(node)
        add(
          square + picture({ kind: 'image', url, cover }, size, size),
          0,
          y,
          size,
          size,
          0,
          OPAQUE
        )
      }
    }
    decorateNode(
      scaled(target),
      node,
      { x: 0, y: 0 },
      MEASURE_ZOOM,
      this.theme!.backgroundColor,
      true
    )
    return {
      bodyPicture,
      floats: new Float32Array(floats),
      count: floats.length / NODE_INSTANCE_FLOATS,
      pictures
    }
  }

  private pictureFor(
    content: PictureContent,
    width: number,
    height: number
  ): Picture {
    const longer = Math.max(width, height)
    // Nodes of about the same size share a picture.
    const size = 2 ** Math.ceil(Math.log2(longer))
    const shape = [width / longer, height / longer] as const
    const key = JSON.stringify([
      content,
      size,
      ...shape.map((side) => Math.round(side * 100))
    ])
    let picture = this.pictures.get(key)
    if (!picture) {
      picture = {
        id: this.pictures.size + 1,
        content,
        size,
        width: shape[0],
        height: shape[1],
        least: 0,
        scene: 0,
        painted: 0,
        status: undefined,
        x: 0,
        y: 0
      }
      this.pictures.set(key, picture)
    }
    return picture
  }

  /** Returns false if there is no room for one of them, not even for loading. */
  private requestImages(pictures: readonly Picture[]): boolean {
    for (const { content } of pictures) {
      if (content.url === null) continue
      this.images.request(content.url)
      if (!this.images.peek(content.url)) return false
    }
    return true
  }

  private statusOf({ url }: PictureContent): string | undefined {
    return url === null ? undefined : this.images.peek(url)?.status
  }

  /** The longer side on screen in device pixels. */
  private lengthOf({ size, least }: Picture): number {
    return Math.max(size * this.zoom, least) * this.ratio
  }

  private sizeFor(picture: Picture, sharpness: number): number {
    const length = Math.ceil(this.lengthOf(picture) * sharpness)
    return Math.min(PAGE - GAP, Math.max(1, length))
  }

  /** Gives every picture a new place. Returns false if they need more room. */
  private arrange(pictures: readonly Picture[], sharpness: number): boolean {
    for (const picture of this.pictures.values()) picture.painted = 0
    for (const picture of pictures) {
      if (this.lengthOf(picture) > PAGE - GAP) return false
      picture.painted = this.sizeFor(picture, sharpness)
    }
    this.x = this.y = this.rowHeight = 0
    // Rows of equal height leave few gaps.
    return [...pictures]
      .sort((a, b) => b.painted * b.height - a.painted * a.height)
      .every((picture) => this.place(picture, MAX_LAYERS))
  }

  private place(picture: Picture, layers = this.layers): boolean {
    picture.painted ||= this.sizeFor(picture, SHARPNESS)
    const [width, height] = sidesOf(picture)
    if (this.x + width + GAP > PAGE || height + GAP > this.rowHeight) {
      this.y += this.rowHeight
      this.x = 0
      this.rowHeight = height + GAP
      const nextPage = (Math.floor(this.y / PAGE) + 1) * PAGE
      if (this.y + this.rowHeight > nextPage) this.y = nextPage
    }
    if (this.y + this.rowHeight > layers * PAGE) {
      picture.painted = 0
      return false
    }
    picture.x = this.x
    picture.y = this.y
    this.x += width + GAP
    return true
  }

  private paintAll(pictures: readonly Picture[]): void {
    const { gl, canvas, context } = this
    const layers = Math.ceil((this.y + this.rowHeight) / PAGE)
    gl.activeTexture(gl.TEXTURE0)
    if (!this.atlas || layers > this.layers) {
      gl.deleteTexture(this.atlas)
      this.atlas = required(gl.createTexture(), 'picture texture')
      this.layers = Math.min(MAX_LAYERS, 2 ** Math.ceil(Math.log2(layers)))
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas)
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, PAGE, PAGE, this.layers)
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, wrap, gl.CLAMP_TO_EDGE)
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, filter, gl.LINEAR)
    }
    const pages = Array.from({ length: layers }, (): Picture[] => [])
    for (const picture of pictures)
      pages[Math.floor(picture.y / PAGE)].push(picture)
    pages.forEach((page, layer) => {
      const rows = Math.max(
        0,
        ...page.map((picture) => (picture.y % PAGE) + sidesOf(picture)[1] + GAP)
      )
      if (rows === 0) return
      this.clearCanvas(rows)
      for (const picture of page)
        this.paint(picture, picture.x, picture.y % PAGE)
      context.setTransform(1, 0, 0, 1, 0, 0)
      this.upload(canvas, 0, layer * PAGE, PAGE, Math.min(PAGE, rows))
    })
  }

  private paintOne(picture: Picture): void {
    const [width, height] = sidesOf(picture)
    this.clearCanvas(height + GAP)
    this.paint(picture, 0, 0)
    this.upload(
      this.canvas,
      picture.x,
      picture.y,
      width + GAP,
      Math.min(height + GAP, PAGE - (picture.y % PAGE))
    )
  }

  private clearCanvas(rows: number): void {
    const { canvas, context } = this
    if (canvas.height < rows || canvas.height === 150)
      canvas.height = Math.min(PAGE, 2 ** Math.ceil(Math.log2(rows)))
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, PAGE, rows)
  }

  private paint(picture: Picture, left: number, top: number): void {
    const { context, images } = this
    const { content, painted } = picture
    const [width, height] = sidesOf(picture)
    const status = (picture.status = this.statusOf(content))
    const x = left + width / 2,
      y = top + height / 2
    const glyphs = new CanvasDecorations(context, this.theme!.label.fontFamily)
    context.save()
    context.beginPath()
    context.rect(left, top, width, height)
    context.clip()
    if (content.kind === 'image') {
      const image = images.peek(content.url)
      if (image?.status === 'ready') {
        const scale = (content.cover ? Math.max : Math.min)(
          width / image.width,
          height / image.height
        )
        context.imageSmoothingQuality = 'high'
        context.drawImage(
          image.source,
          x - (image.width * scale) / 2,
          y - (image.height * scale) / 2,
          image.width * scale,
          image.height * scale
        )
      }
    } else if (content.kind === 'text')
      glyphs.text(
        content.text,
        x,
        y,
        (painted * picture.height) / TEXT_HEIGHT,
        painted * picture.width,
        content.color
      )
    else if (content.url === null || status === 'error')
      glyphs.icon(content.icon, x, y, painted / content.reach, content.color)
    context.restore()
  }

  private upload(
    source: HTMLCanvasElement,
    x: number,
    y: number,
    width: number,
    height: number
  ): void {
    const { gl } = this
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      x,
      y % PAGE,
      Math.floor(y / PAGE),
      width,
      height,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      source
    )
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null)
  }

  private writeTable(): void {
    const { gl } = this
    const rows = Math.ceil((this.pictures.size + 1) / TABLE_WIDTH)
    const table = new Uint16Array(rows * TABLE_WIDTH * 4)
    for (const picture of this.pictures.values())
      if (picture.painted > 0)
        table.set([picture.x, picture.y, ...sidesOf(picture)], picture.id * 4)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.table)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA16UI,
      TABLE_WIDTH,
      rows,
      0,
      gl.RGBA_INTEGER,
      gl.UNSIGNED_SHORT,
      table
    )
    // Whole numbers cannot be smoothed.
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST)
    gl.bindTexture(gl.TEXTURE_2D, null)
  }
}

const OPAQUE: RgbaColor = [0, 0, 0, 1]

function sidesOf({ painted, width, height }: Picture): [number, number] {
  return [
    Math.max(1, Math.round(painted * width)),
    Math.max(1, Math.round(painted * height))
  ]
}

/** Hands on in graph units what was measured at `MEASURE_ZOOM`. */
function scaled(target: DecorationTarget): DecorationTarget {
  const unit = 1 / MEASURE_ZOOM
  return {
    icon: (icon, x, y, size, color) =>
      target.icon(icon, x * unit, y * unit, size * unit, color),
    badge: ({ x, y, width, height }, color, ring, ringWidth) =>
      target.badge(
        {
          x: x * unit,
          y: y * unit,
          width: width * unit,
          height: height * unit
        },
        color,
        ring,
        ringWidth * unit
      ),
    text: (text, x, y, size, maxWidth, color) =>
      target.text(text, x * unit, y * unit, size * unit, maxWidth * unit, color)
  }
}
