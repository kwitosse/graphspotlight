import { describe, expect, it } from 'vitest'

import {
  fromGraphology,
  graphologyToRawGraph,
  type GraphologyLike
} from '@graphspotlight/adapter-graphology'
import { createGraphStore } from '@graphspotlight/core'

type FakeAttributes = Record<string, unknown>

interface FakeEdge {
  readonly id: string
  readonly source: string
  readonly target: string
  readonly attributes: FakeAttributes
  readonly undirected?: boolean
}

class FakeGraphologyGraph implements GraphologyLike<
  FakeAttributes,
  FakeAttributes
> {
  constructor(
    private readonly nodes: readonly [string, FakeAttributes][],
    private readonly edges: readonly FakeEdge[]
  ) {}

  forEachNode(
    callback: (nodeId: string, attributes: FakeAttributes) => void
  ): void {
    for (const [nodeId, attributes] of this.nodes) {
      callback(nodeId, attributes)
    }
  }

  forEachEdge(
    callback: (
      edgeId: string,
      attributes: FakeAttributes,
      sourceId: string,
      targetId: string,
      sourceAttributes: FakeAttributes,
      targetAttributes: FakeAttributes,
      undirected: boolean
    ) => void
  ): void {
    const attributesByNode = new Map(this.nodes)

    for (const edge of this.edges) {
      callback(
        edge.id,
        edge.attributes,
        edge.source,
        edge.target,
        attributesByNode.get(edge.source) ?? {},
        attributesByNode.get(edge.target) ?? {},
        edge.undirected ?? false
      )
    }
  }
}

describe('Graphology adapter', () => {
  it('maps a Graphology-like graph into Graphora raw graph input', () => {
    const graph = new FakeGraphologyGraph(
      [
        [
          'a',
          {
            label: 'Alpha',
            x: 10,
            y: 20,
            role: 'source',
            nested: { rank: 1 },
            skip: undefined
          }
        ],
        ['b', { label: 'Beta', x: Number.NaN, y: 40, role: 'target' }]
      ],
      [
        {
          id: 'a->b',
          source: 'a',
          target: 'b',
          attributes: { label: 'connects', weight: 3 }
        },
        {
          id: 'b--a',
          source: 'b',
          target: 'a',
          attributes: { kind: 'undirected' },
          undirected: true
        }
      ]
    )

    const rawGraph = graphologyToRawGraph(graph)

    expect(rawGraph.nodes).toEqual([
      {
        id: 'a',
        label: 'Alpha',
        position: { x: 10, y: 20 },
        attributes: { role: 'source', nested: { rank: 1 } },
        data: {
          label: 'Alpha',
          x: 10,
          y: 20,
          role: 'source',
          nested: { rank: 1 },
          skip: undefined
        }
      },
      {
        id: 'b',
        label: 'Beta',
        attributes: { role: 'target' },
        data: { label: 'Beta', x: Number.NaN, y: 40, role: 'target' }
      }
    ])
    expect(rawGraph.edges).toEqual([
      {
        id: 'a->b',
        source: 'a',
        target: 'b',
        directed: true,
        label: 'connects',
        attributes: { weight: 3 },
        data: { label: 'connects', weight: 3 }
      },
      {
        id: 'b--a',
        source: 'b',
        target: 'a',
        directed: false,
        attributes: { kind: 'undirected' },
        data: { kind: 'undirected' }
      }
    ])

    const store = createGraphStore(rawGraph)
    expect(store.getNodes()).toHaveLength(2)
    expect(store.getEdges()).toHaveLength(2)
    expect(store.getNode('a')?.position).toEqual({ x: 10, y: 20 })
  })

  it('supports application-owned mapping for data and display fields', () => {
    const graph = new FakeGraphologyGraph(
      [['n1', { name: 'Router', fx: 1, fy: 2, hidden: true }]],
      [
        {
          id: 'e1',
          source: 'n1',
          target: 'n1',
          attributes: { name: 'Loopback', capacity: 10 }
        }
      ]
    )

    const rawGraph = fromGraphology(graph, {
      getNodeLabel: (_nodeId, attributes) => String(attributes.name),
      getNodePosition: (_nodeId, attributes) => ({
        x: Number(attributes.fx),
        y: Number(attributes.fy)
      }),
      getEdgeLabel: (_edgeId, attributes) => String(attributes.name),
      mapNodeData: (nodeId, attributes) => ({
        nodeId,
        hidden: attributes.hidden
      }),
      mapEdgeData: (_edgeId, attributes) => ({
        capacity: Number(attributes.capacity)
      }),
      mapNodeAttributes: () => ({ imported: true }),
      mapEdgeAttributes: () => ({ imported: true })
    })

    expect(rawGraph).toEqual({
      nodes: [
        {
          id: 'n1',
          label: 'Router',
          position: { x: 1, y: 2 },
          attributes: { imported: true },
          data: { nodeId: 'n1', hidden: true }
        }
      ],
      edges: [
        {
          id: 'e1',
          source: 'n1',
          target: 'n1',
          directed: true,
          label: 'Loopback',
          attributes: { imported: true },
          data: { capacity: 10 }
        }
      ]
    })
  })

  it('leaves out attributes the store cannot hold and keeps them in data', () => {
    const team: FakeAttributes = { name: 'Core' }
    team.self = team
    const attributes: FakeAttributes = {
      tier: 1,
      tags: ['a', null],
      nested: { ok: true },
      since: new Date(0),
      index: new Map([['a', 1]]),
      sparse: Array(2),
      team
    }
    const rawGraph = graphologyToRawGraph(
      new FakeGraphologyGraph([['n1', attributes]], [])
    )

    expect(rawGraph.nodes[0].attributes).toEqual({
      tier: 1,
      tags: ['a', null],
      nested: { ok: true }
    })
    expect(rawGraph.nodes[0].data).toBe(attributes)
    expect(createGraphStore(rawGraph).getNodes()).toHaveLength(1)
  })

  it('keeps an attribute named __proto__ as ordinary data', () => {
    const attributes = JSON.parse('{"__proto__":{"admin":true},"tier":1}')
    const [node] = graphologyToRawGraph(
      new FakeGraphologyGraph([['n1', attributes]], [])
    ).nodes

    expect(Object.keys(node.attributes!)).toEqual(['__proto__', 'tier'])
    expect(node.attributes!.admin).toBeUndefined()
  })
})
