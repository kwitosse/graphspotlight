// The layouts under test. Each entry takes a graph and returns
// { positions: Map<id, point>, routes?: Map<edge index, bends> }.
import { createGraph, createRandom, openGroups } from '../graphs.mjs'
import {
  createStore,
  layouts,
  positionsOf,
  routesOf,
  runLayout
} from './library.mjs'

const own = (create) => async (graph) => {
  const snapshot = createStore(graph).snapshot()
  const layout = create()
  return async (context) => {
    const result = await runLayout(layout, graph, snapshot, context)
    return { positions: positionsOf(result), routes: routesOf(result) }
  }
}

/** The same start for all libraries that need one. */
function startPositions(graph) {
  const random = createRandom(11)
  const side = Math.sqrt(graph.nodes.length) * 60
  return graph.nodes.map(() => ({ x: random() * side, y: random() * side }))
}

/**
 * ForceAtlas2 has no unit for lengths. Apps scale its result to the screen, so
 * this makes the mean edge as long as in the other layouts.
 */
function scaled(graph, positions) {
  let sum = 0
  for (const { source, target } of graph.edges) {
    const a = positions.get(source)
    const b = positions.get(target)
    sum += Math.hypot(b.x - a.x, b.y - a.y)
  }
  const factor = (160 * graph.edges.length) / sum
  return new Map(
    [...positions].map(([id, { x, y }]) => [
      id,
      { x: x * factor, y: y * factor }
    ])
  )
}

const layered = {
  graphspotlight: own(() => layouts.createHierarchicalLayout()),
  async dagre(graph) {
    const { graphlib, layout } = await import('@dagrejs/dagre')
    return () => {
      const g = new graphlib.Graph({ multigraph: true })
      g.setGraph({ rankdir: 'TB', nodesep: 50, ranksep: 80 })
      g.setDefaultEdgeLabel(() => ({}))
      for (const { id } of graph.nodes) g.setNode(id, { ...graph.size })
      graph.edges.forEach(({ source, target }, index) =>
        g.setEdge(source, target, {}, String(index))
      )
      layout(g)
      const positions = new Map(
        g.nodes().map((id) => [id, { x: g.node(id).x, y: g.node(id).y }])
      )
      const routes = new Map(
        g
          .edges()
          .map((edge) => [Number(edge.name), g.edge(edge).points.slice(1, -1)])
      )
      return { positions, routes }
    }
  },
  async elk(graph) {
    const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
    const elk = new ELK()
    const spacing = {
      'elk.spacing.nodeNode': '50',
      'elk.layered.spacing.nodeNodeBetweenLayers': '80'
    }
    const groups = openGroups(graph)
    const padding = graph.groupPadding
    const createNode = (id) => ({ id, ...graph.size })
    return async () => {
      const result = await elk.layout({
        id: 'root',
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': 'DOWN',
          'elk.edgeRouting': 'POLYLINE',
          ...(groups.size > 0
            ? {
                'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
                'org.eclipse.elk.json.edgeCoords': 'ROOT',
                'org.eclipse.elk.json.shapeCoords': 'ROOT'
              }
            : {}),
          ...spacing
        },
        children:
          groups.size > 0
            ? Array.from(groups, ([id, ids]) => ({
                id,
                layoutOptions: {
                  ...spacing,
                  'elk.padding': `[top=${padding},left=${padding},bottom=${padding},right=${padding}]`
                },
                children: ids.map(createNode)
              }))
            : graph.nodes.map(({ id }) => createNode(id)),
        edges: graph.edges.map(({ source, target }, index) => ({
          id: `e${index}`,
          sources: [source],
          targets: [target]
        }))
      })
      return {
        positions: new Map(
          result.children
            .flatMap((child) => child.children ?? child)
            .map(({ id, x, y }) => [
              id,
              { x: x + graph.size.width / 2, y: y + graph.size.height / 2 }
            ])
        ),
        routes: new Map(
          result.edges.map(({ id, sections }) => [
            Number(id.slice(1)),
            sections?.[0].bendPoints ?? []
          ])
        )
      }
    }
  },
  graphviz: graphviz('dot')
}

