import { warnUndrawableColor } from './color-warning.js'
import { emBoxAnchor } from './label-layout.js'
import {
  resolveLabelHaloWidth,
  type PositionedRenderLabel
} from './label-rendering.js'

/**
 * Draws labels in order. Saving and restoring a canvas for each of them takes
 * longer than drawing the text, so this sets only what differs from the label
 * before.
 *
 * @hidden
 */
export function drawLabels(
  context: CanvasRenderingContext2D,
  labels: Iterable<PositionedRenderLabel>,
  /** The color behind a label, for its halo. */
  behind: (label: PositionedRenderLabel) => string
): void {
  let fill: string | undefined
  let stroke: string | undefined
  let lineWidth: number | undefined
  let font: string | undefined
  let baseline: CanvasTextBaseline | undefined
  let direction: CanvasDirection | undefined
  const {
    fillStyle: defaultFill,
    strokeStyle: defaultStroke,
    font: defaultFont
  } = context
  // Canvas ignores a color or font it cannot read. Assigning the default first
  // keeps such a label from taking the one of the label before it.
  const setFill = (color: string) => {
    if (color === fill) return
    context.fillStyle = defaultFill
    context.fillStyle = fill = color
  }
  const setStroke = (color: string, width: number) => {
    if (color !== stroke) {
      context.strokeStyle = defaultStroke
      context.strokeStyle = stroke = color
    }
    if (width !== lineWidth) context.lineWidth = lineWidth = width
  }
  // Taking a turn back with its opposite would add up rounding errors.
  let base: DOMMatrix | undefined
  context.save()
  context.textAlign = 'center'
  for (const label of labels) {
    const { style, textLayout, screenPoint, rotation } = label
    if (!style.visible || label.text.length === 0) continue
    if (style.fill !== fill) warnUndrawableColor(style.fill)
    const { width, height, lines } = textLayout
    // A rotated label is drawn around the origin, any other one in place.
    const { x, y } = rotation ? { x: 0, y: 0 } : screenPoint
    const fontSize = label.authoredFontSize ?? style.fontSize
    const scale = style.fontSize / fontSize
    if (rotation || scale !== 1) base ??= context.getTransform()
    if (rotation) {
      context.translate(screenPoint.x, screenPoint.y)
      context.rotate(rotation)
    }
    const left = x - width / 2,
      top = y - height / 2
    if (style.backgroundFill !== undefined) {
      setFill(style.backgroundFill)
      context.fillRect(left, top, width, height)
    }
    const border =
      label.backgroundBorderWidth ?? label.backgroundStrokeWidth ?? 0
    if (border > 0 && style.backgroundStroke) {
      // Square corners, whatever the text before has set.
      context.lineJoin = 'miter'
      setStroke(style.backgroundStroke, border)
      const inset = label.backgroundBorderWidth === undefined ? border : 0
      context.strokeRect(
        left + inset / 2,
        top + inset / 2,
        width - inset,
        height - inset
      )
    }
    if (scale !== 1) context.scale(scale, scale)
    if (textLayout.direction !== direction)
      context.direction = direction = textLayout.direction
    // Keeps the em-box anchors of single lines without a format.
    const anchor = emBoxAnchor(label)
    if ((anchor ?? 'alphabetic') !== baseline)
      context.textBaseline = baseline = anchor ?? 'alphabetic'
    const halo = label.haloWidth ?? resolveLabelHaloWidth(label)
    if (halo > 0) {
      context.lineJoin = 'round'
      setStroke(style.backgroundFill ?? behind(label), halo / scale)
    }
    for (const line of lines) {
      const { part } = line
      const nextFont = `${part?.fontWeight ?? style.fontWeight} ${fontSize * (part?.size ?? 1)}px ${style.fontFamily}`
      if (nextFont !== font) {
        context.font = defaultFont
        context.font = font = nextFont
      }
      setFill(part?.color ?? style.fill)
      const lineX = (x + (anchor === null ? line.x : 0)) / scale
      const lineY =
        (y +
          (anchor === null
            ? line.baseline
            : anchor === 'top'
              ? -textLayout.nodeAnchorOffset
              : 0)) /
        scale
      if (halo > 0) context.strokeText(line.text, lineX, lineY)
      context.fillText(line.text, lineX, lineY)
    }
    if (rotation || scale !== 1) context.setTransform(base)
  }
  context.restore()
}
