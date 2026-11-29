import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  type GraphViewFilter,
  type GraphViewGroup,
  type SavedViewFilterCodec
} from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import {
  GROUP_SCOPE_FILTER_ID,
  createGroupScopeController
} from '../examples/shared/group-scope.js'
import {
  groupScopeFilterOptions,
  groupScopeGraph,
  groupScopeGroups
} from '../examples/shared/group-scope-data.js'

interface Service {
  readonly active: boolean
}
const inactiveFilter: GraphViewFilter<Service, unknown> = {
  id: 'active-only',
  kind: 'node-filter',
  predicate: (node) => node.data?.active !== false
}
const codec: SavedViewFilterCodec<Service, unknown> = {
  id: 'test-filter',
  encode: (filter) => ({ id: filter.id }),
  decode: (_config, descriptor) => {
    if (descriptor.id !== inactiveFilter.id) throw new Error('unknown filter')
    return inactiveFilter
  }
}
const savedView = {
  codecs: [codec],
  filterCodecIds: { [inactiveFilter.id]: codec.id }
}

const groups: GraphViewGroup[] = [
  { id: 'company', label: 'Company' },
  { id: 'platform', label: 'Platform', parentId: 'company' },
  {
    id: 'payments',
    label: 'Payments',
    parentId: 'platform',
    nodeIds: ['pay-api', 'ledger']
  },
  {
    id: 'identity',
    label: 'Identity',
    parentId: 'platform',
    nodeIds: ['auth']
  },
  { id: 'archive', label: 'Archive', parentId: 'company' },
  { id: 'ops', label: 'Operations', nodeIds: ['monitor'] }
]

function setup() {
  const engine = createGraphEngine<Service, unknown>({
    graph: {
      nodes: [
        { id: 'web', label: 'Web', position: { x: 0, y: 0 } },
        { id: 'pay-api', label: 'Pay API', position: { x: 200, y: 0 } },
        {
          id: 'ledger',
          label: 'Ledger',
          position: { x: 300, y: 50 },
          data: { active: false }
        },
        { id: 'auth', label: 'Auth', position: { x: 200, y: 200 } },
        { id: 'monitor', label: 'Monitor', position: { x: -200, y: 0 } }
      ],
      edges: [
        { id: 'e-web-pay', source: 'web', target: 'pay-api' },
        { id: 'e-pay-ledger', source: 'pay-api', target: 'ledger' },
        { id: 'e-pay-auth', source: 'pay-api', target: 'auth' },
        { id: 'e-monitor-auth', source: 'monitor', target: 'auth' }
      ]
    },
    viewFilters: [inactiveFilter],
    viewport: createViewport({ width: 800, height: 600 })
  })
  engine.setViewGroups({ groups, collapsedGroupIds: ['platform'] })
  const scope = createGroupScopeController(engine, { groups, savedView })
  return { engine, scope }
}
const visibleKeys = (engine: ReturnType<typeof setup>['engine']) =>
  engine
    .viewSnapshot()
    .nodes.map((node) => node.key)
    .sort()

