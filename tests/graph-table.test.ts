import { expect, test } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createGraphExploration } from '@graphspotlight/interactions'
import {
  createTableSearchFilters,
  sourceId,
  tableRows
} from '../examples/shared/graph-table.js'

test('source sorting preserves typed IDs and never makes hidden or missing rows actionable', () => {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 7, label: 'Zulu' },
        { id: 'a', label: 'Alpha' }
      ],
      edges: [
        { id: 'direct', source: 7, target: 'a' },
        { id: 'parallel', source: 7, target: 'a' }
      ]
    }
  })
  const exploration = createGraphExploration(engine)
  engine.setViewFilters([
    {
      id: 'hide',
      kind: 'edge-filter',
      predicate: (edge) => edge.id !== 'parallel'
    }
  ])
  exploration.refresh()
  const state = exploration.getState()
  const rows = tableRows(state, null, 'Label', true)
  expect(rows[0]?.target).toEqual({ type: 'node', nodeId: 7 })
  expect(
    rows.find((row) => sourceId(row.target) === 'parallel')?.reason
  ).toMatch(/hidden/i)
  expect(
    rows.find((row) => sourceId(row.target) === 'direct')?.reason
  ).toBeNull()
  expect(
    tableRows(
      state,
      [
        {
          key: 'missing',
          target: { type: 'edge', edgeId: 'gone' },
          label: 'Removed edge',
          description: '',
          available: false,
          unavailableReason: 'Source edge no longer exists.'
        }
      ],
      'Source ID',
      false
    )
  ).toEqual([
    {
      target: { type: 'edge', edgeId: 'gone' },
      label: 'Removed edge',
      reason: 'Source edge no longer exists.'
    }
  ])
  expect(exploration.select({ type: 'edge', edgeId: 'parallel' })).toBe(false)
  expect(exploration.select({ type: 'node', nodeId: 7 })).toBe(true)
  expect(engine.getInteractionState().selectedNodeIds).toEqual([7])
  exploration.destroy()
  engine.destroy()
})

for (const id of [1, 0, ''] as const) {
  test(`edge matches keep typed endpoints for source ID ${JSON.stringify(id)}`, () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id }, { id: 2 }],
        edges: [{ id: 'link', source: String(id), target: '2' }]
      }
    })
    try {
      const outcome = engine.setViewFilters(
        createTableSearchFilters(engine, 'link')
      )
      expect(outcome.ok).toBe(true)
      expect(engine.viewSnapshot().nodes.map((node) => node.id)).toEqual([
        id,
        2
      ])
      expect(engine.viewSnapshot().edges.map((edge) => edge.id)).toEqual([
        'link'
      ])
      const exploration = createGraphExploration(engine)
      try {
        expect(exploration.select({ type: 'node', nodeId: id })).toBe(true)
        expect(engine.getInteractionState().selectedNodeIds).toEqual([id])
        expect(exploration.focus({ type: 'node', nodeId: id })).toBe(true)
        expect(engine.getInteractionState().focusedNodeId).toBe(id)
      } finally {
        exploration.destroy()
      }
    } finally {
      engine.destroy()
    }
  })

  test(`node matches keep connecting alias edge for source ID ${JSON.stringify(id)}`, () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id, label: 'Match' },
          { id: 2, label: 'Match' }
        ],
        edges: [{ id: 'link', source: String(id), target: '2' }]
      }
    })
    try {
      const outcome = engine.setViewFilters(
        createTableSearchFilters(engine, 'Match')
      )
      expect(outcome.ok).toBe(true)
      expect(engine.viewSnapshot().nodes.map((node) => node.id)).toEqual([
        id,
        2
      ])
      expect(engine.viewSnapshot().edges.map((edge) => edge.id)).toEqual([
        'link'
      ])
      const exploration = createGraphExploration(engine)
      try {
        expect(exploration.select({ type: 'edge', edgeId: 'link' })).toBe(true)
        expect(engine.getInteractionState().selectedEdgeIds).toEqual(['link'])
      } finally {
        exploration.destroy()
      }
    } finally {
      engine.destroy()
    }
  })
}
