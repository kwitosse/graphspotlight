// A small, synthetic network rendered with the same public Canvas API as a consumer.
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  createWaterpipeEdgeVisual
} from '@graphspotlight/renderer'

const devices = [
  {
    id: 'wan',
    label: 'WAN',
    x: 38,
    y: 100,
    symbol:
      'M-10 0H10M0 -10C-6 -6 -6 6 0 10C6 6 6 -6 0 -10ZM10 0A10 10 0 1 1 -10 0A10 10 0 1 1 10 0'
  },
  {
    id: 'core',
    label: 'Core',
    x: 176,
    y: 100,
    symbol: 'M-10 0H-4L2 -6H10M-4 0L2 6H10'
  },
  {
    id: 'office',
    label: 'Office',
    x: 343,
    y: 39,
    symbol: 'M-7 9V-9H7V9ZM-3 -5H-1M2 -5H4M-3 -1H-1M2 -1H4M-2 9V5H2V9'
  },
  {
    id: 'lab',
    label: 'Lab',
    x: 343,
    y: 165,
    symbol: 'M-4 -9H4M-2 -9V-2L-8 8Q-8 9 -6 9H6Q8 9 8 8L2 -2V-9M-5 4H5'
  }
]
const links = [
  { source: 'wan', target: 'core', utilization: 55, dy: -29 },
  { source: 'core', target: 'office', utilization: 20, dy: -29 },
  { source: 'core', target: 'lab', utilization: 85, dy: 29 }
]
const edges = links.map(({ source, target, utilization }) => ({
  id: source + '-' + target,
  source,
  target,
  directed: true,
  data: { utilization }
}))
const host = document.querySelector<HTMLElement>('#network')!
const renderer = new CanvasGraphRenderer<unknown, { utilization: number }>({
  labels: { mode: 'all', nodeGap: 5 },
  visuals: {
    edge: createWaterpipeEdgeVisual({
      utilization: 'utilization',
      width: 17,
      trackColor: '#f6f5ef',
      fillColor: '#147663'
    })
  }
})
const symbols = new Map(
  devices.map(({ id, symbol }) => [id, new Path2D(symbol)])
)
renderer.addLayer({
  id: 'device-symbols',
  type: 'canvas',
  coordinates: 'world',
  order: 'decoration',
  draw(context, { snapshot }) {
    for (const node of snapshot.nodes) {
      const symbol = symbols.get(String(node.id))
      if (!symbol) continue
      context.save()
      context.translate(node.position.x, node.position.y)
      context.strokeStyle = '#fff'
      context.lineWidth = 1.8
      context.lineCap = context.lineJoin = 'round'
      context.stroke(symbol)
      context.restore()
    }
  }
})
const width = host.clientWidth
const height = host.clientHeight
const engine = createGraphEngine({
  renderer,
  graph: {
    nodes: devices.map(({ id, label, x, y }) => ({
      id,
      label,
      position: { x, y }
    })),
    edges
  },
  viewport: createViewport({
    width,
    height,
    center: { x: width / 2, y: height / 2 }
  }),
  theme: {
    backgroundColor: '#f6f5ef',
    node: { radius: 17, fill: '#297668', stroke: '#155e52', strokeWidth: 2 },
    edge: { stroke: '#72877c' },
    label: { fill: '#203832', fontSize: 17, fontWeight: '600' }
  },
  interactionStyles: {
    selection: { edge: { stroke: '#954824' }, label: { fill: '#80401f' } }
  },
  additionalLabels: edges.map((edge, index) => ({
    id: edge.id + '-load',
    ownerType: 'edge',
    ownerId: edge.id,
    text: edge.data.utilization + '%',
    screenOffset: { x: 0, y: links[index].dy },
    style: { fontSize: 17, fontWeight: '700' }
  }))
})
engine.setInteractionState({ selectedEdgeIds: ['wan-core'] })
engine.onLifecycle('render:after', () => {
  host.dataset.ready = 'true'
})
engine.mount(host)
