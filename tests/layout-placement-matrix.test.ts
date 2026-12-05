import { expect, it } from 'vitest'
import {
  compareDefaultLayouts,
  comparePlacementVariants,
  defaultPlacement,
  placementMatrix
} from '../apps/storybook/src/recipes/layout-workbench'

it('reuses the same source and measured geometry in every reproducible variant', () => {
  const original = compareDefaultLayouts()
  const initial = comparePlacementVariants(defaultPlacement)
  for (const { choices } of placementMatrix) {
    for (const { id } of choices) {
      const result = comparePlacementVariants(id)
      expect(result).toEqual(comparePlacementVariants(id))
      expect(result.fixture).toEqual(initial.fixture)
      expect(result.selected.positions.map(({ id }) => id)).toEqual(
        result.fixture.nodes.map(({ id }) => id)
      )
      expect(
        result.selected.positions.every(({ position }) =>
          [position.x, position.y].every(Number.isFinite)
        )
      ).toBe(true)
    }
  }
  expect(
    initial.fixture.edges.map(({ source, target }) => [source, target])
  ).toEqual([
    ['gateway', 'store'],
    ['gateway', 'audit']
  ])
  expect(compareDefaultLayouts()).toEqual(original)
})

it('shows which rank, direction, root or group was supplied', () => {
  const ranks = comparePlacementVariants('type-ranks')
  expect(ranks.baseline.groups).toEqual([
    { label: 'Rank 0', nodeKeys: ['gateway'] },
    { label: 'Rank 1', nodeKeys: ['audit', 'store'] }
  ])
  expect(ranks.selected.groups).toEqual([
    { label: 'Rank 0', nodeKeys: ['gateway'] },
    { label: 'Rank 1', nodeKeys: ['store'] },
    { label: 'Rank 2', nodeKeys: ['audit'] }
  ])
  const rotated = comparePlacementVariants('gateway-right')
  const rerooted = comparePlacementVariants('store-right')
  expect(rotated.baseline.options).toMatchObject({
    rootIds: ['gateway'],
    direction: 'TB'
  })
  expect(rotated.selected.options).toMatchObject({
    rootIds: ['gateway'],
    direction: 'LR'
  })
  expect(rerooted.selected.options).toMatchObject({
    rootIds: ['store'],
    direction: 'LR'
  })
  expect(rerooted.selected.groups[0]).toEqual({
    label: 'Depth 0',
    nodeKeys: ['store']
  })
  const rings = comparePlacementVariants('group-rings')
  expect(rings.selected.groups).toEqual([
    { label: 'Ring 0', nodeKeys: ['gateway', 'store'] },
    { label: 'Ring 1', nodeKeys: ['audit'] }
  ])
  const contour = comparePlacementVariants('compact')
  expect(contour.baseline.options).toMatchObject({ subtreePacking: 'interval' })
  expect(contour.selected.options).toMatchObject({ subtreePacking: 'compact' })
  expect(contour.samePositions).toBe(true)
})