describe('group scope recipe', () => {
  it('enters two nested levels as the intersection of user filters and members', () => {
    const { engine, scope } = setup()
    expect(scope.getState().status).toBe('overview')
    expect(scope.getState().children.map((child) => child.groupId)).toEqual([
      'company',
      'ops'
    ])

    let state = scope.enter('platform')
    expect(state.path.map((crumb) => crumb.label)).toEqual([
      'Company',
      'Platform'
    ])
    // Ledger is a member but hidden by the user's filter: no implicit release.
    expect(visibleKeys(engine)).toEqual(['auth', 'pay-api'])
    expect(state.memberIds).toEqual(['pay-api', 'ledger', 'auth'])
    expect(state.visibleMemberIds).toEqual(['pay-api', 'auth'])
    expect(state.insideEdgeIds).toEqual(['e-pay-auth'])
    expect(state.boundaryEdges).toEqual([
      expect.objectContaining({
        edgeId: 'e-web-pay',
        sourceId: 'web',
        targetId: 'pay-api',
        direction: 'incoming',
        outsideLabel: 'Web'
      }),
      expect.objectContaining({
        edgeId: 'e-monitor-auth',
        direction: 'incoming',
        outsideNodeId: 'monitor'
      })
    ])
    // The entered group and its ancestors are open; the filter is last.
    const config = engine.getViewConfiguration()
    expect(config.grouping?.collapsedGroupIds).toEqual([])
    expect(config.filters.map((filter) => filter.id)).toEqual([
      'active-only',
      GROUP_SCOPE_FILTER_ID
    ])

    state = scope.enter('payments')
    expect(state.path.map((crumb) => crumb.groupId)).toEqual([
      'company',
      'platform',
      'payments'
    ])
    expect(visibleKeys(engine)).toEqual(['pay-api'])
    expect(state.boundaryEdges.map((edge) => edge.edgeId)).toEqual([
      'e-web-pay',
      'e-pay-auth'
    ])
    expect(state.boundaryEdges[1]!.direction).toBe('outgoing')
    expect(state.depth).toBe(2)
    engine.destroy()
  })

  it('restores camera, filters, collapse and focus on Back without moving nodes', () => {
    const { engine, scope } = setup()
    engine.setViewport({ center: { x: 11, y: 22 }, zoom: 0.7 })
    engine.setInteractionState({
      focusedNodeId: 'web',
      selectedNodeIds: ['web']
    })
    const positions = engine.snapshot().nodes.map((node) => node.position)

    scope.enter('platform')
    expect(engine.getViewport().zoom).not.toBe(0.7)
    scope.enter('payments')
    scope.back()
    expect(scope.getState().scope?.groupId).toBe('platform')
    const state = scope.back()

    expect(state.status).toBe('overview')
    expect(engine.getViewport().center).toEqual({ x: 11, y: 22 })
    expect(engine.getViewport().zoom).toBe(0.7)
    expect(engine.getInteractionState().focusedNodeId).toBe('web')
    expect(engine.getViewConfiguration().grouping?.collapsedGroupIds).toEqual([
      'platform'
    ])
    expect(
      engine.getViewConfiguration().filters.map((filter) => filter.id)
    ).toEqual(['active-only'])
    expect(engine.snapshot().nodes.map((node) => node.position)).toEqual(
      positions
    )
    engine.destroy()
  })

  it('breadcrumb jumps to an ancestor and to the overview', () => {
    const { engine, scope } = setup()
    scope.enter('payments') // deep entry straight from the overview
    let state = scope.goTo('platform')
    expect(state.scope?.groupId).toBe('platform')
    expect(state.depth).toBe(1)
    state = scope.back()
    expect(state.status).toBe('overview')

    scope.enter('platform')
    scope.enter('identity')
    state = scope.goTo(null)
    expect(state.status).toBe('overview')
    expect(state.depth).toBe(0)
    engine.destroy()
  })

  it('distinguishes an empty group from members hidden by filters', () => {
    const { engine, scope } = setup()
    expect(scope.enter('archive').status).toBe('empty-group')
    expect(visibleKeys(engine)).toEqual([])
    scope.back()
    scope.setGroups([
      ...groups.map((group) =>
        group.id === 'payments' ? { ...group, nodeIds: ['pay-api'] } : group
      ),
      { id: 'old', nodeIds: ['ledger'] }
    ])
    const state = scope.enter('old')
    expect(state.status).toBe('filtered-empty')
    expect(state.message).toContain('filters hide')
    expect(state.boundaryEdges).toEqual([])
    engine.destroy()
  })

  it('keeps the scope while the application changes its filters', () => {
    const { engine, scope } = setup()
    scope.enter('platform')
    const state = scope.setUserFilters([])
    expect(visibleKeys(engine)).toEqual(['auth', 'ledger', 'pay-api'])
    expect(state.insideEdgeIds).toEqual(['e-pay-ledger', 'e-pay-auth'])
    engine.destroy()
  })

  it('stays usable when a group is deleted and explains saved IDs', () => {
    const { engine, scope } = setup()
    scope.enter('platform')
    scope.enter('payments')
    const reloaded = groups.filter((group) => group.id !== 'payments')
    let state = scope.setGroups(reloaded)
    expect(state.scope?.groupId).toBe('platform')
    expect(state.notices.join(' ')).toContain('"payments" no longer exists')

    // Back contexts saved while "payments" existed still restore.
    state = scope.back()
    expect(state.scope?.groupId).toBe('platform')
    expect(state.notices.join(' ')).toContain('payments')
    expect(scope.back().status).toBe('overview')
    engine.destroy()
  })

  it('serializes the navigation stack and restores it against current data', () => {
    const { engine, scope } = setup()
    scope.enter('platform')
    scope.enter('identity')
    const json = JSON.parse(JSON.stringify(scope.capture()))
    scope.goTo(null)

    engine.loadGraph({
      nodes: engine
        .snapshot()
        .nodes.filter((node) => node.key !== 'auth')
        .map((node) => ({
          id: node.id,
          label: node.label,
          position: node.position,
          data: node.data
        })),
      edges: []
    })
    let state = scope.restore(json)
    expect(state.scope?.groupId).toBe('identity')
    expect(state.status).toBe('empty-group')
    expect(state.depth).toBe(2)
    state = scope.back()
    expect(state.scope?.groupId).toBe('platform')
    engine.destroy()
  })

  it('maps a visible group node back to its group ID', () => {
    const { engine, scope } = setup()
    const node = engine
      .viewSnapshot()
      .nodes.find((item) => item.key.includes('platform'))!
    expect(scope.groupForViewNode(node.key)).toBe('platform')
    expect(scope.groupForViewNode('web')).toBeNull()
    engine.destroy()
  })

  it('the demo data has at least two group levels and loads', () => {
    const engine = createGraphEngine({ graph: groupScopeGraph() })
    engine.setViewGroups({ groups: groupScopeGroups })
    const scope = createGroupScopeController(engine, {
      groups: groupScopeGroups,
      savedView: groupScopeFilterOptions
    })
    expect(scope.enter('platform').children.length).toBeGreaterThan(1)
    engine.destroy()
  })
})
