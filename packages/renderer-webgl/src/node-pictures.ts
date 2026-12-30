import type {
  CanvasEdgePattern,
  CanvasNodeVisual,
  CanvasVisualBounds,
  CanvasVisualsOptions,
  RenderEdge,
  RenderNode,
  RenderSnapshot
} from '@graphspotlight/renderer'
import {
  CanvasDecorations,
  DEFAULT_MIN_NODE_SIZE,
  decorateNode,
  drawingView,
  edgeDrawerOf,
  edgePatternOf,
  hasNodeDecorations,
  resolveEdgeDash,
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
  hasDash,
  maxSizeOf,
  NODE_INSTANCE_FLOATS,
  NODE_SHAPE_CODES,
  PART_CODE,
  PICTURE_CODE,
  PICTURE_PAGE as PAGE,
  TABLE_WIDTH
} from './scene.js'
import type {
  EdgePattern,
  NodeParts,
  SceneEdgeDrawing,
  ScenePictures
} from './world-scene.js'

/** 64 MB. What needs more is painted by Canvas. */
const MAX_LAYERS = 16
/** Transparent pixels between two pictures. */
const GAP = 2
/** More different pictures than this are painted by Canvas. */
const MAX_PICTURES = 16_000
/** From this many on, a moving camera waits longer for sharper pictures. */
const MANY_PICTURES = 200
/** More new pictures than this are faster to paint all together. */
const MAX_SINGLE = 32
/** Pixels of a picture per pixel on screen, for smooth lines at any place. */
const SHARPNESS = 2
/** A zoom at which nothing is too small to be drawn. */
const MEASURE_ZOOM = 1_000
/** Half the size of a node that never gets too small to show its drawing. */
const ENDLESS = 1e6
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
  | {
      readonly kind: 'visual'
      readonly node: RenderNode
      readonly visual: CanvasNodeVisual
      readonly bounds: CanvasVisualBounds
      readonly url: null
    }
  | {
      readonly kind: 'dash'
      readonly edge: RenderEdge
      readonly dash: readonly number[]
      readonly offset: number
      readonly length: number
      readonly url: null
    }
  | {
      readonly kind: 'pattern'
      readonly edge: RenderEdge
      readonly pattern: CanvasEdgePattern
      readonly length: number
      readonly url: null
    }

interface Picture {
  readonly id: number
  content: PictureContent
  /**
   * The longer side in graph units. No node needs it larger. 0 if the size
   * does not depend on the zoom.
   */
  size: number
  /** Width and height as parts of the longer side. */
  width: number
  height: number
  /** Smallest longer side on screen in CSS pixels, for nodes with a minimum. */
  least: number
  /** Largest longer side on screen in CSS pixels, for nodes with a maximum. */
  most: number
  /** The last scene that needs it. */
  scene: number
  /** Longer side of the painted picture in pixels, or 0 if there is none. */
  painted: number
  /** Grows when a node of an app gets a new drawing in the same place. */
  revision: number
  /** Whether its image was there when it was painted. */
  status: string | undefined
  x: number
  y: number
}

interface CachedParts extends NodeParts {
  readonly pictures: readonly Picture[]
  /** The drawing of an app that no other node shares. */
  readonly own?: Picture
  readonly animated: boolean
}

/**
 * Draws icons, images and badges of nodes together with their bodies, so that
 * a node in front covers all of a node behind it. Canvas 2D paints each
 * different picture once into a texture. Nodes refer to it by number, and a
 * table in a second texture says where it is. So another zoom level needs new
 * pictures, but no new nodes.
 *
 * Drawings that an app defines for nodes, dashes and repeated drawings along
 * edges work the same way.
 */
