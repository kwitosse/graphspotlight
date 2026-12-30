import { ServerPath2D } from './canvas-tools.js'
import type { CanvasImageCache } from './image-assets.js'
import { warnLater, warnOnce, warnUndrawableColor } from './color-warning.js'
import type {
  GraphImageAssetFallback,
  NodeBadge,
  RenderNode,
  RenderSnapshot,
  ResolvedNodeStyle
} from './contract.js'
import { showsNodeVisuals } from './display-detail.js'
import { NodeImages } from './node-images.js'
import { ICON_GRID, resolveNodeIcon } from './node-icons.js'
import {
  nodeBoundary,
  nodeExtent,
  nodeZoom,
  traceNodeShape
} from './node-shapes.js'
import { parseOpaqueColor, readableInk } from './opaque-color.js'
import type { ScreenBounds } from './spatial-scene.js'
import { createScreenProjector, type ScreenPoint } from './viewport.js'

const BADGE_POSITIONS = [
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left'
] as const
const MAX_BADGES = 8
const MAX_BADGE_TEXT = 8
const DEFAULT_BADGE_COLOR = '#be123c'
/** Ring around a badge as a part of its height. */
const BADGE_RING = 0.09
// Smaller marks cannot be recognized, so they are not worth drawing.
const MIN_NODE_PIXELS = 2
const MIN_ICON_PIXELS = 5
const MIN_BADGE_PIXELS = 2
const MIN_TEXT_PIXELS = 3.5

const normalizedBadges = new WeakSet<object>()

/** Checked copies of badges. `strict` throws where others are left out. */
export function normalizeNodeBadges(
  input: unknown,
  strict = false
): readonly NodeBadge[] | undefined {
  if (!Array.isArray(input)) {
    if (strict) throw new TypeError('Node badges must be an array.')
    return undefined
  }
  if (normalizedBadges.has(input)) return input as readonly NodeBadge[]
  const badges: NodeBadge[] = []
  for (const value of input.slice(0, MAX_BADGES)) {
    const problem = badgeProblem(value)
    if (problem === null) {
      const { position, text, icon, color, textColor, size } =
        value as NodeBadge
      badges.push(
        Object.freeze({
          ...(position === undefined ? {} : { position }),
          ...(text === undefined ? {} : { text }),
          ...(icon === undefined ? {} : { icon }),
          ...(color === undefined ? {} : { color }),
          ...(textColor === undefined ? {} : { textColor }),
          ...(size === undefined ? {} : { size })
        })
      )
    } else if (strict) throw new TypeError(problem)
    else warnOnce(`left out a node badge. ${problem}`)
  }
  if (input.length > MAX_BADGES) {
    const problem = `A node takes at most ${MAX_BADGES} badges.`
    if (strict) throw new RangeError(problem)
    warnOnce(`left out some badges. ${problem}`)
  }
  normalizedBadges.add(badges)
  return Object.freeze(badges)
}

function badgeProblem(value: unknown): string | null {
  if (value === null || typeof value !== 'object')
    return 'A badge must be an object.'
  const badge = value as Record<keyof NodeBadge, unknown>
  if (
    badge.position !== undefined &&
    !(BADGE_POSITIONS as readonly unknown[]).includes(badge.position)
  )
    return `A badge position must be one of ${BADGE_POSITIONS.join(', ')}.`
  if (
    badge.size !== undefined &&
    !(
      typeof badge.size === 'number' &&
      Number.isFinite(badge.size) &&
      badge.size > 0
    )
  )
    return 'A badge size must be a positive number.'
  if (
    badge.text !== undefined &&
    typeof badge.text !== 'string' &&
    !(typeof badge.text === 'number' && Number.isFinite(badge.text))
  )
    return 'A badge text must be a string or a number.'
  for (const key of ['icon', 'color', 'textColor'] as const)
    if (badge[key] !== undefined && typeof badge[key] !== 'string')
      return `A badge ${key} must be a string.`
  return null
}

export function hasNodeDecorations(style: ResolvedNodeStyle): boolean {
  return (
    style.icon !== undefined ||
    style.image !== undefined ||
    style.badges !== undefined
  )
}

