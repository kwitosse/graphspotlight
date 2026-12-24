import { describe, expect, it } from 'vitest'

import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  GRAPHORA_COLLAPSE_ATTRIBUTE,
  collapseGroup,
  createCollapseState,
  createCollapsedGraph,
  expandGroup,
  isGroupCollapsed,
  toggleCollapsedGroup
} from '@graphspotlight/engine'

interface AreaNodeData {
  readonly area?: string
  readonly role?: string
}

describe('engine expand/collapse helpers', () => {
  it('manages immutable collapsed group state', () => {
    const initial = createCollapseState({
      collapsedGroupIds: ['backend', 'backend']
    })
    const withFrontend = collapseGroup(initial, 'frontend')
    const expandedBackend = expandGroup(withFrontend, 'backend')
    const toggledFrontend = toggleCollapsedGroup(expandedBackend, 'frontend')

    expect(initial.collapsedGroupIds).toEqual(['backend'])
    expect(withFrontend.collapsedGroupIds).toEqual(['backend', 'frontend'])
    expect(expandedBackend.collapsedGroupIds).toEqual(['frontend'])
    expect(toggledFrontend.collapsedGroupIds).toEqual([])
    expect(isGroupCollapsed(withFrontend, 'frontend')).toBe(true)
    expect(isGroupCollapsed(initial, 'frontend')).toBe(false)
    expect(collapseGroup(withFrontend, 'frontend')).toBe(withFrontend)
  })

  it('derives a collapsed visible graph without mutating the source graph', () => {
    const sourceGraph: RawGraph<AreaNodeData> = {
      nodes: [
        {
          id: 'api',
          label: 'API',
          data: { area: 'backend', role: 'entry' },
          position: { x: 0, y: 0 }
        },
        {
          id: 'worker',
          label: 'Worker',
          data: { area: 'backend', role: 'job' },
          position: { x: 40, y: 20 }
        },
        {
          id: 'ui',
          label: 'UI',
          data: { area: 'frontend', role: 'view' },
          position: { x: 160, y: 0 }
        },
        {
          id: 'panel',
          label: 'Panel',
          data: { area: 'frontend', role: 'view' },
          position: { x: 190, y: 20 }
        },
        {
          id: 'docs',
          label: 'Docs',
          data: { role: 'external' },
          position: { x: 260, y: 0 }
        }
      ],
      edges: [
        { id: 'api-worker', source: 'api', target: 'worker' },
        { id: 'worker-ui', source: 'worker', target: 'ui' },
        { id: 'api-panel', source: 'api', target: 'panel' },
        { id: 'panel-docs', source: 'panel', target: 'docs' }
      ]
    }
    const store = createGraphStore(sourceGraph)
    const before = store.snapshot()
    const collapsed = createCollapsedGraph(before, {
      state: createCollapseState({ collapsedGroupIds: ['backend'] }),
      getGroupId: (node) => node.data?.area,
      groupNodeAttributes: (group) => ({
        group: group.id,
        members: group.nodes.length
      }),
      groupEdgeLabel: (group) => `${group.edges.length} visible link(s)`
    })

    expect(store.snapshot()).toEqual(before)
    expect(collapsed.nodes.map((node) => node.id)).toEqual([
      'collapsed:backend',
      'ui',
      'panel',
      'docs'
    ])
    expect(collapsed.nodes[0]).toMatchObject({
      id: 'collapsed:backend',
      label: 'backend (2)',
      position: { x: 20, y: 10 },
      attributes: {
        group: 'backend',
        members: 2,
        [GRAPHORA_COLLAPSE_ATTRIBUTE]: {
          type: 'collapsed-group-node',
          groupId: 'backend',
          collapsed: true,
          nodeCount: 2,
          sourceNodeIds: ['api', 'worker'],
          hiddenEdgeCount: 1,
          hiddenEdgeIds: ['api-worker']
        }
      }
    })
    expect(collapsed.edges).toHaveLength(3)
    expect(collapsed.edges?.[0]).toMatchObject({
      source: 'collapsed:backend',
      target: 'ui',
      label: '1 visible link(s)',
      attributes: {
        [GRAPHORA_COLLAPSE_ATTRIBUTE]: {
          type: 'collapsed-group-edge',
          edgeCount: 1,
          sourceEdgeIds: ['worker-ui']
        }
      }
    })
    expect(collapsed.edges?.[1]).toMatchObject({
      source: 'collapsed:backend',
      target: 'panel',
      attributes: {
        [GRAPHORA_COLLAPSE_ATTRIBUTE]: {
          type: 'collapsed-group-edge',
          edgeCount: 1,
          sourceEdgeIds: ['api-panel']
        }
      }
    })
    expect(collapsed.edges?.[2]).toMatchObject({
      id: 'panel-docs',
      source: 'panel',
      target: 'docs'
    })
    expect(createGraphStore(collapsed).snapshot()).toMatchObject({
      nodes: [
        { id: 'collapsed:backend' },
        { id: 'ui' },
        { id: 'panel' },
        { id: 'docs' }
      ]
    })
  })

  it('passes through expanded or undersized groups as source-backed nodes', () => {
    const store = createGraphStore<AreaNodeData>({
      nodes: [
        { id: 'api', data: { area: 'backend' } },
        { id: 'worker', data: { area: 'backend' } },
        { id: 'ui', data: { area: 'frontend' } },
        { id: 'docs' }
      ],
      edges: [{ id: 'api-ui', source: 'api', target: 'ui' }]
    })
    const expanded = createCollapsedGraph(store.snapshot(), {
      state: createCollapseState(),
      getGroupId: (node) => node.data?.area
    })
    const undersized = createCollapsedGraph(store.snapshot(), {
      state: createCollapseState({ collapsedGroupIds: ['backend'] }),
      getGroupId: (node) => node.data?.area,
      minGroupSize: 3
    })

    expect(expanded.nodes.map((node) => node.id)).toEqual([
      'api',
      'worker',
      'ui',
      'docs'
    ])
    expect(expanded.edges).toMatchObject([{ id: 'api-ui' }])
    expect(undersized.nodes.map((node) => node.id)).toEqual([
      'api',
      'worker',
      'ui',
      'docs'
    ])
  })

  it('supports custom collapsed group IDs and rejects invalid minimum sizes', () => {
    const store = createGraphStore<AreaNodeData>({
      nodes: [
        { id: 1, data: { area: 'backend' } },
        { id: 2, data: { area: 'backend' } }
      ]
    })

    expect(
      createCollapsedGraph(store.snapshot(), {
        state: createCollapseState({ collapsedGroupIds: ['backend'] }),
        getGroupId: (node) => node.data?.area,
        groupNodeId: (group) => `group-${String(group.id)}`,
        groupNodeLabel: (group) => `Collapsed ${String(group.id)}`
      }).nodes
    ).toMatchObject([{ id: 'group-backend', label: 'Collapsed backend' }])

    expect(() =>
      createCollapsedGraph(store.snapshot(), {
        getGroupId: (node) => node.data?.area,
        minGroupSize: 1
      })
    ).toThrow('Collapse minGroupSize must be an integer of at least 2.')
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
    const graph = createCollapsedGraph(snapshot, {
      getGroupId: (node) => (node.id === 'solo' ? null : 'group'),
      state: createCollapseState({ collapsedGroupIds: ['group'] })
    })
    expect(graph.edges?.map(({ id, label }) => [id, label])).toEqual([
      ['retry', 'retry'],
      ['again', undefined]
    ])
  })
})
