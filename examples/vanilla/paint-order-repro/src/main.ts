import {
  parseRawGraphJson,
  serializeRawGraph,
  snapshotToRawGraph,
  type RawGraph
} from '@graphspotlight/core'
import { createEditHistory } from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, exportGraphSvg } from '@graphspotlight/renderer'
import { RankedCanvasRenderer, rankKey } from './order.js'

const lowerNode = '#c12e48'
const upperNode = '#1467bd'
const lowerEdge = '#b26800'
const upperEdge = '#008263'
const fixture: RawGraph = {
  nodes: [
    {
      id: 'node-back',
      position: { x: -8, y: -65 },
      attributes: { 'graphora:style': { fill: lowerNode } }
    },
    {
      id: 'node-front',
      position: { x: 8, y: -65 },
      attributes: { 'graphora:style': { fill: upperNode } }
    },
    { id: 'a', position: { x: -155, y: 42 } },
    { id: 'b', position: { x: 155, y: 42 } },
    { id: 'c', position: { x: -155, y: 42 } },
    { id: 'd', position: { x: 155, y: 42 } }
  ],
  edges: [
    {
      id: 'edge-back',
      source: 'a',
      target: 'b',
      directed: false,
      attributes: {
        'graphora:style': { stroke: lowerEdge, strokeWidth: 12, opacity: 1 }
      }
    },
    {
      id: 'edge-front',
      source: 'c',
      target: 'd',
      directed: false,
      attributes: {
        'graphora:style': { stroke: upperEdge, strokeWidth: 12, opacity: 1 }
      }
    }
  ]
}
const host = document.querySelector<HTMLElement>('#graph')!
const status = document.querySelector('#result')!
const nodePoint = { x: 200, y: 85 }
const edgePoint = { x: 200, y: 192 }

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function open(graph: RawGraph, ranked: boolean) {
  const options = { pixelRatio: () => 1 }
  const renderer = ranked
    ? new RankedCanvasRenderer(options)
    : new CanvasGraphRenderer(options)
  const engine = createGraphEngine({
    graph,
    renderer,
    theme: { node: { radius: 26 } }
  })
  engine.mount(host)
  engine.resize({ width: 400, height: 300 })
  return { engine, renderer }
}

function probe({ engine, renderer }: ReturnType<typeof open>) {
  const node = engine.pick(nodePoint)
  const edge = engine.pick(edgePoint)
  check(node?.type === 'node' && edge?.type === 'edge', 'Missing overlap hits')
  engine.render()
  const canvas = host.querySelector('canvas')!
  const context = canvas.getContext('2d')!
  const pixel = ({ x, y }: typeof nodePoint) =>
    '#' +
    Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join('')
  const { svg } = exportGraphSvg(renderer)
  const lastPainted = (a: string, b: string) => {
    const from = svg.lastIndexOf(a)
    const to = svg.lastIndexOf(b)
    check(from !== -1 && to !== -1, 'SVG is missing paint colors')
    return from > to ? a : b
  }
  return {
    node: node.nodeId,
    edge: edge.edgeId,
    nodePixel: pixel(nodePoint),
    edgePixel: pixel(edgePoint),
    nodeSvg: lastPainted(lowerNode, upperNode),
    edgeSvg: lastPainted(lowerEdge, upperEdge),
    svg
  }
}

function assertOrder(result: ReturnType<typeof probe>, promoted: boolean) {
  check(
    result.node === (promoted ? 'node-back' : 'node-front') &&
      result.edge === (promoted ? 'edge-back' : 'edge-front') &&
      result.nodePixel === (promoted ? lowerNode : upperNode) &&
      result.edgePixel === (promoted ? lowerEdge : upperEdge) &&
      result.nodeSvg === result.nodePixel &&
      result.edgeSvg === result.edgePixel,
    'Paint, pick and SVG disagree: ' +
      JSON.stringify({ ...result, svg: undefined })
  )
}

function run() {
  const ordinary = open(fixture, false)
  const baseline = probe(ordinary)
  assertOrder(baseline, false)
  ordinary.engine.destroy()

  const live = open(fixture, true)
  const { engine } = live
  const history = createEditHistory(engine.store)
  const events: string[] = []
  const unlisten = engine.onAny(({ type }) => events.push(type))
  const json = () => serializeRawGraph(snapshotToRawGraph(engine.snapshot()))
  const before = json()
  const nodeIndexes = engine.snapshot().nodes.map(({ index }) => index)
  const edgeIndexes = engine.snapshot().edges.map(({ index }) => index)
  const savedReferences = [
    engine.store.getNode('node-front'),
    engine.store.getEdge('edge-front')
  ]
  const editOperations = [
    {
      type: 'update-node-attributes',
      id: 'node-back',
      attributes: { [rankKey]: 1 }
    },
    {
      type: 'update-edge-attributes',
      id: 'edge-back',
      attributes: { [rankKey]: 1 }
    }
  ] as const
  let saved: string
  let promoted: ReturnType<typeof probe>
  try {
    check(
      probe(live).svg === baseline.svg,
      'Neutral render differs from ordinary Canvas'
    )
    check(history.apply('Bring forward', editOperations).ok, 'Apply failed')
    promoted = probe(live)
    assertOrder(promoted, true)
    saved = json()
    const { nodes, edges } = parseRawGraphJson(saved)
    check(
      nodes[0].id === 'node-back' && nodes[0].attributes?.[rankKey] === 1,
      'JSON lost node rank'
    )
    check(
      edges?.[0].id === 'edge-back' && edges[0].attributes?.[rankKey] === 1,
      'JSON lost edge rank'
    )
    check(
      history.undo().ok && json() === before,
      'Undo lost the exact original JSON'
    )
    check(
      probe(live).svg === baseline.svg,
      'Undo differs from the original SVG'
    )
    check(
      history.redo().ok && json() === saved,
      'Redo lost the exact edited JSON'
    )
    assertOrder(probe(live), true)
    check(
      JSON.stringify(engine.snapshot().nodes.map(({ index }) => index)) ===
        JSON.stringify(nodeIndexes) &&
        JSON.stringify(engine.snapshot().edges.map(({ index }) => index)) ===
          JSON.stringify(edgeIndexes) &&
        engine.store.getNode('node-front') === savedReferences[0] &&
        engine.store.getEdge('edge-front') === savedReferences[1],
      'A paint edit changed source order or unrelated records'
    )
    check(
      events.filter((type) => type === 'graph:batch-applied').length === 3 &&
        !events.some((type) =>
          [
            'node:added',
            'node:removed',
            'edge:added',
            'edge:removed',
            'graph:loaded',
            'graph:cleared'
          ].includes(type)
        ),
      'A paint edit rebuilt graph identities'
    )
  } finally {
    unlisten()
    history.dispose()
    engine.destroy()
  }

  const restored = open(parseRawGraphJson(saved), true)
  try {
    const reopened = probe(restored)
    assertOrder(reopened, true)
    check(
      reopened.svg === promoted.svg,
      'Reopened SVG differs from the edited SVG'
    )
    return {
      baseline: { ...baseline, svg: undefined },
      promoted: { ...promoted, svg: undefined },
      reopened: { ...reopened, svg: undefined },
      events,
      undoRestoredOriginal: true,
      redoRestoredEdit: true,
      sourceOrderUnchanged: true
    }
  } finally {
    restored.engine.destroy()
  }
}

status.textContent = JSON.stringify(run(), null, 2)
