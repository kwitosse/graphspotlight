import { describe, expect, it } from 'vitest'

import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  GRAPHORA_CLUSTER_ATTRIBUTE,
  createClusteredGraph
} from '@graphspotlight/engine'

interface TeamNodeData {
  readonly team?: string
  readonly role?: string
}

describe('engine clustering helpers', () => {
  it('derives synthetic cluster nodes without mutating the source graph', () => {
    const sourceGraph: RawGraph<TeamNodeData> = {
      nodes: [
        {
          id: 'a1',
          label: 'A1',
          data: { team: 'alpha', role: 'ingest' },
          position: { x: 0, y: 0 }
        },
        {
          id: 'a2',
          label: 'A2',
          data: { team: 'alpha', role: 'model' },
          position: { x: 20, y: 20 }
        },
        {
          id: 'b1',
          label: 'B1',
          data: { team: 'beta', role: 'review' },
          position: { x: 100, y: 0 }
        },
        {
          id: 'b2',
          label: 'B2',
          data: { team: 'beta', role: 'ship' },
          position: { x: 120, y: 20 }
        },
        {
          id: 'loose',
          label: 'Loose',
          data: { role: 'external' },
          position: { x: 220, y: 0 }
        }
      ],
      edges: [
        { id: 'a-internal', source: 'a1', target: 'a2' },
        { id: 'a1-b1', source: 'a1', target: 'b1' },
        { id: 'a2-b2', source: 'a2', target: 'b2' },
        { id: 'b2-loose', source: 'b2', target: 'loose' }
      ]
    }
    const store = createGraphStore(sourceGraph)
    const before = store.snapshot()

    const clustered = createClusteredGraph(before, {
      getClusterId: (node) => node.data?.team,
      clusterNodeAttributes: (cluster) => ({
        kind: 'team',
        team: cluster.id,
        members: cluster.nodes.length
      }),
      clusterEdgeAttributes: (group) => ({
        sourceLinkCount: group.edges.length
      }),
      clusterEdgeLabel: (group) => `${group.edges.length} relationship(s)`
    })

    expect(store.snapshot()).toEqual(before)
    expect(clustered.nodes.map((node) => node.id)).toEqual([
      'cluster:alpha',
      'cluster:beta',
      'loose'
    ])
    expect(clustered.nodes[0]).toMatchObject({
      id: 'cluster:alpha',
      label: 'alpha (2)',
      position: { x: 10, y: 10 },
      attributes: {
        kind: 'team',
        team: 'alpha',
        members: 2,
        [GRAPHORA_CLUSTER_ATTRIBUTE]: {
          type: 'cluster-node',
          clusterId: 'alpha',
          nodeCount: 2,
          sourceNodeIds: ['a1', 'a2'],
          internalEdgeCount: 1,
          internalEdgeIds: ['a-internal']
        }
      }
    })
    expect(clustered.edges).toHaveLength(2)
    expect(clustered.edges?.[0]?.attributes?.sourceLinkCount).toBe(2)
    expect(clustered.edges?.[0]).toMatchObject({
      source: 'cluster:alpha',
      target: 'cluster:beta',
      label: '2 relationship(s)',
      attributes: {
        [GRAPHORA_CLUSTER_ATTRIBUTE]: {
          type: 'cluster-edge',
          edgeCount: 2,
          sourceEdgeIds: ['a1-b1', 'a2-b2']
        }
      }
    })
    expect(clustered.edges?.[1]).toMatchObject({
      source: 'cluster:beta',
      target: 'loose',
      attributes: {
        [GRAPHORA_CLUSTER_ATTRIBUTE]: {
          type: 'cluster-edge',
          edgeCount: 1,
          sourceEdgeIds: ['b2-loose']
        }
      }
    })
    expect(createGraphStore(clustered).snapshot()).toMatchObject({
      nodes: [{ id: 'cluster:alpha' }, { id: 'cluster:beta' }, { id: 'loose' }]
    })
  })

  it('leaves small groups source-backed when minClusterSize is not met', () => {
    const sourceGraph: RawGraph<TeamNodeData> = {
      nodes: [
        { id: 'a1', data: { team: 'alpha' } },
        { id: 'a2', data: { team: 'alpha' } },
        { id: 'b1', data: { team: 'beta' } },
        { id: 'b2', data: { team: 'beta' } },
        { id: 'b3', data: { team: 'beta' } }
      ],
      edges: [{ id: 'a1-b1', source: 'a1', target: 'b1' }]
    }
    const store = createGraphStore(sourceGraph)
    const clustered = createClusteredGraph(store.snapshot(), {
      getClusterId: (node) => node.data?.team,
      minClusterSize: 3
    })

    expect(clustered.nodes.map((node) => node.id)).toEqual([
      'a1',
      'a2',
      'cluster:beta'
    ])
    expect(clustered.edges).toMatchObject([
      {
        source: 'a1',
        target: 'cluster:beta',
        directed: true,
        attributes: {
          [GRAPHORA_CLUSTER_ATTRIBUTE]: {
            type: 'cluster-edge',
            edgeCount: 1,
            sourceEdgeIds: ['a1-b1'],
            sourceEdgeKeys: ['a1-b1']
          }
        }
      }
    ])
  })

  it('supports custom cluster IDs and rejects invalid minimum sizes', () => {
    const store = createGraphStore<TeamNodeData>({
      nodes: [
        { id: 1, data: { team: 'alpha' } },
        { id: 2, data: { team: 'alpha' } }
      ]
    })

    expect(
      createClusteredGraph(store.snapshot(), {
        getClusterId: (node) => node.data?.team,
        clusterNodeId: (cluster) => `team-${String(cluster.id)}`,
        clusterNodeLabel: (cluster) => `Team ${String(cluster.id)}`
      }).nodes
    ).toMatchObject([{ id: 'team-alpha', label: 'Team alpha' }])

    expect(() =>
      createClusteredGraph(store.snapshot(), {
        getClusterId: (node) => node.data?.team,
        minClusterSize: 1
      })
    ).toThrow('Cluster minClusterSize must be an integer of at least 2.')
  })

  it('keeps self-loops of nodes outside every group', () => {
    const snapshot = createGraphStore({
      nodes: [{ id: 'solo' }, { id: 'x' }, { id: 'y' }],
      edges: [
        { id: 'retry', source: 'solo', target: 'solo', label: 'retry' },
        { id: 'again', source: 'solo', target: 'solo', directed: false },
        { id: 'inside', source: 'x', target: 'x' }
      ]
    }).snapshot()
    const graph = createClusteredGraph(snapshot, {
      getClusterId: (node) => (node.id === 'solo' ? null : 'group')
    })
    expect(graph.edges?.map(({ id, label }) => [id, label])).toEqual([
      ['retry', 'retry'],
      ['again', undefined]
    ])
  })
})