interface BadgeBox {
  readonly badge: NodeBadge
  readonly text: string
  /** Center and size in graph units, relative to the node. */
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

function badgeText({ text }: NodeBadge): string {
  if (text === undefined) return ''
  const letters = Array.from(String(text).replace(/\s+/g, ' ').trim())
  return letters.length > MAX_BADGE_TEXT
    ? letters.slice(0, MAX_BADGE_TEXT - 1).join('') + '…'
    : letters.join('')
}

/**
 * Text widths are estimated, so that drawing, clicks, bounds and SVG agree
 * without measuring.
 */
function badgeWidth(text: string, height: number): number {
  let units = 0
  for (const letter of text)
    units += /[\d.,:;!|()[\]'\-+%\sa-z]/.test(letter)
      ? 0.6
      : letter <= '\u00ff'
        ? 0.75
        : 1
  return Math.max(height, height * (0.44 + 0.62 * units))
}

function badgeBoxes(node: RenderNode): readonly BadgeBox[] {
  const { badges } = node.style
  if (!badges?.length) return []
  const extent = nodeExtent(node)
  const usual = Math.min(24, Math.min(extent.x, extent.y) * 0.85)
  const taken: Record<string, number> = {}
  const boxes: BadgeBox[] = []
  for (const badge of badges) {
    const text = badgeText(badge)
    // A plain dot is a status light and needs no room for a sign.
    const plain = !text && (!badge.icon || badge.icon === 'none')
    const height = badge.size ?? (plain ? usual * 0.7 : usual)
    if (!(height > 0)) continue
    const position = badge.position ?? 'top-right'
    const right = position.endsWith('right') ? 1 : -1
    const down = position.startsWith('top') ? -1 : 1
    const corner = nodeBoundary(
      node,
      { x: 0, y: 0 },
      {
        x: extent.x * right,
        y: extent.y * down
      },
      1
    )
    const width = badgeWidth(text, height)
    const offset = taken[position] ?? 0
    // Wide badges and further ones grow away from the node.
    taken[position] = offset + width + height * BADGE_RING
    boxes.push({
      badge,
      text,
      // Pointed shapes have their border near the center, under the icon.
      x:
        right *
        (Math.max(Math.abs(corner.x), extent.x * 0.7) +
          offset +
          (width - height) / 2),
      y: down * Math.max(Math.abs(corner.y), extent.y * 0.7),
      width,
      height
    })
  }
  return boxes
}

/** Whether a point relative to the node center lies on one of its badges. */
export function badgesContain(node: RenderNode, point: ScreenPoint): boolean {
  if (!node.style.badges?.length) return false
  return badgeBoxes(node).some(({ x, y, width, height }) => {
    const flat = (width - height) / 2
    return (
      Math.hypot(Math.max(0, Math.abs(point.x - x) - flat), point.y - y) <=
      height / 2
    )
  })
}

/** Bounds of the badges relative to the node center, or null without badges. */
export function badgeBounds(node: RenderNode): ScreenBounds | null {
  if (!node.style.badges?.length) return null
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const { x, y, width, height } of badgeBoxes(node)) {
    const ring = height * BADGE_RING
    minX = Math.min(minX, x - width / 2 - ring)
    maxX = Math.max(maxX, x + width / 2 + ring)
    minY = Math.min(minY, y - height / 2 - ring)
    maxY = Math.max(maxY, y + height / 2 + ring)
  }
  return minX <= maxX ? { minX, minY, maxX, maxY } : null
}

/** How far the body and its badges reach down from the center. */
export function reachBelow(node: RenderNode): number {
  const { y } = nodeExtent(node)
  return node.style.badges === undefined
    ? y
    : Math.max(y, badgeBounds(node)?.maxY ?? 0)
}

/** Where a square icon fits: triangles are wider at the bottom. */
export function iconBox(node: RenderNode): { y: number; size: number } {
  const { x, y } = nodeExtent(node)
  const side = Math.min(x, y)
  return node.style.shape === 'triangle'
    ? { y: y * 0.33, size: side * 0.95 }
    : { y: 0, size: side * 1.2 }
}

/** What Canvas and SVG each draw in their own way. Coordinates are pixels. */
export interface DecorationTarget {
  icon(icon: string, x: number, y: number, size: number, color: string): void
  badge(
    box: { x: number; y: number; width: number; height: number },
    color: string,
    ring: string,
    ringWidth: number
  ): void
  text(
    text: string,
    x: number,
    y: number,
    size: number,
    maxWidth: number,
    color: string
  ): void
}

function drawIcon(
  target: DecorationTarget,
  icon: string | undefined,
  x: number,
  y: number,
  size: number,
  color: string
): void {
  if (!icon || icon === 'none' || size < MIN_ICON_PIXELS) return
  if (resolveNodeIcon(icon) === null) {
    warnLater((texts) => texts.unknownIcon(icon))
    return
  }
  target.icon(icon, x, y, size, color)
}

/** The icon of a node and its badges, in paint order. */
export function decorateNode(
  target: DecorationTarget,
  node: RenderNode,
  center: ScreenPoint,
  zoom: number,
  ring: string,
  withIcon: boolean
): void {
  const { style } = node
  if (withIcon) {
    const box = iconBox(node)
    drawIcon(
      target,
      style.icon,
      center.x,
      center.y + box.y * zoom,
      box.size * zoom,
      style.iconColor ?? readableInk(parseOpaqueColor(style.fill))
    )
  }
  for (const box of badgeBoxes(node)) {
    const height = box.height * zoom
    if (height < MIN_BADGE_PIXELS) continue
    const x = center.x + box.x * zoom,
      y = center.y + box.y * zoom,
      width = box.width * zoom
    const color = box.badge.color ?? DEFAULT_BADGE_COLOR
    target.badge(
      { x: x - width / 2, y: y - height / 2, width, height },
      color,
      ring,
      height * BADGE_RING
    )
    const ink = box.badge.textColor ?? readableInk(parseOpaqueColor(color))
    if (box.text) {
      const size = height * 0.66
      if (size >= MIN_TEXT_PIXELS)
        target.text(box.text, x, y, size, width - height * 0.3, ink)
    } else drawIcon(target, box.badge.icon, x, y, height * 0.72, ink)
  }
}

export class CanvasDecorations implements DecorationTarget {
  constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly fontFamily: string
  ) {}

