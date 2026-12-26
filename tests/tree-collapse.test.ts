import { describe, expect, it } from 'vitest'
import type { GraphId } from '@graphspotlight/core'
import {
  createGraphEngine,
  createTreeCollapseFilter,
  getTreeBranches,
  startInitialLayout
} from '@graphspotlight/engine'
import {
  updateGraphPresentation,
  type GraphPresentation
} from '@graphspotlight/engine/internal'

const engineFor = (edges: readonly (readonly [GraphId, GraphId])[]) =>
  createGraphEngine({
    graph: {
      nodes: [...new Set(edges.flat())].map((id) => ({ id })),
      edges: edges.map(([source, target], i) => ({
        id: `e${i}`,
        source,
        target
      }))
    }
  })
const visible = (
  engine: ReturnType<typeof engineFor>,
  collapsed: readonly GraphId[]
) => {
  engine.setViewFilters([createTreeCollapseFilter(collapsed)])
  return engine.viewSnapshot().nodes.map(({ id }) => id)
}

describe('tree collapse', () => {
  it('hides all descendants and counts them', () => {
    const engine = engineFor([
      [1, 2],
      [2, 3],
      [3, 4],
      [1, 5]
    ])
    expect(visible(engine, [2])).toEqual([1, 2, 5])
    expect(visible(engine, [])).toEqual([1, 2, 3, 4, 5])
    expect(getTreeBranches(engine.snapshot(), ['2'])).toEqual([
      { id: 1, key: '1', label: '1', collapsed: false, hiddenCount: 0 },
      { id: 2, key: '2', label: '2', collapsed: true, hiddenCount: 2 },
      { id: 3, key: '3', label: '3', collapsed: false, hiddenCount: 0 }
    ])
  })

  it('reads edges from child to parent on request', () => {
    const engine = engineFor([
      ['employee', 'lead'],
      ['lead', 'boss']
    ])
    engine.setViewFilters([
      createTreeCollapseFilter(['lead'], { traversal: 'incoming' })
    ])
    expect(engine.viewSnapshot().nodes.map(({ id }) => id)).toEqual([
      'lead',
      'boss'
    ])
    expect(
      getTreeBranches(engine.snapshot(), [], 'incoming').map(({ id }) => id)
    ).toEqual(['lead', 'boss'])
  })

  it('keeps a shared node while another parent is open', () => {
    const engine = engineFor([
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'shared'],
      ['c', 'shared']
    ])
    expect(visible(engine, ['b'])).toContain('shared')
    expect(visible(engine, ['b', 'c'])).not.toContain('shared')
  })

  it('never hides a whole cycle and ignores self-loops', () => {
    const engine = engineFor([
      ['a', 'a'],
      ['a', 'b'],
      ['b', 'c'],
      ['c', 'a']
    ])
    expect(visible(engine, [])).toEqual(['a', 'b', 'c'])
    expect(visible(engine, ['a'])).toEqual(['a'])
  })

  it('follows a graph that changes under the same filter', () => {
    const engine = engineFor([['a', 'b']])
    visible(engine, ['a'])
    engine.store.addNode({ id: 'c' })
    engine.store.addEdge({ id: 'new', source: 'b', target: 'c' })
    expect(engine.viewSnapshot().nodes.map(({ id }) => id)).toEqual(['a'])
  })
})

it('arranges a graph without positions so that group boxes stay apart', async () => {
  const ids = Array.from({ length: 24 }, (_, i) => `n${i}`)
  const groups = [
    { id: 'outer', nodeIds: ids.slice(0, 3) },
    { id: 'inner', parentId: 'outer', nodeIds: ids.slice(3, 8) },
    { id: 'other', nodeIds: ids.slice(8, 16) }
  ]
  const engine = createGraphEngine({
    graph: {
      nodes: ids.map((id) => ({ id })),
      edges: ids.map((id, i) => ({
        id: `e${i}`,
        source: id,
        target: ids[(i * 7 + 5) % ids.length]!
      }))
    },
    viewGroups: { groups }
  })
  await startInitialLayout(engine)!.finished
  const at = new Map(
    engine.snapshot().nodes.map(({ id, position }) => [id, position!])
  )
  expect(at.size).toBe(24)
  const box = (members: string[], room: number) => {
    const points = members.map((id) => at.get(id)!)
    return {
      left: Math.min(...points.map(({ x }) => x)) - room,
      right: Math.max(...points.map(({ x }) => x)) + room,
      top: Math.min(...points.map(({ y }) => y)) - room,
      bottom: Math.max(...points.map(({ y }) => y)) + room
    }
  }
  const outer = box(ids.slice(0, 8), 64)
  const other = box(ids.slice(8, 16), 40)
  const overlaps = (a: typeof outer, b: typeof outer) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  expect(overlaps(outer, other)).toBe(false)
  for (const id of ids.slice(16)) {
    expect(overlaps(outer, box([id], 12))).toBe(false)
    expect(overlaps(other, box([id], 12))).toBe(false)
  }
})

describe('presentation', () => {
  it('changes groups together with the other view inputs', () => {
    const engine = engineFor([
      ['a', 'b'],
      ['b', 'c']
    ])
    const presentation: GraphPresentation = {
      viewGroups: {
        groups: [{ id: 'g', label: 'G', nodeIds: ['b', 'c'] }],
        collapsedGroupIds: ['g']
      }
    }
    expect(updateGraphPresentation(engine, {}, presentation).errors).toEqual([])
    expect(
      engine.viewSnapshot().nodes.map(({ id, label }) => label ?? id)
    ).toEqual(['a', 'G'])
  })

  it('follows an edge filter in front of a closed branch', () => {
    const engine = engineFor([
      ['a', 'b'],
      ['b', 'c']
    ])
    engine.setViewFilters([
      {
        id: 'cut',
        kind: 'edge-filter',
        enabled: false,
        predicate: (edge) => edge.id !== 'e0'
      },
      createTreeCollapseFilter(['a'])
    ])
    const shown = () => engine.viewSnapshot().nodes.map(({ id }) => id)
    expect(shown()).toEqual(['a'])
    engine.setViewFilterEnabled('cut', true)
    expect(shown()).toEqual(['a', 'b', 'c'])
    engine.setViewFilterEnabled('cut', false)
    expect(shown()).toEqual(['a'])
  })
})