export class NodePictures implements ScenePictures {
  /**
   * Changes when nodes that did not change look different. New drawings of
   * changed nodes do not count, see `revision`.
   */
  version = 0
  /** The pictures have the best size for the last camera. */
  exact = true
  /** Something in the scene cannot be drawn as a picture. */
  needsCanvas = false
  /** Whether edges have dashes or repeated drawings. */
  hasPatterns = false
  private readonly pictures = new Map<string, Picture>()
  private parts = new WeakMap<RenderNode, CachedParts | null>()
  /** Null for a plain line, false for a drawing that only Canvas can paint. */
  private patterns = new WeakMap<RenderEdge, CachedPattern | null | false>()
  /** Equal numbers for equal objects, as a part of a key. */
  private readonly numbers = new WeakMap<object, number>()
  private lastNumber = 0
  private readonly styleKeys = new WeakMap<object, string>()
  private scene = 0
  private snapshot!: RenderSnapshot
  private drawings = new WeakMap<RenderEdge, SceneEdgeDrawing>()
  /** Milliseconds of motion for styles that move. */
  time = 0
  private readonly invalidateVisuals = () => this.onInvalidate()
  private theme: RenderSnapshot['theme'] | undefined
  private atlas: WebGLTexture | null = null
  private layers = 0
  private readonly table: WebGLTexture
  /** For many pictures at once. The browser can paint them on the GPU. */
  private readonly page: Paper
  /**
   * For single pictures, in main memory. Every upload from the GPU would wait
   * for the pictures already on their way there, for more than 10 ms a frame.
   */
  private readonly sheet: Paper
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
  private tableRows = 0

  constructor(
    private readonly gl: WebGL2RenderingContext,
    document: Document,
    private readonly images: NodeDecorations['images'],
    private readonly colors: ColorResolver,
    /** False if the width of lines depends on the zoom, but not their dashes. */
    readonly dashes = true,
    private readonly visuals: CanvasVisualsOptions = {},
    private readonly onInvalidate: () => void = () => {}
  ) {
    this.page = createPaper(document, false)
    this.sheet = createPaper(document, true)
    this.table = required(gl.createTexture(), 'picture table')
  }

