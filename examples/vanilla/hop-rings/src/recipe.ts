import {
  getTraversalPath,
  traverseNeighborhood
} from '@graphspotlight/analytics'
import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import { createRadialLayout } from '@graphspotlight/layouts'
import type { CanvasGraphLayer, ScreenPoint } from '@graphspotlight/renderer'

export function hopLabel(distance: number | null): string {
  return distance === null
    ? 'Unreachable'
    : `${distance} ${distance === 1 ? 'hop' : 'hops'}`
}

export function createHopView(graph: GraphSnapshot, startId: GraphId) {
  // These limits cover this finite snapshot. Each edge adds at most two arcs.
  const traversal = traverseNeighborhood(graph, startId, {
    direction: 'out',
    maxDepth: graph.nodes.length - 1,
    maxNodes: graph.nodes.length,
    maxEdgeVisits: 2 * graph.edges.length
  })
  const radial = createRadialLayout({
    rootId: startId,
    traversal: 'outgoing',
    ringGap: 72,
    startAngle: Math.PI / 4
  })
  const layout = radial.run(graph)
  const component = radial
    .getDiagnostics()!
    .components.find(({ rootKey }) => rootKey === String(startId))!

  return {
    layout,
    component,
    pathTo: (targetId: GraphId) => getTraversalPath(traversal, targetId)
  }
}

const directions = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1]
]
const ringSteps = Array.from({ length: 24 }, (_, index) =>
  index % 2 === 0 ? -index / 2 : (index + 1) / 2
)

export function createHopRingLayers(
  readComponent: () => ReturnType<typeof createHopView>['component'],
  colors: () => { line: string; text: string; background: string }
): readonly CanvasGraphLayer[] {
  return [
    {
      id: 'hop-rings',
      type: 'canvas',
      order: 'background',
      draw(context, { worldToScreen, viewport }) {
        const { center, rings } = readComponent()
        const { x, y } = worldToScreen(center)
        context.lineWidth = 1
        context.strokeStyle = colors().line
        for (const ring of rings) {
          if (ring.radius === 0) continue
          context.setLineDash(ring.unreachable ? [5, 5] : [])
          context.beginPath()
          context.arc(x, y, ring.radius * viewport.zoom, 0, Math.PI * 2)
          context.stroke()
        }
      }
    },
    {
      id: 'hop-labels',
      type: 'canvas',
      order: 'overlay',
      draw(context, { snapshot, worldToScreen, viewport }) {
        const component = readComponent()
        const center = worldToScreen(component.center)
        const palette = colors()
        context.font = '600 12px system-ui, sans-serif'
        context.textAlign = 'center'
        context.textBaseline = 'middle'

        const nodes = snapshot.nodes
          .filter(({ style }) => style.visible && style.opacity > 0)
          .map((node) => {
            const rect =
              node.boundary === 'rectangle' ||
              node.style.shape === 'rounded-rect'
            const stroke = node.style.strokeWidth / Math.SQRT2 + 1
            return {
              label: node.label,
              body: {
                ...worldToScreen(node.position),
                halfWidth:
                  (rect ? node.size.width / 2 : node.radius) * viewport.zoom +
                  stroke,
                halfHeight:
                  (rect ? node.size.height / 2 : node.radius) * viewport.zoom +
                  stroke
              }
            }
          })
        const occupied = nodes.map(({ body }) => body)

        function place(
          text: string,
          candidates: (width: number, height: number) => ScreenPoint[]
        ): void {
          // The full backing rectangle must clear every symbol and earlier label.
          const halfWidth = Math.ceil(context.measureText(text).width / 2) + 4
          const halfHeight = 8
          const point = candidates(halfWidth, halfHeight).find(
            ({ x, y }) =>
              x - halfWidth >= 0 &&
              x + halfWidth <= viewport.width &&
              y - halfHeight >= 0 &&
              y + halfHeight <= viewport.height &&
              occupied.every(
                (box) =>
                  Math.abs(x - box.x) >= halfWidth + box.halfWidth + 1 ||
                  Math.abs(y - box.y) >= halfHeight + box.halfHeight + 1
              )
          )
          if (!point) return

          occupied.push({ ...point, halfWidth, halfHeight })
          context.fillStyle = palette.background
          context.fillRect(
            point.x - halfWidth,
            point.y - halfHeight,
            halfWidth * 2,
            halfHeight * 2
          )
          context.fillStyle = palette.text
          context.fillText(text, point.x, point.y)
        }

        // These finite candidate lists bound the work for the small demo. Label
        // placement does not depend on a wall-clock deadline.
        for (const ring of component.rings) {
          if (ring.radius === 0) continue
          const radius = ring.radius * viewport.zoom
          const preferredAngle =
            ring.distance === 1 ? -Math.PI / 2 : -Math.PI / 4
          place(hopLabel(ring.distance), () =>
            ringSteps.map((step) => {
              const angle = preferredAngle + (step * Math.PI) / 12
              return {
                x: center.x + radius * Math.cos(angle),
                y: center.y + radius * Math.sin(angle)
              }
            })
          )
        }
        for (const { label, body } of nodes) {
          if (!label) continue
          place(label, (halfWidth, halfHeight) =>
            [4, 12, 20, 28].flatMap((gap) =>
              directions.map(([x, y]) => ({
                x: body.x + x * (body.halfWidth + halfWidth + gap),
                y: body.y + y * (body.halfHeight + halfHeight + gap)
              }))
            )
          )
        }
      }
    }
  ]
}
