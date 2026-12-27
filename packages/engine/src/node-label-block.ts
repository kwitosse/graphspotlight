import type { Point } from '@graphspotlight/core'
import type { RenderLabel, RenderNode } from '@graphspotlight/renderer'
import {
  outsideLabelFrame,
  type SceneExtentItem
} from '@graphspotlight/renderer/internal'

/** Conservative screen-pixel size of a label with its background and halo. */
export function estimateLabelSize({
  text,
  style
}: Pick<RenderLabel, 'text' | 'style'>): { width: number; height: number } {
  const lineHeight = style.lineHeight ?? style.fontSize * 1.25
  // Engine has no text metrics; 0.6em per character covers common UI fonts.
  const natural = Array.from(text).length * style.fontSize * 0.6
  const lines =
    style.maxWidth !== undefined && natural > style.maxWidth
      ? Math.min(
          Math.ceil(natural / style.maxWidth),
          style.maxLines ?? Infinity
        )
      : 1
  const width = Math.min(natural, style.maxWidth ?? natural)
  const padding = style.backgroundPadding ?? 0
  const insets = style.backgroundInsets
  const horizontal = (insets?.left ?? padding) + (insets?.right ?? padding)
  const vertical = (insets?.top ?? padding) + (insets?.bottom ?? padding)
  const halo = Math.max(3, style.fontSize / 3)
  return {
    width: width + horizontal + halo,
    height: lines * lineHeight + vertical + halo
  }
}

/** Conservative screen-pixel block of a node label hung below its node. */
export function estimateNodeLabelBlock(
  label: Pick<RenderLabel, 'text' | 'style' | 'screenOffset'>,
  nodeStrokeWidth: number
): {
  width: number
  height: number
} {
  const { width, height } = estimateLabelSize(label)
  const offsetY = Math.max(0, label.screenOffset?.y ?? 0)
  // Gap below the body covers the Canvas label anchor before and after VIS-04
  // (#354): half the node outline plus max(5, 0.4em), which is never smaller
  // than the earlier max(4, 0.25em). The halo uses VIS-04's default width,
  // max(3, fontSize / 3). A larger renderer `nodeGap` is not visible here.
  const gap =
    Math.max(0, nodeStrokeWidth) / 2 + Math.max(5, label.style.fontSize * 0.4)
  return {
    width: width + 2 * Math.abs(label.screenOffset?.x ?? 0),
    height: gap + height + offsetY
  }
}

/** Conservative place of a label that runs away from the middle of the picture. */
export function outsideLabelExtent(
  label: RenderLabel,
  node: RenderNode,
  { x, y }: Point
): SceneExtentItem {
  const { width, height } = estimateLabelSize(label)
  const { border, offset, angle } = outsideLabelFrame(
    label.outward!,
    node,
    { width },
    // The default of the renderers, see `nodeGap`.
    Math.max(6, label.style.fontSize * 0.75),
    node.style.strokeWidth
  )
  const c = Math.abs(Math.cos(angle)),
    s = Math.abs(Math.sin(angle))
  const halfWidth = (width * c + height * s) / 2,
    halfHeight = (width * s + height * c) / 2
  return {
    center: { x: x + border.x, y: y + border.y },
    halfWidth: 0,
    halfHeight: 0,
    margin: {
      left: halfWidth - offset.x,
      right: halfWidth + offset.x,
      top: halfHeight - offset.y,
      bottom: halfHeight + offset.y
    }
  }
}
