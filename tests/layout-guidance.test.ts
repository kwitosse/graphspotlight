import { describe, expect, it } from 'vitest'
import {
  compareGuidance,
  createGuidanceFixture,
  guidanceSeeds,
  guidanceShapes,
  measureGuidance,
  runGuidanceLayout,
  type GuidancePoint,
  type GuidanceShape
} from '../apps/storybook/src/recipes/layout-guidance'

const shapes = Object.keys(guidanceShapes) as GuidanceShape[]
const point = (id: string, x: number, y = 0): GuidancePoint => ({
  id,
  position: { x, y }
})

describe('seeded layout guidance', () => {
  it('uses the same initial nodes and all 36 geometry pairs across each seed and layout', () => {
    for (const seed of guidanceSeeds) {
      const first = compareGuidance('star', seed)
      for (const shape of shapes) {
        const run = compareGuidance(shape, seed)
        expect(run).toEqual(compareGuidance(shape, seed))
        expect(run.graph.nodes).toEqual(first.graph.nodes)
        expect(run.results).toHaveLength(3)
        for (const { positions, quality } of run.results) {
          expect(new Set(positions.map(({ id }) => id))).toEqual(
            new Set(run.graph.nodes.map(({ id }) => id))
          )
          expect(quality.pairs).toBe(36)
          expect(Number.isFinite(quality.maxDrift)).toBe(true)
          expect(quality.meanDrift).toBeLessThanOrEqual(quality.maxDrift)
        }
        const fixture = createGuidanceFixture(shape, seed)
        const long = runGuidanceLayout(fixture, 'long')
        runGuidanceLayout(fixture, 'preset')
        runGuidanceLayout(fixture, 'short')
        expect(runGuidanceLayout(fixture, 'long')).toEqual(long)
        expect(run).toEqual(compareGuidance(shape, seed))
      }
    }
    expect(compareGuidance('star', guidanceSeeds[0]).graph.nodes).not.toEqual(
      compareGuidance('star', guidanceSeeds[1]).graph.nodes
    )
  })

  it('keeps the radial hub, the directed tree depths and the cycle ring', () => {
    const seed = guidanceSeeds[0]
    const preset = (shape: GuidanceShape) =>
      runGuidanceLayout(createGuidanceFixture(shape, seed), 'preset').positions
    const [hub, ...spokes] = preset('star')
    expect(hub.id).toBe('1')
    const radii = spokes.map(({ position }) =>
      Math.hypot(position.x - hub.position.x, position.y - hub.position.y)
    )
    expect(radii[0]).toBeGreaterThan(0)
    for (const radius of radii) expect(radius).toBeCloseTo(radii[0], 6)

    const tree = new Map(
      preset('tree').map(({ id, position }) => [id, position])
    )
    const { graph } = createGuidanceFixture('tree', seed)
    for (const { source, target } of graph.edges)
      expect(tree.get(source)!.y).toBeLessThan(tree.get(target)!.y)

    const cycle = preset('cycle')
    const ring = cycle.map(({ position }) => Math.hypot(position.x, position.y))
    expect(ring[0]).toBeGreaterThan(0)
    for (const radius of ring) expect(radius).toBeCloseTo(ring[0], 6)
    expect(cycle.map(({ id }) => id)).toEqual(
      createGuidanceFixture('cycle', seed).graph.nodes.map(({ id }) => id)
    )
    for (const shape of shapes)
      expect(compareGuidance(shape, seed).results[2].quality.overlaps).toBe(0)
  })

  it('counts boundary touch as clear and matches drift by ID', () => {
    const start = [point('a', 0), point('b', 40), point('c', 80)]
    expect(
      measureGuidance(start, [point('c', 78), point('b', 38), start[0]])
    ).toEqual({
      pairs: 3,
      overlaps: 0,
      meanDrift: 4 / 3,
      maxDrift: 2
    })
    expect(
      measureGuidance(start, [start[0], point('b', 37), point('c', 74)])
        .overlaps
    ).toBe(2)
    expect(measureGuidance([], [])).toEqual({
      pairs: 0,
      overlaps: 0,
      meanDrift: 0,
      maxDrift: 0
    })
    expect(measureGuidance([point('a', 0)], [point('a', 3, 4)])).toEqual({
      pairs: 0,
      overlaps: 0,
      meanDrift: 5,
      maxDrift: 5
    })
    expect(() => measureGuidance(start, [])).toThrow('one position')
    expect(() =>
      measureGuidance(start, [start[0], start[1], start[1]])
    ).toThrow('one position')
    expect(() =>
      measureGuidance(start, [start[0], start[1], point('c', Infinity)])
    ).toThrow('finite position')
  })

  it('bounds seeds and refuses an unknown shape or variant', () => {
    for (const seed of [-1, 2 ** 32, 1.5, NaN])
      expect(() => createGuidanceFixture('star', seed)).toThrow(RangeError)
    for (const seed of [0, 2 ** 32 - 1])
      expect(compareGuidance('cycle', seed).graph.nodes).toHaveLength(9)
    expect(() =>
      createGuidanceFixture('constructor' as GuidanceShape, 0)
    ).toThrow(RangeError)
    expect(() =>
      runGuidanceLayout(createGuidanceFixture('star', 0), 'auto' as never)
    ).toThrow(RangeError)
  })
})
