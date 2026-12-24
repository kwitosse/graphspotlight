import type {
  CanvasGraphLayer,
  InteractionStyleInput
} from '@graphspotlight/renderer'

export const exampleInteractionStyles: InteractionStyleInput = {
  dimmed: {
    node: { opacity: 0.68 },
    edge: { opacity: 0.32 },
    label: { fill: '#77776e' }
  },
  highlight: {
    node: { stroke: '#16877d' },
    edge: { stroke: '#16877d', strokeWidth: 3.5 },
    label: { fill: '#134e4a', backgroundFill: '#e6f5f1', backgroundPadding: 2 }
  }
}

/** Separate outlines keep simultaneous states legible without changing layout geometry. */
export function createExampleStateLayer<N>(
  dark: () => boolean
): CanvasGraphLayer<N> {
  return {
    type: 'canvas',
    coordinates: 'screen',
    // Below labels so outlines never cover node names.
    order: 'decoration',
    id: 'example-state-outlines',
    draw(context, { snapshot, worldToScreen, viewport }) {
      const state = snapshot.interaction
      const colors = dark()
        ? ['#f6faf8', '#5ce5d4', '#bdb7ff', '#ffda7f']
        : ['#232622', '#09675e', '#312c85', '#8b5200']
      for (const node of snapshot.nodes) {
        if (!node.style.visible || node.style.opacity === 0) continue
        const marks = [
          state.hoveredNodeId === node.id,
          state.highlightedNodeIds.includes(node.id),
          state.selectedNodeIds.includes(node.id),
          state.focusedNodeId === node.id
        ]
        if (!marks.some(Boolean)) continue
        const point = worldToScreen(node.position)
        let offset = node.style.strokeWidth / 2
        for (const [index, active] of marks.entries()) {
          if (!active) continue
          offset += index === 3 ? 5 : 3.5
          const halfWidth = (node.size.width * viewport.zoom) / 2 + offset
          const halfHeight = (node.size.height * viewport.zoom) / 2 + offset
          context.strokeStyle = colors[index]!
          context.lineWidth = index === 2 ? 2.8 : 1.8
          context.setLineDash(index === 3 ? [4, 3] : index === 1 ? [1, 3] : [])
          context.beginPath()
          if (node.style.shape === 'circle' && node.boundary !== 'rectangle') {
            context.ellipse(
              point.x,
              point.y,
              halfWidth,
              halfHeight,
              0,
              0,
              2 * Math.PI
            )
          } else {
            context.roundRect(
              point.x - halfWidth,
              point.y - halfHeight,
              halfWidth * 2,
              halfHeight * 2,
              4
            )
          }
          context.stroke()
        }
      }
      context.setLineDash([])
    }
  }
}
