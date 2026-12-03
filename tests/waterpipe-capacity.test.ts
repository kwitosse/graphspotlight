import { expect, it } from 'vitest'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type EdgePathGeometry,
  type RenderEdge,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  computeCapacityScene,
  waterpipeCapacityVisuals
} from '../apps/storybook/src/recipes/waterpipe-capacity.js'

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

it('includes a single closed source pipe in the directed cut', () => {
  const scene = computeCapacityScene({ sa: 0 })
  expect(scene.totalFlow).toBe(3)
  expect(scene.cutCapacity).toBe(3)
  expect(scene.pipes.filter(({ inCut }) => inCut).map(({ id }) => id)).toEqual([
    'sa',
    'bt'
  ])
  expect(scene.pipes.find(({ id }) => id === 'sa')).toMatchObject({
    capacity: 0,
    flow: 0,
    utilization: 0
  })
})

it('includes both closed source pipes in the directed cut at zero total flow', () => {
  const scene = computeCapacityScene({ sa: 0, sb: 0 })
  expect(scene.totalFlow).toBe(0)
  expect(scene.cutCapacity).toBe(0)
  expect(scene.pipes).toHaveLength(5)
  expect(
    scene.pipes.every(
      ({ flow, utilization }) => flow === 0 && utilization === 0
    )
  ).toBe(true)
  expect(scene.pipes.map(({ capacity }) => capacity)).toEqual([0, 0, 4, 3, 2])
  expect(scene.pipes.filter(({ inCut }) => inCut).map(({ id }) => id)).toEqual([
    'sa',
    'sb'
  ])
})

it('keeps the direction arrow in the SVG primitives for a closed pipe', () => {
  const geometry: EdgePathGeometry = {
    kind: 'line',
    source: { x: 20, y: 25 },
    target: { x: 140, y: 25 },
    arrowFrom: { x: 20, y: 25 },
    label: { x: 80, y: 25 }
  }
  const edge: RenderEdge<{ utilization: number }> = {
    id: 'sa',
    key: 'sa',
    sourceId: 'S',
    targetId: 'A',
    sourceKey: 'S',
    targetKey: 'A',
    sourcePoint: geometry.source,
    targetPoint: geometry.target,
    directed: true,
    attributes: {},
    style: { ...DEFAULT_RENDER_THEME.edge, arrow: { end: true, size: 10 } },
    data: { utilization: 0 }
  }
  const snapshot: RenderSnapshot<unknown, { utilization: number }> = {
    viewport: createViewport(),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes: [],
    edges: [edge],
    labels: []
  }
  const visual = waterpipeCapacityVisuals.edge(edge, snapshot)!
  const entry = { edge, snapshot, geometry, invalidate() {} }
  const primitives = visual.svg!(entry)
  expect(primitives.map(({ type }) => type)).toEqual([
    'path',
    'path',
    'polygon'
  ])
  expect(primitives[2]).toMatchObject({
    fill: '#f0f7fa',
    points: [[140, 25], expect.any(Array), expect.any(Array)]
  })
  expect(visual.simplified?.svg?.(entry)).toEqual(primitives)
})
