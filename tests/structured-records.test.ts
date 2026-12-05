import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine, groupViewNodeId } from '@graphspotlight/engine'
import { expect, it } from 'vitest'
import {
  inspectStructuredRecords,
  recordsFromAdjacency,
  recordsFromTree,
  StructuredRecordError,
  type AdjacencyRecord,
  type GroupRecord,
  type TreeRecord
} from '../apps/storybook/src/recipes/structured-records'

function rejects(
  convert: () => unknown,
  code: StructuredRecordError['code'],
  path: string
) {
  expect(convert).toThrow(
    expect.objectContaining({ name: 'StructuredRecordError', code, path })
  )
}

it('creates stable records for explicit and generated tree IDs without mutating input', () => {
  const input = Object.freeze([
    Object.freeze({
      id: 12,
      children: Object.freeze([
        Object.freeze({
          label: 'Child',
          fromParent: Object.freeze({ id: 'link', directed: false })
        })
      ])
    }),
    Object.freeze({ label: 'Another root' })
  ])
  const snapshot = () =>
    createGraphStore(recordsFromTree(input).graph).snapshot()
  expect(snapshot()).toEqual(snapshot())
  expect(snapshot().nodes.map(({ id }) => id)).toEqual([
    '12',
    '~record/node/1/1',
    '~record/node/2'
  ])
  expect(snapshot().edges).toMatchObject([
    { id: 'link', source: '12', target: '~record/node/1/1', directed: false }
  ])
  expect(input[0]).not.toHaveProperty('ports')
})

it('keeps cycles, self-edges, parallel entries, endpoint order and per-node port names', () => {
  const input = [
    {
      id: 'x',
      ports: [{ id: 'link', side: 'right' as const }],
      neighbors: [
        { target: 'y', sourcePort: 'link', targetPort: 'link' },
        { target: 'y', directed: false },
        { id: 'loop', target: 'x', targetPort: 'link' }
      ]
    },
    {
      id: 'y',
      ports: [{ id: 'link', side: 'top' as const }],
      neighbors: [{ target: 'x' }]
    }
  ]
  const result = recordsFromAdjacency(input)
  const again = recordsFromAdjacency(input)
  const snapshot = createGraphStore(result.graph).snapshot()
  expect(createGraphStore(again.graph).snapshot()).toEqual(snapshot)
  expect(
    snapshot.edges.map(({ id, source, target, directed }) => [
      id,
      source,
      target,
      directed
    ])
  ).toEqual([
    ['~record/adj-edge/1/1', 'x', 'y', true],
    ['~record/adj-edge/1/2', 'x', 'y', false],
    ['loop', 'x', 'x', true],
    ['~record/adj-edge/2/1', 'y', 'x', true]
  ])
  expect(snapshot.edges[0].attributes).toEqual({
    sourcePort: 'link',
    targetPort: 'link'
  })
  expect([...result.portSides]).toEqual([
    ['~record/adj-edge/1/1', { source: 'right', target: 'top' }],
    ['loop', { target: 'right' }]
  ])
})

it('feeds the original source nodes and stable nested groups into the public engine', () => {
  const { graph, grouping, portSides } = recordsFromTree(
    [
      {
        id: 'parent',
        ports: [{ id: 'out', side: 'bottom' }],
        children: [{ fromParent: { sourcePort: 'out' } }]
      }
    ],
    [
      {
        id: 'outer',
        nodeIds: ['parent'],
        groups: [{ nodeIds: ['~record/node/1/1'] }]
      }
    ]
  )
  expect(portSides.get('~record/tree-edge/1/1')).toEqual({ source: 'bottom' })
  expect(grouping.groups).toMatchObject([
    { id: 'outer', nodeIds: ['parent'] },
    {
      id: '~record/group/1/1',
      parentId: 'outer',
      nodeIds: ['~record/node/1/1']
    }
  ])
  const engine = createGraphEngine({
    graph,
    viewGroups: { ...grouping, collapsedGroupIds: ['outer'] }
  })
  try {
    expect(engine.snapshot().nodes.map(({ id }) => id)).toEqual([
      'parent',
      '~record/node/1/1'
    ])
    const view = engine.getViewState()
    expect(view.status).toBe('current')
    if (view.status === 'current')
      expect(view.snapshot.nodes.map(({ id }) => id)).toEqual([
        groupViewNodeId('outer')
      ])
  } finally {
    engine.destroy()
  }
})

