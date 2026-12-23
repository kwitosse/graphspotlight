import {
  CanvasGraphRenderer,
  createWaterpipeEdgeVisual,
  type InteractionStyleInput,
  type RenderThemeInput
} from '@graphspotlight/renderer'
import { kindStyle } from './kinds'
import type { RelationData } from './neo4j/toGraph'
import type { ViewNodeData } from './visibleGraph'

export const NODE_RADIUS = 22
const FONT = '"Inter Variable", system-ui, sans-serif'

export const lightTheme: RenderThemeInput = {
  backgroundColor: '#f8faff',
  node: { radius: NODE_RADIUS, stroke: '#ffffff', strokeWidth: 2 },
  edge: { stroke: '#8a97b1', strokeWidth: 1.5, arrow: { end: true, size: 8 } },
  label: {
    visible: true,
    fill: '#101932',
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '600',
    maxWidth: 130,
    maxLines: 2
  }
}

export const darkTheme: RenderThemeInput = {
  ...lightTheme,
  backgroundColor: '#10182b',
  node: { ...lightTheme.node, stroke: '#d5e1ff' },
  edge: { ...lightTheme.edge, stroke: '#7685a3' },
  label: { ...lightTheme.label, fill: '#f1f5fb' }
}

export const lightInteraction = interactionFor({
  outline: '#ffffff',
  ink: '#101932',
  quietInk: '#66728c',
  edge: '#52607a',
  accent: '#324fe5'
})
export const darkInteraction = interactionFor({
  outline: '#d5e1ff',
  ink: '#f1f5fb',
  quietInk: '#93a0b8',
  edge: '#b6c1d2',
  accent: '#9bb2ff'
})

function interactionFor(colors: {
  outline: string
  ink: string
  quietInk: string
  edge: string
  accent: string
}): InteractionStyleInput {
  const { outline, ink, quietInk, edge, accent } = colors
  return {
    // Dimmed items stay readable: they are context, not disabled.
    dimmed: {
      node: { opacity: 0.4 },
      edge: { opacity: 0.3 },
      label: { fill: quietInk }
    },
    highlight: {
      node: { stroke: outline, strokeWidth: 2 },
      edge: { stroke: edge, strokeWidth: 2 },
      label: { fill: ink, fontWeight: '600' }
    },
    hover: {
      node: { stroke: accent, strokeWidth: 2 },
      edge: { strokeWidth: 3 }
    },
    selection: {
      node: { stroke: accent, strokeWidth: 4 },
      edge: { stroke: accent, strokeWidth: 3 }
    }
  }
}

/** Draws relationships with a utilization as pipes that fill up across their width. */
export function utilizationPipes(path: ReadonlySet<string>, dark: boolean) {
  return createWaterpipeEdgeVisual<ViewNodeData, RelationData>({
    utilization: 'utilization',
    width: 18,
    widthUnit: 'world',
    // The fill grows from the middle to both walls. Full width means 100 %.
    fillDirection: 'center',
    trackColor: dark ? '#34445f' : '#cbd4e5',
    fillColor: (_edge, percent) =>
      percent >= 90
        ? dark
          ? '#ffbd62'
          : '#d98200'
        : dark
          ? '#b9c8e6'
          : '#24365e',
    // null keeps the normal line. A found path needs it for its moving dots.
    override: ({ id, data }) =>
      data?.utilization === undefined || path.has(String(id)) ? null : undefined
  })
}

const icons = new Map<string, Path2D | undefined>()

/** The standard Canvas renderer plus an icon and a "+3" badge on each node. */
export function createKnowledgeRenderer() {
  const renderer = new CanvasGraphRenderer<ViewNodeData, RelationData>({
    labels: {
      mode: 'placement',
      minZoom: 0.45,
      edgeMinZoom: 0.6,
      edgeLabelPlacement: 'on-path',
      collisionPadding: 2,
      maxPlacementMs: 40
    }
  })
  renderer.addLayer({
    id: 'kind-icons',
    type: 'canvas',
    coordinates: 'world',
    order: 'decoration',
    draw(context, { snapshot, viewport }) {
      if (NODE_RADIUS * viewport.zoom < 8) return
      for (const node of snapshot.nodes) {
        if (!node.data) continue
        context.save()
        context.globalAlpha = node.style.opacity
        context.translate(node.position.x, node.position.y)
        context.scale(node.radius / NODE_RADIUS, node.radius / NODE_RADIUS)
        drawIcon(context, node.data.kind)
        if (node.data.missing > 0) drawBadge(context, node.data.missing)
        context.restore()
      }
    }
  })
  return renderer
}

function drawIcon(context: CanvasRenderingContext2D, kind: string) {
  const { icon, initials } = kindStyle(kind)
  if (!icon) {
    drawText(context, initials, 0, 0, '600 15px')
    return
  }
  let path = icons.get(kind)
  if (!path) icons.set(kind, (path = new Path2D(icon)))
  context.save()
  context.translate(-12, -12)
  context.strokeStyle = '#ffffff'
  context.lineWidth = 1.8
  context.lineCap = context.lineJoin = 'round'
  context.stroke(path)
  context.restore()
}

function drawBadge(context: CanvasRenderingContext2D, missing: number) {
  const text = `+${missing}`
  const width = 10 + text.length * 6
  context.fillStyle = '#101932'
  context.strokeStyle = '#ffffff'
  context.lineWidth = 1.5
  context.beginPath()
  context.roundRect(17 - width / 2, -25, width, 16, 8)
  context.fill()
  context.stroke()
  drawText(context, text, 17, -16.5, '700 10px')
}

function drawText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string
) {
  context.fillStyle = '#ffffff'
  context.font = `${font} ${FONT}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, x, y)
}