  /** Starts a new scene, whose nodes then ask for their parts. */
  begin(snapshot: RenderSnapshot): this {
    const { theme } = snapshot
    if (!this.accepts(theme) || this.pictures.size > MAX_PICTURES) this.clear()
    this.snapshot = snapshot
    this.needsCanvas = this.hasPatterns = false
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

  partsOf(node: RenderNode): NodeParts | undefined {
    if (!this.visuals.node && !hasNodeDecorations(node.style)) return undefined
    let parts = this.parts.get(node)
    if (parts === undefined)
      this.parts.set(node, (parts = this.createParts(node)))
    if (!parts) return undefined
    // An earlier look of the node can come back, for example after a hover.
    const own = parts.own?.content
    if (own?.kind === 'visual' && own.node !== node)
      this.parts.set(node, (parts = this.createParts(node)!))
    this.needsCanvas ||= parts.animated
    this.need(parts.pictures)
    return parts
  }

  patternOf(edge: RenderEdge): EdgePattern | undefined {
    if (!this.visuals.edge && !hasDash(edge)) return undefined
    let pattern = this.patterns.get(edge)
    if (pattern === undefined)
      this.patterns.set(edge, (pattern = this.createPattern(edge)))
    if (!pattern) {
      this.needsCanvas ||= pattern === false
      return undefined
    }
    this.hasPatterns = true
    this.need([pattern.content])
    return pattern
  }

  show(snapshot: RenderSnapshot): void {
    this.snapshot = snapshot
  }

  drawingOf(edge: RenderEdge): SceneEdgeDrawing | undefined {
    if (!this.visuals.edge) return undefined
    let pattern = this.patterns.get(edge)
    if (pattern === undefined)
      this.patterns.set(edge, (pattern = this.createPattern(edge)))
    return pattern === null ? this.drawings.get(edge) : undefined
  }

  private need(pictures: readonly Picture[]): void {
    for (const picture of pictures)
      if (picture.scene !== this.scene) {
        picture.scene = this.scene
        this.changed = true
      }
  }

  /** An image has loaded or failed. */
  refresh(): void {
    this.changed = true
  }

  /** Paints all again, for example because a font has loaded. */
  repaint(): void {
    for (const picture of this.pictures.values()) picture.painted = 0
    this.changed = true
    this.version++
  }

  /**
   * Paints what this camera needs. While it moves, pictures of about the right
   * size are good enough. Returns false if they do not fit into the texture.
   */
  prepare(snapshot: RenderSnapshot, ratio: number, resting: boolean): boolean {
    this.snapshot = snapshot
    const { zoom } = snapshot.viewport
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
    if (!this.fits) {
      this.version++
      return false
    }
    const missing: Picture[] = []
    const slack =
      ratio !== this.paintedRatio
        ? 0
        : pictures.length <= MANY_PICTURES
          ? 1
          : 2.5
    let tooDifferent = resting && !this.exact
    let replaced = false
    for (const picture of pictures) {
      const { content, painted } = picture
      if (painted === 0 || picture.status !== this.statusOf(content))
        missing.push(picture)
      // Changed edges would be drawn above nodes, see `drawOver`.
      replaced ||=
        missing.at(-1) === picture && (painted > 0 || 'length' in content)
      if (painted === 0) continue
      const density = painted / this.lengthOf(picture)
      tooDifferent ||= !(density >= 1.2 / slack && density <= 4 * slack)
    }
    if (!sameCamera)
      this.exact =
        this.paintedZoom === zoom || pictures.every(({ size }) => size === 0)
    if (
      tooDifferent ||
      missing.length > MAX_SINGLE ||
      !missing.every((picture) => picture.painted > 0 || this.place(picture))
    ) {
      this.fits = this.arrange(pictures, SHARPNESS) || this.arrange(pictures, 1)
      if (!this.fits) {
        for (const picture of pictures) picture.painted = 0
        this.exact = true
        this.version++
        return false
      }
      this.paintedZoom = zoom
      this.paintedRatio = ratio
      this.exact = true
      this.paintAll(pictures)
    } else if (missing.length > 0) {
      for (const picture of missing) this.paintOne(picture)
      this.writeTable(missing)
      if (replaced) this.version++
      return true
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
    this.patterns = new WeakMap()
    this.drawings = new WeakMap()
  }

  private numberOf(object: object): number {
    let number = this.numbers.get(object)
    if (!number) this.numbers.set(object, (number = ++this.lastNumber))
    return number
  }

  private createPattern(edge: RenderEdge): CachedPattern | null | false {
    const { style } = edge
    const visual = this.visuals.edge?.(edge, this.snapshot)
    let content: PictureContent
    let width = style.strokeWidth
    let key: unknown[]
    if (visual) {
      const drawer = edgeDrawerOf(visual)
      if (drawer) {
        this.drawings.set(edge, {
          animated: drawer.animated,
          readsNodes: drawer.readsNodes,
          draw: (geometry) =>
            drawer.draw(
              {
                edge,
                geometry,
                snapshot: this.snapshot,
                invalidate: this.invalidateVisuals
              },
              this.time
            )
        })
        return null
      }
      const pattern = edgePatternOf(visual)
      if (!pattern) return false
      const { length } = pattern
      width = pattern.width
      key = [this.numberOf(pattern)]
      content = { kind: 'pattern', edge, pattern, length, url: null }
    } else {
      if (!hasDash(edge)) return null
      const { dash, offset } = resolveEdgeDash(style)
      const sum = dash.reduce((all, part) => all + part, 0)
      const length = dash.length % 2 ? sum * 2 : sum
      // Moving dashes come back to pictures that are there already.
      const start = Math.round((((offset % length) + length) % length) * 4) / 4
      key = [dash, start]
      content = { kind: 'dash', edge, dash, offset: start, length, url: null }
    }
    // One pixel on each side for smooth borders.
    const height = width + 2
    const longer = Math.max(content.length, height)
    const picture = this.pictureFor(
      JSON.stringify([content.kind, key, style.stroke, style.strokeWidth]),
      content,
      0,
      content.length / longer,
      height / longer
    )
    picture.least = longer
    picture.most = Infinity
    return {
      picture: picture.id,
      width: height,
      strokeWidth: width,
      round: content.kind === 'dash',
      content: picture
    }
  }

  /** Null for a node that is only a body. */
  private createParts(node: RenderNode): CachedParts | null {
    const { style } = node
    const custom = this.visuals.node?.(node, this.snapshot)
    if (!custom && !hasNodeDecorations(style)) return null
    const { colors } = this
    const body = nodeBodyExtent(node)
    const largest = Math.max(body.x, body.y)
    const bodyPaint = custom?.body?.({ node, snapshot: this.snapshot })
    const replacesBody =
      !!custom &&
      !bodyPaint &&
      (node.boundary !== 'rectangle' || custom.measuredBody === 'replace')
    // The drawing of an app has the size it says at every zoom.
    const minSize = replacesBody ? 0 : (style.minSize ?? DEFAULT_MIN_NODE_SIZE)
    const maxSize = maxSizeOf(node, minSize)
    /** The longest that a side of the drawn node gets. */
    const mostOf = (longer: number) =>
      maxSize > 0 ? (longer / largest / 2) * maxSize : Infinity
    const opacity = Math.min(1, style.opacity)
    const url = custom ? null : nodeImageUrl(style)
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
        ...[r, g, b, a * opacity, x, y, largest, 0, minSize, maxSize]
      )
    const picture = (
      content: PictureContent,
      width: number,
      height: number
    ): number => {
      const longer = Math.max(width, height)
      // Nodes of about the same size share a picture.
      const size = 2 ** Math.ceil(Math.log2(longer))
      const shape = [width / longer, height / longer] as const
      const found = this.pictureFor(
        JSON.stringify([
          content,
          size,
          ...shape.map((side) => Math.round(side * 100))
        ]),
        content,
        size,
        ...shape
      )
      found.least = Math.max(found.least, (longer / largest / 2) * minSize)
      found.most = Math.max(found.most, mostOf(longer))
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
    let own: Picture | undefined
    if (custom) {
      const found = this.visualFor(node, custom)
      pictures.push(found.picture)
      if (!found.shared) own = found.picture
      const { minX, minY, maxX, maxY } = found.bounds
      const most = mostOf(Math.max(maxX - minX, maxY - minY))
      found.picture.most = found.shared
        ? Math.max(found.picture.most, most)
        : most
      // No smallest size, and it stays however small the node is.
      floats.push(
        ...[0, 0, (maxX - minX) / 2, (maxY - minY) / 2],
        ...[square + PART_CODE + found.picture.id * PICTURE_CODE, 0],
        ...[...OPAQUE, (minX + maxX) / 2, (minY + maxY) / 2, ENDLESS],
        // The shader ignores the revision. It tells an old drawing from a new.
        ...[found.picture.revision, 0, (maxSize / largest) * ENDLESS]
      )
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
      !custom
    )
    return {
      bodyPicture,
      floats: new Float32Array(floats),
      count: floats.length / NODE_INSTANCE_FLOATS,
      pictures,
      replacesBody,
      ...(bodyPaint && {
        body: {
          ...node,
          style: {
            ...style,
            fill: bodyPaint.fill ?? style.fill,
            stroke: bodyPaint.stroke ?? style.stroke
          }
        }
      }),
      ...(own && { own }),
      animated: custom?.animated === true
    }
  }

  private visualFor(node: RenderNode, visual: CanvasNodeVisual) {
    const bounds = visual.bounds(node)
    const width = bounds.maxX - bounds.minX,
      height = bounds.maxY - bounds.minY
    if (!(width > 0 && height > 0 && width + height < Infinity))
      throw new RangeError(
        'Custom visual bounds must be finite with positive width and height.'
      )
    const longer = Math.max(width, height)
    const content = { kind: 'visual', node, visual, bounds, url: null } as const
    const shared = visual.pictureKey?.(node)
    const picture = this.pictureFor(
      JSON.stringify(
        shared === undefined
          ? ['node', node.key]
          : ['visual', shared, bounds, this.styleKey(node.style)]
      ),
      content,
      longer,
      width / longer,
      height / longer
    )
    if (shared === undefined && picture.content !== content) {
      const before = picture.content as typeof content
      // A node that only moved looks the same.
      if (
        before.visual.draw !== visual.draw ||
        !sameLook(before.node, node) ||
        JSON.stringify(before.bounds) !== JSON.stringify(bounds)
      ) {
        picture.painted = 0
        picture.revision++
      }
      picture.content = content
      picture.size = longer
      picture.width = width / longer
      picture.height = height / longer
      this.changed = true
    }
    return { picture, bounds, shared: shared !== undefined }
  }

  private styleKey(style: object): string {
    let key = this.styleKeys.get(style)
    if (key === undefined)
      this.styleKeys.set(style, (key = JSON.stringify(style)))
    return key
  }

  private pictureFor(
    key: string,
    content: PictureContent,
    size: number,
    width: number,
    height: number
  ): Picture {
    let picture = this.pictures.get(key)
    if (!picture) {
      picture = {
        id: this.pictures.size + 1,
        content,
        size,
        width,
        height,
        least: 0,
        most: 0,
        scene: 0,
        painted: 0,
        revision: 0,
        status: undefined,
        x: 0,
        y: 0
      }
      this.pictures.set(key, picture)
    }
    return picture
  }

  /**
   * Returns false if there is no room for one of them, not even for loading, or
   * if the browser does not let the GPU have it.
   */
  private requestImages(pictures: readonly Picture[]): boolean {
    for (const { content } of pictures) {
      if (content.url === null) continue
      this.images.request(content.url)
      const state = this.images.peek(content.url)
      if (!state || (state.status === 'ready' && !state.exportReady))
        return false
    }
    return true
  }

  private statusOf({ url }: PictureContent): string | undefined {
    return url === null ? undefined : this.images.peek(url)?.status
  }

  /** The longer side on screen in device pixels. */
  private lengthOf({ size, least, most }: Picture): number {
    return Math.min(Math.max(size * this.zoom, least), most) * this.ratio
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
    const { gl, page: paper } = this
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
      clearPaper(paper, rows)
      for (const picture of page)
        this.paint(paper.context, picture, picture.x, picture.y % PAGE)
      paper.context.setTransform(1, 0, 0, 1, 0, 0)
      this.upload(paper.canvas, 0, layer * PAGE, PAGE, Math.min(PAGE, rows))
    })
  }

