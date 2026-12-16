// Isolate the two parallel links in the Waterpipe demo, with both sliders adjusted.
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  createWaterpipeEdgeVisual
} from '@graphspotlight/renderer'
import {
  mapPalette,
  serviceBackdrop
} from '../examples/gallery/src/commerce-map.js'
import { addServiceMarks } from '../examples/shared/quick-start.js'
import { productMode } from '../examples/shared/product-paint.js'

const host = document.querySelector<HTMLElement>('#network')!
const width = host.clientWidth
const height = host.clientHeight
const compact = width < 400
const paint = mapPalette()
const dark = productMode() === 'dark'
const links = [
  { id: 'primary', name: 'Primary', utilization: 20, side: -1 },
  { id: 'secondary', name: 'Secondary', utilization: 85, side: 1 }
]
const loadColor = (percent: number) =>
  percent >= 80 ? (dark ? '#ffbc73' : '#aa490b') : dark ? '#55ddc5' : '#007867'

const renderer = new CanvasGraphRenderer<unknown, { utilization: number }>({
  labels: { mode: 'all', nodeGap: compact ? 26 : 42 },
  visuals: {
    edge: createWaterpipeEdgeVisual({
      utilization: 'utilization',
      width: compact ? 14 : 17,
      trackColor: dark ? '#24324b' : '#e6ecf8',
      fillColor: (_, percent) => loadColor(percent)
    })
  }
})
renderer.addLayer(serviceBackdrop())
addServiceMarks(renderer)
const inset = compact ? 45 : 75
const engine = createGraphEngine({
  renderer,
  graph: {
    nodes: [
      { id: 'core', label: 'Core', position: { x: inset, y: height / 2 } },
      {
        id: 'access',
        label: 'Access',
        position: { x: width - inset, y: height / 2 }
      }
    ],
    edges: links.map(({ id, utilization }) => ({
      id,
      source: 'core',
      target: 'access',
      directed: true,
      data: { utilization }
    }))
  },
  viewport: createViewport({
    width,
    height,
    center: { x: width / 2, y: height / 2 }
  }),
  theme: {
    backgroundColor: paint.page,
    node: {
      radius: compact ? 17 : 23,
      fill: '#3455ef',
      stroke: paint.outline,
      strokeWidth: 2.5
    },
    edge: { stroke: dark ? '#52627e' : '#bdcbe2' },
    label: { fill: paint.text, fontSize: compact ? 13 : 16, fontWeight: '600' }
  },
  additionalLabels: links.map(({ id, name, utilization, side }) => ({
    id: id + '-load',
    ownerType: 'edge',
    ownerId: id,
    text: name + '  ·  ' + utilization + '%',
    screenOffset: { x: 0, y: side * (compact ? 24 : 31) },
    style: {
      fill: loadColor(utilization),
      fontSize: compact ? 14 : 19,
      fontWeight: '700'
    }
  }))
})
// Route both pipes at the same scale so the fill widths can be read side by side.
const lane = compact ? 27 : 43
engine.setLayoutGeometry(engine.createLayoutGeometry())
engine.applyLayoutResult({
  positions: [],
  bounds: engine.snapshot().bounds,
  provenance: engine.getLayoutGeometry()!.provenance,
  edgeRoutes: {
    mode: 'replace',
    items: links.map(({ id, side }) => ({
      id,
      key: id,
      kind: 'polyline',
      points: [
        { x: inset, y: height / 2 },
        { x: inset + lane * 1.5, y: height / 2 + side * lane },
        { x: width - inset - lane * 1.5, y: height / 2 + side * lane },
        { x: width - inset, y: height / 2 }
      ]
    }))
  }
})
engine.onLifecycle('render:after', () => {
  host.dataset.ready = 'true'
})
engine.mount(host)
