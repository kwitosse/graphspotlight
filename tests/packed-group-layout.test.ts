import { createGraphStore } from '@graphspotlight/core'
import type { GraphViewGroup } from '@graphspotlight/engine'
import { describe, expect, it } from 'vitest'
import {
  frameGroupInventory,
  packGroupInventory,
  type PackedGroupLayout
} from '../apps/storybook/src/recipes/packed-group-layout.js'

const nodes = createGraphStore({
  nodes: [
    { id: 'heavy', data: 36, position: { x: 10, y: -20 } },
    { id: 7, data: 9, position: { x: 100, y: 60 } },
    { id: 'tiny', data: Number.MIN_VALUE },
    { id: 'invalid', data: Number.NaN },
    { id: 'ungrouped', data: Number.MAX_VALUE },
    ...Array.from({ length: 35 }, (_, index) => ({
      id: 'node-' + index,
      data: 1 + (index % 12)
    }))
  ]
}).snapshot().nodes

const groups: GraphViewGroup[] = [
  { id: 'root', nodeIds: ['heavy', '7', 'tiny', 'missing', 'invalid'] },
  { id: 'nested', parentId: 'root', nodeIds: ['node-0', 'node-1'] },
  { id: 'nested-again', parentId: 'nested', nodeIds: ['node-2'] },
  { id: 'empty', parentId: 'root' },
  { id: 'dense', nodeIds: nodes.slice(8).map(({ id }) => id) }
]

const weight = (node: (typeof nodes)[number]) => node.data ?? 1

function checkBounds(layout: PackedGroupLayout) {
  for (const [index, circle] of layout.circles.entries()) {
    expect(Math.hypot(circle.x, circle.y) + circle.radius).toBeLessThan(
      layout.radius
    )
    expect(circle.radius).toBeGreaterThan(0)
    for (const sibling of layout.circles.slice(index + 1))
      expect(
        Math.hypot(circle.x - sibling.x, circle.y - sibling.y)
      ).toBeGreaterThan(circle.radius + sibling.radius)
    if (circle.kind === 'group') checkBounds(circle.layout)
  }
}

describe('packed group inventory', () => {
  it('contains all descendants and separates siblings in a dense, nested forest', () => {
    const result = packGroupInventory(nodes, groups, weight)
    expect(result.memberCount).toBe(39)
    checkBounds(result)

    const shuffledGroups = groups.toReversed().map((group) => ({
      ...group,
      nodeIds: group.nodeIds?.toReversed()
    }))
    expect(
      packGroupInventory(nodes.toReversed(), shuffledGroups, weight)
    ).toEqual(result)
  })

  it('uses proportional item areas, retains original IDs and marks minimum-size items', () => {
    const result = packGroupInventory(nodes, groups, weight)
    const root = result.circles.find(({ id }) => id === 'root')
    if (root?.kind !== 'group') throw new Error('Missing root group.')
    const leaf = (id: string | number) => {
      const circle = root.layout.circles.find(
        (item) => item.kind === 'node' && item.id === id
      )
      if (circle?.kind !== 'node') throw new Error('Missing leaf ' + id)
      return circle
    }
    expect(leaf('heavy').radius ** 2 / leaf(7).radius ** 2).toBeCloseTo(4)
    expect(leaf(7)).toMatchObject({ id: 7, weight: 9 })
    expect(leaf('tiny')).toMatchObject({
      weight: Number.MIN_VALUE,
      minimumSize: true
    })
    expect(leaf('invalid').weight).toBe(1)
    expect(root.layout.circles.find(({ id }) => id === 'empty')).toMatchObject({
      kind: 'group',
      memberCount: 0,
      layout: { circles: [], memberCount: 0 }
    })
    const equal = packGroupInventory(nodes, groups).circles.find(
      ({ id }) => id === 'root'
    )
    if (equal?.kind !== 'group') throw new Error('Missing root group.')
    expect(
      equal.layout.circles
        .filter(({ kind }) => kind === 'node')
        .map(({ radius }) => radius)
    ).toEqual([1, 1, 1, 1])
  })

  it('fits an empty or tiny frame and normalizes extreme finite weights', () => {
    const empty = packGroupInventory([], [])
    expect(empty.circles).toEqual([])
    expect(frameGroupInventory(empty, 0, 5).scale).toBe(0)
    expect(Number.isFinite(frameGroupInventory(empty, 100, 100).scale)).toBe(
      true
    )
    const extreme = packGroupInventory(
      nodes,
      [{ id: 'weights', nodeIds: ['ungrouped', 'tiny'] }],
      weight
    )
    checkBounds(extreme)
    const frame = frameGroupInventory(extreme, 180, 90)
    const root = frame.project(extreme.circles[0])
    expect(root.y - root.radius).toBeGreaterThanOrEqual(8)
    expect(root.y + root.radius).toBeLessThanOrEqual(82)
  })
})
