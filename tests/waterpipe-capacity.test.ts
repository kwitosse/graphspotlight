import { expect, it } from 'vitest'
import { computeCapacityScene } from '../apps/storybook/src/recipes/waterpipe-capacity.js'

it('recomputes the directed bottleneck while keeping the same nodes and links', () => {
  const initial = computeCapacityScene()
  expect(initial.pipes.map(({ capacity }) => capacity)).toEqual([6, 5, 4, 3, 2])
  expect(initial.pipes.map(({ flow }) => flow)).toEqual([4, 3, 4, 3, 0])
  expect(initial.totalFlow).toBe(7)
  expect(initial.cutCapacity).toBe(7)
  expect(
    initial.pipes.filter(({ inCut }) => inCut).map(({ id }) => id)
  ).toEqual(['at', 'bt'])

  const edited = computeCapacityScene({ sa: 2 })
  expect(edited.totalFlow).toBe(5)
  expect(edited.cutCapacity).toBe(5)
  expect(edited.pipes.filter(({ inCut }) => inCut).map(({ id }) => id)).toEqual(
    ['sa', 'bt']
  )
  expect(
    edited.pipes.map(({ flow, capacity, utilization }) => [
      flow,
      capacity,
      utilization
    ])
  ).toEqual([
    [2, 2, 100],
    [3, 5, 60],
    [2, 4, 50],
    [3, 3, 100],
    [0, 2, 0]
  ])
  expect(edited.nodes).toEqual(initial.nodes)
  const topology = ({ pipes }: typeof initial) =>
    pipes.map(({ id, source, target, directed }) => [
      id,
      source,
      target,
      directed
    ])
  expect(topology(edited)).toEqual(topology(initial))
  expect(computeCapacityScene()).toEqual(initial)
})

it('keeps zero-capacity links in the scene with empty Waterpipe fills', () => {
  const scene = computeCapacityScene({ sa: 0, sb: 0 })
  expect(scene.totalFlow).toBe(0)
  expect(scene.cutCapacity).toBe(0)
  expect(scene.pipes).toHaveLength(5)
  expect(
    scene.pipes.every(
      ({ flow, utilization, inCut }) =>
        flow === 0 && utilization === 0 && !inCut
    )
  ).toBe(true)
  expect(scene.pipes.map(({ capacity }) => capacity)).toEqual([0, 0, 4, 3, 2])
})