  private paintOne(picture: Picture): void {
    const [width, height] = sidesOf(picture)
    clearPaper(this.sheet, height + GAP)
    this.paint(this.sheet.context, picture, 0, 0)
    this.upload(
      this.sheet.canvas,
      picture.x,
      picture.y,
      width + GAP,
      Math.min(height + GAP, PAGE - (picture.y % PAGE))
    )
  }

  private paint(
    context: CanvasRenderingContext2D,
    picture: Picture,
    left: number,
    top: number
  ): void {
    const { images } = this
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
    else if (content.kind !== 'icon')
      this.paintDrawing(context, picture, content, x, y)
    else if (content.url === null || status === 'error')
      glyphs.icon(content.icon, x, y, painted / content.reach, content.color)
    context.restore()
  }

  /** Around a point in the middle. */
  private paintDrawing(
    context: CanvasRenderingContext2D,
    picture: Picture,
    content: Extract<PictureContent, { kind: 'visual' | 'dash' | 'pattern' }>,
    x: number,
    y: number
  ): void {
    const { snapshot } = this
    context.translate(x, y)
    if (content.kind === 'visual') {
      const { node, visual, bounds } = content
      const view = drawingView(snapshot, node)
      const { minX, minY, maxX, maxY } = bounds
      const scale = picture.painted / Math.max(maxX - minX, maxY - minY)
      context.scale(scale, scale)
      context.translate(-(minX + maxX) / 2, -(minY + maxY) / 2)
      context.globalAlpha = node.style.opacity
      context.fillStyle = node.style.fill
      context.strokeStyle = node.style.stroke
      context.lineWidth = node.style.strokeWidth / view.viewport.zoom
      context.beginPath()
      visual.draw(
        context,
        {
          node,
          snapshot: view,
          bounds,
          invalidate: this.invalidateVisuals
        },
        { timeMs: 0 }
      )
      return
    }
    const { edge, length } = content
    const { stroke, strokeWidth } = edge.style
    const width = content.kind === 'dash' ? strokeWidth : content.pattern.width
    // The shader repeats exactly this many pixels.
    const [columns, rows] = sidesOf(picture)
    context.scale(columns / length, rows / (width + 2))
    context.translate(-length / 2, 0)
    context.strokeStyle = context.fillStyle = stroke
    context.lineWidth = strokeWidth
    context.beginPath()
    if (content.kind === 'dash') {
      context.lineCap = 'round'
      context.setLineDash([...content.dash])
      context.lineDashOffset = content.offset
      // Round ends of the dashes before and after reach into the picture.
      context.moveTo(-length, 0)
      context.lineTo(2 * length, 0)
      context.stroke()
    } else {
      context.rect(0, -width / 2, length, width)
      context.clip()
      context.beginPath()
      content.pattern.draw(context, edge)
    }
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

  private writeTable(only?: readonly Picture[]): void {
    const { gl } = this
    const rows = Math.ceil((this.pictures.size + 1) / TABLE_WIDTH)
    const entry = (picture: Picture) => [
      picture.x + picture.y * PAGE,
      ...sidesOf(picture),
      'length' in picture.content ? picture.content.length : 0
    ]
    if (only && rows <= this.tableRows) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.table)
      for (const picture of only)
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          picture.id % TABLE_WIDTH,
          Math.floor(picture.id / TABLE_WIDTH),
          1,
          1,
          gl.RGBA,
          gl.FLOAT,
          new Float32Array(entry(picture))
        )
      gl.bindTexture(gl.TEXTURE_2D, null)
      return
    }
    this.tableRows = rows
    const table = new Float32Array(rows * TABLE_WIDTH * 4)
    for (const picture of this.pictures.values())
      if (picture.painted > 0) table.set(entry(picture), picture.id * 4)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.table)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32F,
      TABLE_WIDTH,
      rows,
      0,
      gl.RGBA,
      gl.FLOAT,
      table
    )
    // Exact numbers cannot be smoothed.
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST)
    gl.bindTexture(gl.TEXTURE_2D, null)
  }
}

interface Paper {
  readonly canvas: HTMLCanvasElement
  readonly context: CanvasRenderingContext2D
}

function createPaper(document: Document, willReadFrequently: boolean): Paper {
  const canvas = document.createElement('canvas')
  canvas.width = PAGE
  canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently })
  return { canvas, context: required(context, 'picture canvas') }
}

function clearPaper({ canvas, context }: Paper, rows: number): void {
  if (canvas.height < rows)
    canvas.height = Math.min(PAGE, 2 ** Math.ceil(Math.log2(rows)))
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, PAGE, rows)
}

const OPAQUE: RgbaColor = [0, 0, 0, 1]

interface CachedPattern extends EdgePattern {
  readonly content: Picture
}

/** Whether two records of a node differ only in its place. */
function sameLook(a: RenderNode, b: RenderNode): boolean {
  return (Object.keys(b) as (keyof RenderNode)[]).every(
    (key) => key === 'position' || a[key] === b[key]
  )
}

function sidesOf({
  painted,
  width,
  height
}: Pick<Picture, 'painted' | 'width' | 'height'>): [number, number] {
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