  icon(icon: string, x: number, y: number, size: number, color: string): void {
    const { context } = this
    const shape = resolveNodeIcon(icon)!
    warnUndrawableColor(color)
    context.save()
    context.translate(x, y)
    if (shape.kind === 'path') {
      const scale = size / ICON_GRID
      context.scale(scale, scale)
      context.translate(-ICON_GRID / 2, -ICON_GRID / 2)
      context.fillStyle = color
      const path = canvasPath(shape.data)
      if (path) context.fill(path)
    } else {
      const scale = size / ICON_LINES_GRID
      context.scale(scale, scale)
      context.strokeStyle = color
      context.lineWidth = ICON_LINE_WIDTH
      context.lineJoin = context.lineCap = 'round'
      context.beginPath()
      for (const [start, ...points] of shape.lines) {
        context.moveTo(start[0], start[1])
        for (const [px, py] of points) context.lineTo(px, py)
      }
      context.stroke()
    }
    context.restore()
  }

  badge(
    { x, y, width, height }: Parameters<DecorationTarget['badge']>[0],
    color: string,
    ring: string,
    ringWidth: number
  ): void {
    const { context } = this
    for (const [grow, fill] of [
      [ringWidth, ring],
      [0, color]
    ] as const) {
      warnUndrawableColor(fill)
      const radius = height / 2 + grow
      context.fillStyle = fill
      context.beginPath()
      context.arc(
        x + height / 2,
        y + height / 2,
        radius,
        Math.PI / 2,
        Math.PI * 1.5
      )
      context.arc(
        x + width - height / 2,
        y + height / 2,
        radius,
        Math.PI * 1.5,
        Math.PI * 2.5
      )
      context.closePath()
      context.fill()
    }
  }

  text(
    text: string,
    x: number,
    y: number,
    size: number,
    maxWidth: number,
    color: string
  ): void {
    const { context } = this
    warnUndrawableColor(color)
    context.fillStyle = color
    context.font = `600 ${size}px ${this.fontFamily}`
    context.textAlign = 'center'
    context.textBaseline = 'alphabetic'
    context.fillText(text, x, y + size * TEXT_BASELINE, maxWidth)
  }
}

/** The lines reach eight units from the center, like the paths of 24 x 24. */
export const ICON_LINES_GRID = 20
export const ICON_LINE_WIDTH = 1.7
/** From the middle of digits and capitals down to their baseline, in em. */
export const TEXT_BASELINE = 0.36

const canvasPaths = new Map<string, Path2D>()

function canvasPath(data: string): Path2D | null {
  let path = canvasPaths.get(data)
  if (path) return path
  const PathClass = ServerPath2D ?? globalThis.Path2D
  if (!PathClass) return null
  if (canvasPaths.size >= 1024) canvasPaths.clear()
  path = new PathClass(data)
  canvasPaths.set(data, path)
  return path
}

/**
 * Draws images, icons and badges of nodes on Canvas and loads the images. The
 * Canvas and WebGL renderers share it.
 */
export class NodeDecorations {
  readonly images: NodeImages

  constructor(
    invalidate: () => void,
    cache?: CanvasImageCache,
    withoutCors?: boolean
  ) {
    this.images = new NodeImages(invalidate, cache, withoutCors)
  }

