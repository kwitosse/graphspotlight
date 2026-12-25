import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  createElkLayout,
  type ElkCommonLayoutOptions,
  type ElkJsonEdge,
  type ElkJsonNode,
  type ElkLayoutEngine,
  type ElkLayoutOptionValue,
  type ElkLayoutOptionValues,
  type ElkLayoutRequirements,
  type ElkPortPlace,
  type ElkPortPlaces,
  type ElkPortResolver
} from '@graphspotlight/layout-elk'

const graph = createGraphStore({
  nodes: [{ id: 'source' }, { id: 'check' }, { id: 'store' }],
  edges: [
    { id: 'read', source: 'source', target: 'check', directed: true },
    { id: 'write', source: 'check', target: 'store', directed: true }
  ]
}).snapshot()
const boxes = graph.nodes.map(() => ({ width: 80, height: 40 }))
/** Answers with the request, so that a test can read what ELK would get. */
const elk: ElkLayoutEngine = { layout: async (request) => request }

describe('ELK layout request', () => {
  it('sends ELK options for the graph, one node and one edge', () => {
    const straightness: ElkLayoutOptionValue = 10
    const common: ElkCommonLayoutOptions = {
      'elk.aspectRatio': 1.6,
      'elk.layered.wrapping.strategy': 'MULTI_EDGE',
      'elk.layered.considerModelOrder.strategy': 'PREFER_EDGES',
      'elk.layered.layering.strategy': 'LONGEST_PATH',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.thoroughness': 12,
      'elk.layered.mergeEdges': true,
      'elk.separateConnectedComponents': false,
      'elk.spacing.componentComponent': 60
    }
    const layoutOptions: ElkLayoutOptionValues = {
      ...common,
      'elk.layered.feedbackEdges': true
    }
    const layout = createElkLayout({
      elk,
      layoutOptions,
      nodeLayoutOptions: (id) =>
        id === 'store'
          ? { 'elk.layered.layering.layerConstraint': 'LAST' }
          : undefined,
      edgeLayoutOptions: (id) =>
        id === 'write'
          ? { 'elk.layered.priority.straightness': straightness }
          : undefined
    })
    const request = layout.createElkGraph(graph, boxes)
    expect(request.layoutOptions).toMatchObject(
      Object.fromEntries(
        Object.entries(layoutOptions).map(([id, value]) => [id, String(value)])
      )
    )
    expect(request.children!.map((node) => node.layoutOptions)).toEqual([
      undefined,
      undefined,
      { 'elk.layered.layering.layerConstraint': 'LAST' }
    ])
    const write: ElkJsonEdge = request.edges![1]
    expect(write.layoutOptions).toEqual({
      'elk.layered.priority.straightness': '10'
    })
  })

  it('names a port at an exact place for each fixed end', () => {
    const upper: ElkPortPlace = { side: 'right', offset: 0.25 }
    const places: Readonly<Record<string, ElkPortPlaces>> = {
      read: { source: upper, target: 'top' }
    }
    const ports: ElkPortResolver = (id) => places[id]
    const request = createElkLayout({
      elk,
      ports,
      direction: 'LR'
    }).createElkGraph(graph, boxes)
    expect(request.children).toMatchObject([
      {
        layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
        ports: [{ x: 80, y: 10, layoutOptions: { 'elk.port.side': 'EAST' } }]
      },
      {
        ports: [
          { x: 40, y: 0, layoutOptions: { 'elk.port.side': 'NORTH' } },
          // The other edge leaves this node with the flow.
          { x: 80, y: 20, layoutOptions: { 'elk.port.side': 'EAST' } }
        ]
      },
      {}
    ])
    expect(request.children![2]).toEqual({ id: 'n2', width: 80, height: 40 })
    expect(request.edges![1].targets).toEqual(['n2'])
  })

  it('nests open groups with the room of their boxes', () => {
    const groups: ElkLayoutRequirements = { compound: true }
    const layout = createElkLayout({ elk, ...groups })
    expect(layout.capabilities.groups).toBe(true)
    const padding = { top: 40, right: 12, bottom: 12, left: 12 }
    const request = layout.createElkGraph(graph, boxes, [
      { id: 'inner', parentId: 'outer', nodeKeys: ['store'], padding },
      { id: 'outer', nodeKeys: ['check', 'store'], padding }
    ])
    const names = (node: ElkJsonNode): unknown =>
      node.children ? [node.id, ...node.children.map(names)] : node.id
    expect(names(request)).toEqual([
      'graphora-root',
      ['g0', ['g1', 'n2'], 'n1'],
      'n0'
    ])
    expect(request.children![0].layoutOptions!['elk.padding']).toBe(
      '[top=40,left=12,bottom=12,right=12]'
    )
  })
})