it('rejects cycles and shared objects in tree and group forests', () => {
  const tree: { children: TreeRecord[] } = { children: [] }
  tree.children.push(tree)
  rejects(() => recordsFromTree([tree]), 'CYCLE', 'tree[1/1]')
  const child = { label: 'Shared' }
  rejects(
    () => recordsFromTree([{ children: [child, child] }]),
    'SHARED_ENTRY',
    'tree[1/2]'
  )
  const group: { groups: GroupRecord[] } = { groups: [] }
  group.groups.push(group)
  rejects(() => recordsFromAdjacency([], [group]), 'CYCLE', 'groups[1/1]')
})

it('reports the exact invalid endpoint, ID or membership for rejected records', () => {
  rejects(
    () => recordsFromAdjacency([{ id: 1 }, { id: '1' }]),
    'DUPLICATE_ID',
    'rows[2].id'
  )
  rejects(
    () => recordsFromTree([{ id: '~record/node/1' }]),
    'INVALID_ID',
    'tree[1].id'
  )
  rejects(
    () =>
      recordsFromAdjacency([
        {
          id: 'x',
          neighbors: [
            { id: 1, target: 'x' },
            { id: '1', target: 'x' }
          ]
        }
      ]),
    'DUPLICATE_ID',
    'rows[1].neighbors[2].id'
  )
  rejects(
    () => recordsFromAdjacency([{ id: 'x', neighbors: [{ target: 'y' }] }]),
    'UNKNOWN_NODE',
    'rows[1].neighbors[1].target'
  )
  rejects(
    () => inspectStructuredRecords('missing-port'),
    'UNKNOWN_PORT',
    'rows[1].neighbors[1].targetPort'
  )
  rejects(
    () =>
      recordsFromTree([
        { id: 'x', children: [{ fromParent: { sourcePort: 'missing' } }] }
      ]),
    'UNKNOWN_PORT',
    'tree[1/1].fromParent.sourcePort'
  )
  rejects(
    () =>
      recordsFromTree([
        {
          id: 'x',
          ports: [
            { id: 'p', side: 'right' },
            { id: 'p', side: 'left' }
          ]
        }
      ]),
    'DUPLICATE_ID',
    'tree[1].ports[2].id'
  )
  rejects(
    () => recordsFromAdjacency([{ id: 'x' }], [{ nodeIds: ['y'] }]),
    'UNKNOWN_NODE',
    'groups[1].nodeIds[1]'
  )
  rejects(
    () =>
      recordsFromAdjacency(
        [{ id: 'x' }],
        [{ nodeIds: ['x'], groups: [{ nodeIds: ['x'] }] }]
      ),
    'DUPLICATE_MEMBERSHIP',
    'groups[1/1].nodeIds[1]'
  )
})

