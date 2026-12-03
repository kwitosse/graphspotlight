import {
  getTraversalPath,
  traverseNeighborhood
} from '@graphspotlight/analytics'
import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import { createRadialLayout } from '@graphspotlight/layouts'
import type { CanvasGraphLayer } from '@graphspotlight/renderer'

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

export function createHopRingLayer(
  readComponent: () => ReturnType<typeof createHopView>['component'],
  colors: () => { line: string; text: string; background: string }
): CanvasGraphLayer {
  return {
    id: 'hop-rings',
    type: 'canvas',
    order: 'background',
    draw(context, { worldToScreen, viewport }) {
      const component = readComponent()
      const center = worldToScreen(component.center)
      const palette = colors()
      context.lineWidth = 1
      context.font = '600 12px system-ui, sans-serif'
      context.textAlign = 'center'
      context.textBaseline = 'middle'

      for (const ring of component.rings) {
        const radius = ring.radius * viewport.zoom
        // The start is a diamond at the center. Its 0-hop label is in the legend.
        if (radius === 0) continue
        const label = hopLabel(ring.distance)
        // Keep the inner label above the start and the others away from the route.
        const labelAngle = ring.distance === 1 ? -Math.PI / 2 : -Math.PI / 4
        const labelX = center.x + radius * Math.cos(labelAngle)
        const labelY = center.y + radius * Math.sin(labelAngle)
        context.strokeStyle = palette.line
        context.setLineDash(ring.unreachable ? [5, 5] : [])
        context.beginPath()
        context.arc(center.x, center.y, radius, 0, Math.PI * 2)
        context.stroke()
        const width = context.measureText(label).width + 10
        context.fillStyle = palette.background
        context.fillRect(labelX - width / 2, labelY - 8, width, 16)
        context.fillStyle = palette.text
        context.fillText(label, labelX, labelY)
      }
    }
  }
}
