import type { RenderLabel, RenderNode } from './contract.js'
import { labelStyleBox, type DrawnLabelParts } from './label-layout.js'
import { isOutside } from './outside-labels.js'
import { nodeLabelSize } from './label-order.js'
import { SIZE_FIELD } from './label-scan.js'
import { reachBelow } from './node-decorations.js'
import { nodeExtent, nodeZoom } from './node-shapes.js'

// Letters are at most about 1.5 em wide even in wide fonts. Some signs outside
// the common blocks, such as U+FDFD, are far wider.
const LETTER = 2
const SIGN = 16
const RARE_SIGN =
  /[\u0600-\u08FF\u2E00-\u2E7F\uA640-\uABFF\uD800-\uF8FF\uFB00-\uFEFF\uFFF0-\uFFFF]/
// Room for tall ascenders, descenders and accents around the first line.
const GLYPH_HEIGHT = 8

function textWidth(text: string): number {
  return (text.length + 1) * (RARE_SIGN.test(text) ? SIGN : LETTER)
}

/**
 * Writes LABEL_FIELDS numbers for a label and its node. The reach is an upper
 * bound that needs no text measuring. Returns false if there is none.
 */
export function readLabelFields(
  label: RenderLabel,
  owner: RenderNode,
  values: Float64Array,
  at: number
): boolean {
  const { style, position } = label
  const { fontSize } = style
  const parts = style.parts as DrawnLabelParts | undefined
  const text = parts?.text ?? label.text
  const largest = parts?.largest ?? 1
  let box: ReturnType<typeof labelStyleBox>
  try {
    box = labelStyleBox(style)
  } catch {
    // The layout reports the invalid style.
    return false
  }
  const wraps = style.maxWidth !== undefined
  const lines =
    wraps || /[\r\n]/.test(text) ? Math.min(box.maxLines, text.length + 1) : 1
  const ellipsis =
    wraps || lines > 1 ? textWidth((style.ellipsis ?? '').slice(0, 1024)) : 0
  const border = style.backgroundStrokeWidth ?? 1
  const width =
    (textWidth(text) + ellipsis) * largest +
    (box.left + box.right + border) / fontSize
  const height =
    GLYPH_HEIGHT * largest +
    (lines * box.lineHeight * largest + box.top + box.bottom + border) /
      fontSize
  if (!Number.isFinite(position.x + position.y + width + height)) return false
  values[at] = position.x
  values[at + 1] = position.y
  values[at + 2] = fontSize
  values[at + 3] = width
  values[at + 4] = height
  values[at + 5] = reachBelow(owner)
  values[at + 6] = Math.max(0, owner.style.strokeWidth)
  values[at + 7] = nodeZoom(owner, 0)
  const { x, y } = nodeExtent(owner)
  // Without a limit, the outline always has its complete width.
  values[at + 8] =
    owner.style.haloWidth! > 0 ||
    owner.style.minSize === 0 ||
    !(Math.min(x, y) > 0)
      ? Infinity
      : 2 * Math.min(x, y)
  values[at + SIZE_FIELD] = nodeLabelSize(owner)
  values[at + 10] = nodeZoom(owner, Infinity)
  return true
}

/** Whether the label sits below its node, where its owner alone decides. */
export function isPlainNodeLabel(label: RenderLabel): boolean {
  return (
    label.ownerType === 'node' &&
    label.style.placement !== 'inside' &&
    !isOutside(label) &&
    label.layoutCenter === undefined &&
    label.screenOffset === undefined &&
    label.pathAnchor === undefined
  )
}
