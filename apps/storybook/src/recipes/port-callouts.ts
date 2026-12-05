import { createPortAnchorResolver } from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  type CanvasGraphLayer,
  type GraphItemAnchorResult,
  type GraphLayerContext,
  type GraphSvgPrimitive,
  type HtmlGraphLayer
} from '@graphspotlight/renderer'

const edgeId = 'handoff'
export const portCalloutCaption = 'LAN <handoff>'
const fontSize = 14
const fontFamily = 'sans-serif'
const labelFill = '#e7e2fb'
const labelInk = '#2f2163'
const leaderInk = '#7656ae'

function calloutLayer(textWidth: number): CanvasGraphLayer {
  function geometry(layer: GraphLayerContext) {
    const edge = layer.snapshot.edges.find(({ id }) => id === edgeId)
    if (!edge?.targetAnchor || !edge.style.visible || edge.style.opacity <= 0)
      return undefined
    const port = layer.worldToScreen(edge.targetAnchor)
    const { width, height } = layer.viewport
    const inset = 12
    const box = {
      x: width - textWidth - 20 - inset,
      y: inset,
      width: textWidth + 20,
      height: 28
    }
    const knee = box.y + box.height + 12
    if (
      box.x < inset ||
      port.x < 0 ||
      port.x > width ||
      port.y <= knee ||
      port.y > height
    )
      return undefined
    const text = { x: box.x + box.width / 2, y: box.y + 19 }
    const leader = [
      [port.x, port.y],
      [port.x, knee],
      [text.x, knee],
      [text.x, box.y + box.height]
    ] as const
    return { box, text, leader }
  }
  return {
    id: 'port-callout',
    type: 'canvas',
    order: 'overlay',
    coordinates: 'screen',
    draw(context, layer) {
      const layout = geometry(layer)
      if (!layout) return
      const { box, text, leader } = layout
      context.strokeStyle = leaderInk
      context.lineWidth = 2
      context.lineJoin = 'round'
      context.beginPath()
      context.moveTo(...leader[0])
      for (const point of leader.slice(1)) context.lineTo(...point)
      context.stroke()
      context.fillStyle = labelFill
      context.fillRect(box.x, box.y, box.width, box.height)
      context.fillStyle = labelInk
      context.font = `${fontSize}px ${fontFamily}`
      context.textAlign = 'center'
      context.textBaseline = 'alphabetic'
      context.fillText(portCalloutCaption, text.x, text.y)
    },
    svg(layer): readonly GraphSvgPrimitive[] {
      const layout = geometry(layer)
      if (!layout) return []
      const { box, text, leader } = layout
      return [
        {
          type: 'polyline',
          points: leader,
          fill: 'none',
          stroke: leaderInk,
          strokeWidth: 2,
          strokeLineJoin: 'round'
        },
        { type: 'rect', ...box, fill: labelFill },
        {
          type: 'text',
          ...text,
          text: portCalloutCaption,
          textAnchor: 'middle',
          fontSize,
          fontFamily,
          fill: labelInk
        }
      ]
    }
  }
}

export interface PortCalloutReadout {
  readonly anchor: GraphItemAnchorResult
  readonly zoom: number
  readonly pick: string
}

export function mountPortCallouts(
  host: HTMLElement,
  publish: (readout: PortCalloutReadout) => void
) {
  const context = host.ownerDocument.createElement('canvas').getContext('2d')
  if (!context) throw new Error('Canvas 2D text measurement is unavailable.')
  context.font = `${fontSize}px ${fontFamily}`
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    edgeAnchors: createPortAnchorResolver(),
    graph: {
      nodes: [
        {
          id: 'gateway',
          label: 'Gateway',
          position: { x: -76, y: 12 },
          attributes: {
            ports: [{ id: 'lan-out', side: 'right', direction: 'out' }]
          }
        },
        {
          id: 'switch',
          label: 'Switch',
          position: { x: 76, y: 12 },
          attributes: {
            ports: [{ id: 'lan-in', side: 'left', direction: 'in' }]
          }
        }
      ],
      edges: [
        {
          id: edgeId,
          source: 'gateway',
          target: 'switch',
          directed: true,
          attributes: { sourcePort: 'lan-out', targetPort: 'lan-in' }
        }
      ]
    },
    theme: {
      backgroundColor: '#f5f7fc',
      node: { shape: 'square', radius: 29, fill: '#d9e8f6', stroke: '#496582' },
      edge: {
        stroke: '#5140a6',
        strokeWidth: 2,
        startMarker: { shape: 'circle', size: 18 },
        endMarker: { shape: 'triangle', size: 24 }
      }
    }
  })
  renderer.addLayer(
    calloutLayer(Math.ceil(context.measureText(portCalloutCaption).width))
  )
  const hostNote: HtmlGraphLayer = {
    id: 'host-note',
    type: 'html',
    input: 'pass-through',
    mount(root) {
      root.style.right = '0'
      root.style.bottom = '0'
      const note = root.ownerDocument.createElement('strong')
      note.textContent = 'Live HTML only'
      Object.assign(note.style, {
        position: 'absolute',
        insetInlineStart: '12px',
        insetBlockEnd: '12px',
        font: '12px sans-serif',
        whiteSpace: 'nowrap',
        color: '#294565'
      })
      root.append(note)
    }
  }
  renderer.addLayer(hostNote)

  let pick = 'Choose a marker or edge'
  function report() {
    const viewport = engine.getViewport()
    // Item anchors describe the completed native paint, not this layer's bounds.
    const anchor = renderer.getItemAnchorResult(
      { type: 'edge', id: edgeId },
      undefined,
      viewport
    )
    publish({ anchor, zoom: viewport.zoom, pick })
  }
  engine.mount(host)
  const observe = engine.onLifecycle('render:after', report)
  const detach = attachGraphInput(host, engine, renderer, {
    policy: { drag: false, touchOwnership: 'page' },
    onClick(hit) {
      pick =
        hit?.type === 'edge'
          ? 'Edge ' + String(hit.edgeId)
          : hit?.type === 'node'
            ? 'Node ' + String(hit.nodeId)
            : 'Canvas background'
      report()
    }
  })
  engine.render()

  return {
    setZoom(zoom: 1 | 1.25) {
      engine.setViewport({ zoom })
    },
    captureViewport() {
      engine.render()
      return {
        image: renderer.exportImage({ scope: 'viewport', pixelRatio: 2 }),
        svg: renderer.exportSvg({
          scope: 'viewport',
          unsupportedVisuals: 'error'
        })
      }
    },
    inspectGraphCrop() {
      engine.render()
      const withLayers = renderer.exportSvg({ scope: 'graph', padding: 12 })
      const svg = renderer.exportSvg({
        scope: 'graph',
        padding: 12,
        layers: 'none'
      })
      return { svg, unboundedLayerIds: withLayers.unboundedLayerIds }
    },
    destroy() {
      detach()
      observe()
      engine.destroy()
    }
  }
}
