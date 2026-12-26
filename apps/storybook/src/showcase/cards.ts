import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/core'
import {
  CanvasGraphRenderer,
  type CanvasGraphLayer
} from '@graphspotlight/renderer'

const font = '600 14px Inter, system-ui, sans-serif'
const pen = document.createElement('canvas').getContext('2d')!
pen.font = font

/** A node that is as wide as its text. Layouts read its size. */
export const card = <Data>(id: string, data: Data, label = id) => ({
  id,
  label,
  data,
  attributes: {
    [GRAPHORA_NODE_SIZE_ATTRIBUTE]: {
      width: Math.ceil(pen.measureText(label).width) + 28,
      height: 34
    }
  }
})

/** Use it in a style rule: a box instead of a circle, without a label below. */
export const cardStyle = (colors: { fill: string; stroke: string }) => ({
  node: { ...colors, shape: 'rounded-rect' as const },
  label: { visible: false }
})

/** Writes the text into each card, and draws your layers behind the graph. */
export const cardRenderer =
  <Data>(...layers: CanvasGraphLayer<Data>[]) =>
  () => {
    const renderer = new CanvasGraphRenderer<Data>({
      visuals: {
        node: () => ({
          bounds: ({ size: { width, height } }) => ({
            minX: -width / 2,
            minY: -height / 2,
            maxX: width / 2,
            maxY: height / 2
          }),
          hitTest: () => false,
          draw(context, { node, snapshot }) {
            context.font = font
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillStyle = snapshot.theme.label.fill
            context.fillText(node.label ?? '', 0, 1)
          }
        })
      }
    })
    for (const layer of layers) renderer.addLayer(layer)
    return renderer
  }