/** Layers with open groups, each with a box of its own. */
const grouped = {
  graphspotlight: layered.graphspotlight,
  'graphspotlight-orthogonal': own(() =>
    layouts.createHierarchicalLayout({ edgeRouting: 'orthogonal' })
  ),
  elk: layered.elk,
  graphviz: layered.graphviz
}

const force = {
  /** What a graph gets when the application chooses no layout. */
  graphspotlight: own(() => layouts.createInitialLayout()),
  'graphspotlight-compact': own(() =>
    layouts.createInitialLayout({ compactness: 1 })
  ),
  'graphspotlight-stress': own(() => layouts.createStressLayout()),
  'graphspotlight-force': own(() => layouts.createForceLayout()),
  'graphspotlight-force-atlas': own(() => layouts.createForceAtlasLayout()),
  async forceatlas2(graph) {
    const { default: Graph } = await import('graphology')
    const { default: forceAtlas2 } =
      await import('graphology-layout-forceatlas2')
    const data = new Graph({ multi: true, type: 'directed' })
    const start = startPositions(graph)
    graph.nodes.forEach(({ id }, index) =>
      data.addNode(id, { ...start[index], size: graph.size.width / 2 })
    )
    for (const { source, target } of graph.edges) data.addEdge(source, target)
    return () => {
      const result = forceAtlas2(data, {
        iterations: 300,
        settings: {
          ...forceAtlas2.inferSettings(data),
          barnesHutOptimize: graph.nodes.length > 500
        }
      })
      return { positions: scaled(graph, new Map(Object.entries(result))) }
    }
  },
  async 'd3-force'(graph) {
    const d3 = await import('d3-force')
    return () => {
      const nodes = graph.nodes.map(({ id }) => ({ id }))
      d3.forceSimulation(nodes)
        .stop()
        .force('charge', d3.forceManyBody().strength(-120))
        .force('x', d3.forceX().strength(0.05))
        .force('y', d3.forceY().strength(0.05))
        .force('collide', d3.forceCollide(graph.size.width / 2 + 4))
        .force(
          'link',
          d3
            .forceLink(graph.edges.map((edge) => ({ ...edge })))
            .id(({ id }) => id)
            .distance(80)
        )
        .tick(300)
      return { positions: new Map(nodes.map(({ id, x, y }) => [id, { x, y }])) }
    }
  },
  cytoscape: cytoscape({ name: 'cose', randomize: false }),
  fcose: cytoscape({ name: 'fcose' }),
  /** Takes the wanted length of an edge, as `neato` and `sfdp` do. */
  async 'elk-stress'(graph) {
    return elkWithoutLayers(graph, {
      'elk.algorithm': 'stress',
      'elk.stress.desiredEdgeLength': '160'
    })
  },
  graphviz: graphviz('neato'),
  'graphviz-sfdp': graphviz('sfdp'),
  async g6(graph) {
    const { ForceAtlas2Layout } = await import('@antv/layout')
    const start = startPositions(graph)
    return async () => {
      const layout = new ForceAtlas2Layout({
        kr: 20
      })
      await layout.execute({
        nodes: graph.nodes.map(({ id }, index) => ({ id, ...start[index] })),
        edges: graph.edges.map(({ source, target }, index) => ({
          id: `e${index}`,
          source,
          target
        }))
      })
      const positions = new Map()
      layout.forEachNode(({ id, x, y }) => positions.set(String(id), { x, y }))
      return { positions: scaled(graph, positions) }
    }
  }
}

/** One of the layouts of Cytoscape.js. fCoSE makes its own start. */
function cytoscape(options) {
  return async (graph) => {
    const [{ default: create }, { default: fcose }] = await Promise.all([
      import('cytoscape'),
      import('cytoscape-fcose')
    ])
    create.use(fcose)
    const start = startPositions(graph)
    return () => {
      const cy = create({
        headless: true,
        styleEnabled: true,
        elements: [
          ...graph.nodes.map(({ id }, index) => ({
            data: { id },
            position: { ...start[index] }
          })),
          ...graph.edges.map(({ source, target }, index) => ({
            data: { id: `e${index}`, source, target }
          }))
        ],
        style: [{ selector: 'node', style: { ...graph.size } }]
      })
      cy.layout({ animate: false, fit: false, ...options }).run()
      const positions = new Map(
        cy.nodes().map((node) => [node.id(), { ...node.position() }])
      )
      cy.destroy()
      return { positions }
    }
  }
}

