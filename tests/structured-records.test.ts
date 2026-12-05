import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine, groupViewNodeId } from '@graphspotlight/engine'
import { expect, it } from 'vitest'
import {
  inspectStructuredRecords,
  recordsFromAdjacency,
  recordsFromTree,
  StructuredRecordError,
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
  rejects(
    () => recordsFromAdjacency([{ id: groupViewNodeId('g') }], [{ id: 'g' }]),
    'DUPLICATE_ID',
    'groups[1].id'
  )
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
  for (let depth = 1; depth < 17; depth += 1) tree = { children: [tree] }
  rejects(
    () => recordsFromTree([tree]),
    'LIMIT',
    'tree[' + Array(17).fill(1).join('/') + ']'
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