it('reserves source IDs for group projections and preserves healthy collapse and expansion', () => {
  const groupId = groupViewNodeId('g')
  const groups = [{ id: 'g', nodeIds: ['a'] }]
  const adjacency = (id: string) => [
    { id: 'a', neighbors: [{ id, target: 'b' }] },
    { id: 'b' }
  ]
  rejects(
    () => recordsFromAdjacency([{ id: groupId }], groups),
    'INVALID_ID',
    'rows[1].id'
  )
  rejects(
    () => recordsFromAdjacency(adjacency(groupId), groups),
    'INVALID_ID',
    'rows[1].neighbors[1].id'
  )

  const sourceEdgeId = 'link[ab]'
  const { graph, grouping } = recordsFromAdjacency(
    adjacency(sourceEdgeId),
    groups
  )
  const engine = createGraphEngine({ graph, viewGroups: grouping })
  try {
    expect(engine.viewSnapshot().edges.map(({ id }) => id)).toEqual([
      sourceEdgeId
    ])
    expect(
      engine.setViewGroups({ ...grouping, collapsedGroupIds: ['g'] }).ok
    ).toBe(true)
    const [collapsed] = engine.viewSnapshot().edges
    expect(collapsed).toMatchObject({
      source: groupId,
      target: 'b',
      directed: true
    })
    const projectedEdgeId = String(collapsed!.id)
    expect(projectedEdgeId).toMatch(/^\[/)
    rejects(
      () => recordsFromAdjacency(adjacency(projectedEdgeId), groups),
      'INVALID_ID',
      'rows[1].neighbors[1].id'
    )
    rejects(
      () =>
        recordsFromTree(
          [
            {
              id: 'a',
              children: [{ id: 'b', fromParent: { id: projectedEdgeId } }]
            }
          ],
          groups
        ),
      'INVALID_ID',
      'tree[1/1].fromParent.id'
    )
    expect(engine.setViewGroups(grouping).ok).toBe(true)
    expect(engine.viewSnapshot().edges.map(({ id }) => id)).toEqual([
      sourceEdgeId
    ])
    expect(engine.snapshot().edges.map(({ id }) => id)).toEqual([sourceEdgeId])
  } finally {
    engine.destroy()
  }
})

it('rejects the opposite topology at the exact field rather than dropping it', () => {
  const tree: readonly TreeRecord[] = [
    { id: 'root', children: [{ id: 'child' }] }
  ]
  const adjacency: readonly AdjacencyRecord[] = [
    { id: 'root', neighbors: [{ target: 'child' }] },
    { id: 'child' }
  ]
  rejects(
    // @ts-expect-error Tree records cannot be passed as adjacency rows.
    () => recordsFromAdjacency(tree),
    'INVALID_VALUE',
    'rows[1].children'
  )
  rejects(
    // @ts-expect-error Adjacency rows cannot be passed as tree records.
    () => recordsFromTree(adjacency),
    'INVALID_VALUE',
    'tree[1].neighbors'
  )
  rejects(
    // @ts-expect-error A parent connection belongs to the tree shape.
    () => recordsFromAdjacency([{ id: 'child', fromParent: {} }]),
    'INVALID_VALUE',
    'rows[1].fromParent'
  )
  rejects(
    // @ts-expect-error Nested tree records also exclude adjacency fields.
    () => recordsFromTree([{ children: [{ id: 'child', neighbors: [] }] }]),
    'INVALID_VALUE',
    'tree[1/1].neighbors'
  )
})

it('enforces cumulative limits for edges and groups at their boundaries', () => {
  const rows = Array.from({ length: 500 }, (_, index) => ({
    id: 'node-' + index,
    neighbors: [{ target: 'node-0' }, { target: 'node-0' }]
  }))
  const groups = Array.from({ length: 100 }, () => ({}))
  const maximum = recordsFromAdjacency(rows, groups)
  expect(maximum.graph.nodes).toHaveLength(500)
  expect(maximum.graph.edges).toHaveLength(1000)
  expect(maximum.grouping.groups).toHaveLength(100)
  rejects(
    () =>
      recordsFromAdjacency([
        ...rows.slice(0, -1),
        {
          ...rows[499],
          neighbors: [...rows[499].neighbors, { target: 'node-0' }]
        }
      ]),
    'LIMIT',
    'rows[500].neighbors[3]'
  )
  rejects(() => recordsFromAdjacency(rows, [...groups, {}]), 'LIMIT', 'groups')
})

it('bounds size, depth, sparse inputs and error text', () => {
  rejects(
    () => recordsFromAdjacency(Array.from({ length: 501 }, () => ({}))),
    'LIMIT',
    'rows'
  )
  rejects(
    () =>
      recordsFromTree([
        {
          ports: Array.from({ length: 17 }, (_, id) => ({
            id: String(id),
            side: 'top'
          }))
        }
      ]),
    'LIMIT',
    'tree[1].ports'
  )
  let tree: TreeRecord = {}
  let group: GroupRecord = {}
  for (let depth = 1; depth < 16; depth += 1) {
    tree = { children: [tree] }
    group = { groups: [group] }
  }
  expect(recordsFromTree([tree], [group]).graph.nodes).toHaveLength(16)
  rejects(
    () => recordsFromTree([{ children: [tree] }]),
    'LIMIT',
    'tree[' + Array(17).fill(1).join('/') + ']'
  )
  rejects(
    () => recordsFromTree([], [{ groups: [group] }]),
    'LIMIT',
    'groups[' + Array(17).fill(1).join('/') + ']'
  )
  rejects(
    () => recordsFromTree(new Array<TreeRecord>(1)),
    'INVALID_VALUE',
    'tree[1]'
  )
  const oversized = 'x'.repeat(4096)
  expect(() => recordsFromTree([{ id: oversized }])).toThrow(
    /^tree\[1\]\.id: Use a nonempty ID of at most 128 characters/
  )
})