/** ELK with straight edges, so only the places of the nodes count. */
async function elkWithoutLayers(graph, layoutOptions) {
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const elk = new ELK()
  return async () => {
    const result = await elk.layout({
      id: 'root',
      layoutOptions,
      children: graph.nodes.map(({ id }) => ({ id, ...graph.size })),
      edges: graph.edges.map(({ source, target }, index) => ({
        id: `e${index}`,
        sources: [source],
        targets: [target]
      }))
    })
    return {
      positions: new Map(
        result.children.map(({ id, x, y }) => [
          id,
          { x: x + graph.size.width / 2, y: y + graph.size.height / 2 }
        ])
      )
    }
  }
}

/** Graphviz as WebAssembly, with sizes in inches and the y axis turned. */
function graphviz(engine) {
  return async (graph) => {
    const { instance } = await import('@viz-js/viz')
    const viz = await instance()
    const { width, height } = graph.size
    const input = {
      directed: true,
      graphAttributes: {
        nodesep: 50 / 72,
        ranksep: 80 / 72,
        splines: engine === 'dot' ? 'polyline' : 'line',
        // The WebAssembly build lacks the triangulation to remove overlaps.
        ...(engine === 'neato' ? { overlap: true } : {}),
        ...(engine === 'sfdp' ? { overlap: 'prism', K: 160 / 72 } : {})
      },
      nodeAttributes: {
        shape: 'box',
        fixedsize: true,
        label: '',
        width: width / 72,
        height: height / 72
      },
      edgeAttributes: {
        arrowhead: 'none',
        ...(engine === 'neato' ? { len: 160 / 72 } : {})
      },
      nodes: graph.nodes.map(({ id }) => ({ name: id })),
      subgraphs: Array.from(openGroups(graph), ([id, ids]) => ({
        name: `cluster_${id}`,
        graphAttributes: { margin: graph.groupPadding },
        nodes: ids.map((name) => ({ name }))
      })),
      edges: graph.edges.map(({ source, target }) => ({
        tail: source,
        head: target
      }))
    }
    const edgeIndex = new Map(
      graph.edges.map(({ source, target }, index) => [
        `${source} ${target}`,
        index
      ])
    )
    const point = (text) => {
      const [x, y] = text.split(',').map(Number)
      return { x, y: -y }
    }
    return () => {
      const { status, output, errors } = viz.render(input, {
        engine,
        format: 'json'
      })
      if (status !== 'success') throw new Error(JSON.stringify(errors))
      const { objects, edges } = JSON.parse(output)
      return {
        positions: new Map(
          objects.flatMap(({ name, pos }) => (pos ? [[name, point(pos)]] : []))
        ),
        routes: new Map(
          engine === 'dot'
            ? edges.map(({ tail, head, pos }) => [
                // Graphviz orders its edges by node, not by input.
                edgeIndex.get(`${objects[tail].name} ${objects[head].name}`),
                // A polyline comes as a Bézier with doubled control points.
                pos
                  .split(' ')
                  .filter((_, index) => index > 0 && index % 3 === 0)
                  .slice(0, -1)
                  .map(point)
              ])
            : []
        )
      }
    }
  }
}

const tree = {
  graphspotlight: own(() => layouts.createTreeLayout()),
  dagre: layered.dagre,
  elk: (graph) =>
    elkWithoutLayers(graph, {
      'elk.algorithm': 'mrtree',
      'elk.direction': 'DOWN'
    })
}

export const families = { layered, grouped, force, tree }

export const prepareLayout = (family, library, graphName) => {
  const graph = createGraph(graphName)
  return families[family][library](graph).then((run) => ({ graph, run }))
}
