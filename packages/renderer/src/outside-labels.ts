import type { RenderLabel, RenderNode, RenderSize } from './contract.js'
import {
  nodeBoundary,
  nodeOutlineWidth,
  nodeStrokeReach,
  nodeZoom
} from './node-shapes.js'
import {
  worldToScreen,
  type ScreenPoint,
  type ViewportState
} from './viewport.js'

const ORIGIN = Object.freeze({ x: 0, y: 0 })

/** Whether the label runs away from the middle of the picture. */
export function isOutside(
  label: Pick<
    RenderLabel,
    'ownerType' | 'outward' | 'layoutCenter' | 'screenOffset' | 'style'
  >
): boolean {
  return (
    label.style.placement === 'outside' &&
    label.outward !== undefined &&
    label.ownerType === 'node' &&
    label.layoutCenter === undefined &&
    label.screenOffset === undefined
  )
}

export interface OutsideLabelFrame {
  /** From the center of the node to its border, in graph units. */
  readonly border: ScreenPoint
  /** From there to the middle of the label, in CSS pixels. */
  readonly offset: ScreenPoint
  /** Upright angle of the text in radians. */
  readonly angle: number
}

/**
 * Where a label starts that runs away from the middle of the picture.
 *
 * @hidden
 */
export function outsideLabelFrame(
  outward: number,
  node: RenderNode | undefined,
  { width }: Pick<RenderSize, 'width'>,
  /** From the outline to the label, in CSS pixels. */
  gap: number,
  outlineWidth: number
): OutsideLabelFrame {
  const x = Math.cos(outward),
    y = Math.sin(outward)
  const outline = node
    ? (Math.max(0, outlineWidth) * nodeStrokeReach(node)) / 2
    : 0
  const distance = outline + gap + width / 2
  // Rounding must not turn straight up or down into upside down.
  const flat = Math.abs(x) < 1e-9
  return {
    border: nodeBoundary(node, ORIGIN, { x, y }, 1),
    offset: { x: x * distance, y: y * distance },
    angle: flat ? Math.sign(y) * (Math.PI / 2) : Math.atan(y / x)
  }
}

/** The middle of such a label on screen, and its angle. */
export function outsideLabelPoint(
  viewport: ViewportState,
  label: RenderLabel,
  node: RenderNode | undefined,
  size: Pick<RenderSize, 'width'>,
  gap: number
): { point: ScreenPoint; angle: number } {
  const { zoom } = viewport
  const { border, offset, angle } = outsideLabelFrame(
    label.outward!,
    node,
    size,
    gap,
    node ? nodeOutlineWidth(node, zoom) : 0
  )
  const scale = node ? nodeZoom(node, zoom) : zoom
  const { x, y } = worldToScreen(viewport, label.position)
  return {
    point: {
      x: x + border.x * scale + offset.x,
      y: y + border.y * scale + offset.y
    },
    angle
  }
}