  /** Paint what lies in the viewport, for nodes that have decorations. */
  paintAll(
    context: CanvasRenderingContext2D,
    snapshot: RenderSnapshot,
    nodes: readonly RenderNode[]
  ): void {
    const { viewport } = snapshot
    const { width, height, zoom } = viewport
    const project = createScreenProjector(viewport)
    this.images.beginFrame()
    for (const node of nodes) {
      const { style } = node
      if (!style.visible || style.opacity <= 0) continue
      const center = project(node.position)
      const scale = nodeZoom(node, zoom)
      const body = nodeExtent(node)
      const badges = badgeBounds(node)
      const reachX = Math.max(body.x, -(badges?.minX ?? 0), badges?.maxX ?? 0)
      const reachY = Math.max(body.y, -(badges?.minY ?? 0), badges?.maxY ?? 0)
      if (
        center.x + reachX * scale < 0 ||
        center.x - reachX * scale > width ||
        center.y + reachY * scale < 0 ||
        center.y - reachY * scale > height
      )
        continue
      this.paint(context, snapshot, node, center, scale)
    }
    // After the visible ones, so that these load first.
    for (const { style } of nodes) {
      const url = nodeImageUrl(style)
      if (url !== null) this.images.request(url)
    }
  }

  /**
   * Paint over the body, at the scale that the body is drawn with. `withBody` is
   * false if a custom visual replaced it.
   */
  paint(
    context: CanvasRenderingContext2D,
    snapshot: RenderSnapshot,
    node: RenderNode,
    center: ScreenPoint,
    zoom: number,
    withBody = true
  ): void {
    const { style } = node
    const extent = nodeExtent(node)
    if (
      Math.max(extent.x, extent.y) * zoom < MIN_NODE_PIXELS ||
      !showsNodeVisuals(snapshot, node.id)
    )
      return
    context.save()
    try {
      context.globalAlpha = Math.min(1, style.opacity)
      const image = withBody && this.paintImage(context, node, center, zoom)
      decorateNode(
        new CanvasDecorations(context, snapshot.theme.label.fontFamily),
        node,
        center,
        zoom,
        snapshot.theme.backgroundColor,
        withBody && !image
      )
    } finally {
      context.restore()
    }
  }

  /** Returns whether the image takes the place of the icon. */
  private paintImage(
    context: CanvasRenderingContext2D,
    node: RenderNode,
    center: ScreenPoint,
    zoom: number
  ): boolean {
    const { style } = node
    const url = nodeImageUrl(style)
    if (url === null) return false
    const state = this.images.use(url)
    const image = this.images.ready(state)
    if (!image) return state?.status === 'loading'
    if (drawNodeImage(context, node, center, zoom, image)) {
      // The image covers the inner half of the outline.
      if (style.strokeWidth > 0) {
        context.beginPath()
        traceNodeShape(context, node, center, zoom)
        context.strokeStyle = style.stroke
        context.lineWidth = style.strokeWidth
        context.stroke()
      }
    }
    return true
  }

  /** Images that an export has to do without. */
  missingImages(nodes: readonly RenderNode[]): GraphImageAssetFallback[] {
    const missing: GraphImageAssetFallback[] = []
    for (const { id, style } of nodes) {
      const url = nodeImageUrl(style)
      if (url === null || !style.visible || style.opacity <= 0) continue
      const state = this.images.peek(url)
      if (!this.images.ready(state))
        missing.push(
          Object.freeze({
            ownerType: 'node',
            ownerId: id,
            reason:
              state?.status === 'ready' ? 'cors' : (state?.status ?? 'loading'),
            assetUrl: url
          })
        )
    }
    return missing
  }
}

export function nodeImageUrl({ image }: ResolvedNodeStyle): string | null {
  const url = image?.trim()
  return url && url !== 'none' ? url : null
}

/** Draw a loaded image into the body. Returns whether it covers the body. */
export function drawNodeImage(
  context: CanvasRenderingContext2D,
  node: RenderNode,
  center: ScreenPoint,
  zoom: number,
  image: {
    readonly source: CanvasImageSource
    readonly width: number
    readonly height: number
  }
): boolean {
  const cover = node.style.imageFit !== 'contain'
  const extent = nodeExtent(node)
  const inner = iconBox(node)
  const width = (cover ? extent.x * 2 : inner.size) * zoom,
    height = (cover ? extent.y * 2 : inner.size) * zoom
  if (!(width > 0 && height > 0)) return false
  const scale = (cover ? Math.max : Math.min)(
    width / image.width,
    height / image.height
  )
  const drawnWidth = image.width * scale,
    drawnHeight = image.height * scale
  context.save()
  if (cover) {
    context.beginPath()
    traceNodeShape(context, node, center, zoom)
    context.clip()
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image.source,
    center.x - drawnWidth / 2,
    center.y + (cover ? 0 : inner.y * zoom) - drawnHeight / 2,
    drawnWidth,
    drawnHeight
  )
  context.restore()
  return cover
}
