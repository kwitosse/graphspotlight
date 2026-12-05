import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  computeDensityGrid,
  type DensityGrid
} from '@graphspotlight/layer-density'
import {
  createViewport,
  type GraphRenderer,
  type RenderSnapshot,
  type WorldPoint
} from '@graphspotlight/renderer'
import { densityContourGraph } from '../apps/storybook/src/recipes/density-contour-fixture'
import {
  contourSampleLimit,
  sampleDensity,
  traceDensity
} from '../apps/storybook/src/recipes/density-contours'

function grid(
  points: readonly (readonly [number, number, number])[]
): DensityGrid {
  return {
    worldCellSize: 1,
    nodeCount: points.reduce((sum, [, , value]) => sum + value, 0),
    maxValue: Math.max(0, ...points.map(([, , value]) => value)),
    cells: points.map(([column, row, value]) => ({
      column,
      row,
      value,
      nodeIds: [],
      bounds: { minX: column, minY: row, maxX: column + 1, maxY: row + 1 }
    }))
  }
}

function samples(input: DensityGrid) {
  const result = sampleDensity(input)
  if (result.kind !== 'samples') throw new Error('Expected a sample lattice.')
  return result
}

function fixtureGrid(graph = densityContourGraph()) {
  let frame: RenderSnapshot | undefined
  const renderer: GraphRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render(snapshot) {
      frame = snapshot
    },
    pick: () => null
  }
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({ zoom: 0.75 })
  })
  try {
    engine.render()
    return computeDensityGrid(frame!, { cellSize: 24 })
  } finally {
    engine.destroy()
  }
}

function area(ring: WorldPoint[]) {
  return (
    Math.abs(
      ring.reduce((sum, point, i) => {
        const next = ring[(i + 1) % ring.length]
        return sum + point.x * next.y - next.x * point.y
      }, 0)
    ) / 2
  )
}

describe('host density contour recipe', () => {
  it('interpolates in world units from cell centers and closes at the empty halo', () => {
    const input = { ...grid([[-2, 3, 10]]), worldCellSize: 8 }
    const lattice = samples(input)
    const [ring] = traceDensity(lattice, 2.5)
    expect(ring).toHaveLength(4)
    expect(ring).toEqual(
      expect.arrayContaining([
        { x: -12, y: 22 },
        { x: -6, y: 28 },
        { x: -12, y: 34 },
        { x: -18, y: 28 }
      ])
    )
    expect(traceDensity(lattice, 10)).toEqual([])
    expect(traceDensity(lattice, 11)).toEqual([])
    expect(traceDensity(lattice, 0)).toEqual([])
    const ridge = samples(
      grid([
        [0, 0, 10],
        [1, 0, 10],
        [2, 0, 10]
      ])
    )
    expect(traceDensity(ridge, 10)).toEqual([])
  })

  it('does not close a false hotspot around three cells exactly at the level', () => {
    const graph = {
      nodes: [
        [0, 0],
        [1, 0],
        [0, 1]
      ].flatMap(([column, row]) =>
        Array.from({ length: 4 }, (_, i) => ({
          id: `${column}:${row}:${i}`,
          position: { x: column * 32 + i + 1, y: row * 32 + 1 }
        }))
      ),
      edges: []
    }
    const input = fixtureGrid(graph)
    expect(input.worldCellSize).toBe(32)
    expect(
      input.cells.map(({ column, row, value }) => [column, row, value])
    ).toEqual([
      [0, 0, 4],
      [1, 0, 4],
      [0, 1, 4]
    ])
    // In this square the interpolant is 4 * (1 - x*y). Its interior is below 4.
    expect(traceDensity(samples(input), 4)).toEqual([])
  })

  it('keeps the full square when all four corners are exactly at the level', () => {
    const rings = traceDensity(
      samples(
        grid([
          [0, 0, 4],
          [1, 0, 4],
          [0, 1, 4],
          [1, 1, 4]
        ])
      ),
      4
    )
    expect(rings).toHaveLength(1)
    expect(rings[0]).toHaveLength(4)
    expect(rings[0]).toEqual(
      expect.arrayContaining([
        { x: 0.5, y: 0.5 },
        { x: 1.5, y: 0.5 },
        { x: 0.5, y: 1.5 },
        { x: 1.5, y: 1.5 }
      ])
    )
  })

  it('keeps a hole in an exact plateau and separates plateaus touching at a corner', () => {
    const plateau = Array.from(
      { length: 25 },
      (_, i) => [i % 5, Math.floor(i / 5), i === 12 ? 0 : 4] as const
    )
    expect(
      traceDensity(samples(grid(plateau)), 4)
        .map(area)
        .sort((a, b) => a - b)
    ).toEqual([4, 16])

    const cornerContact = samples(
      grid([
        [0, 0, 4],
        [1, 0, 4],
        [0, 1, 4],
        [1, 1, 4],
        [2, 1, 4],
        [1, 2, 4],
        [2, 2, 4]
      ])
    )
    const rings = traceDensity(cornerContact, 4)
    expect(rings.map(area)).toEqual([1, 1])
    expect(
      rings[0].filter((point) =>
        rings[1].some(({ x, y }) => x === point.x && y === point.y)
      )
    ).toEqual([{ x: 1.5, y: 1.5 }])
  })

  it('resolves both saddle orientations and exact ties consistently', () => {
    const diagonal = (value: number, flipped = false) =>
      samples(
        grid([
          [0, Number(flipped), value],
          [1, Number(!flipped), value]
        ])
      )
    for (const flipped of [false, true]) {
      expect(traceDensity(diagonal(6, flipped), 5)).toHaveLength(2)
      expect(traceDensity(diagonal(12, flipped), 5)).toHaveLength(1)
      expect(traceDensity(diagonal(10, flipped), 5)).toHaveLength(
        flipped ? 2 : 1
      )
    }
  })

  it('preserves separate outlines around an enclosed empty cell', () => {
    const lattice = samples(
      grid([
        [0, 0, 10],
        [1, 0, 10],
        [2, 0, 10],
        [0, 1, 10],
        [2, 1, 10],
        [0, 2, 10],
        [1, 2, 10],
        [2, 2, 10]
      ])
    )
    const rings = traceDensity(lattice, 5)
    expect(rings.map((ring) => ring.length).sort((a, b) => a - b)).toEqual([
      4, 12
    ])
    expect(rings.find((ring) => ring.length === 4)).toEqual(
      expect.arrayContaining([
        { x: 1, y: 1.5 },
        { x: 2, y: 1.5 },
        { x: 1.5, y: 1 },
        { x: 1.5, y: 2 }
      ])
    )
  })

  it('traces the deterministic graph twice and keeps the gap clear as levels rise', () => {
    expect(densityContourGraph()).toEqual(densityContourGraph())
    const input = fixtureGrid()
    expect(input.worldCellSize).toBe(32)
    expect(input.maxValue).toBe(18)
    expect(input.cells.some(({ column }) => column === 0)).toBe(false)
    const lattice = samples(input)
    const outer = traceDensity(lattice, 4)
    const cores = traceDensity(lattice, 8)
    expect(outer).toHaveLength(2)
    expect(cores).toHaveLength(2)
    for (const rings of [outer, cores]) {
      expect(rings.some((ring) => ring.every(({ x }) => x < 0))).toBe(true)
      expect(rings.some((ring) => ring.every(({ x }) => x > 0))).toBe(true)
    }
    const higher = traceDensity(lattice, 12)
    expect(higher).toHaveLength(1)
    expect(higher[0].every(({ x }) => x < 0)).toBe(true)
    expect(traceDensity(lattice, 20)).toEqual([])
    const reversed = samples({ ...input, cells: [...input.cells].reverse() })
    expect(traceDensity(reversed, 4)).toEqual(outer)
    expect(traceDensity(samples(fixtureGrid()), 8)).toEqual(cores)
  })

  it('bounds allocation including the halo, even with few occupied cells', () => {
    expect(
      samples(
        grid([
          [0, 0, 1],
          [61, 29, 1]
        ])
      ).values
    ).toHaveLength(contourSampleLimit)
    expect(
      sampleDensity(
        grid([
          [0, 0, 1],
          [62, 29, 1]
        ])
      )
    ).toEqual({
      kind: 'budget'
    })
    expect(
      sampleDensity(
        grid([
          [-1_000_000, 0, 1],
          [1_000_000, 0, 1]
        ])
      )
    ).toEqual({
      kind: 'budget'
    })
    expect(sampleDensity(grid([[0, 0, 0]]))).toEqual({ kind: 'empty' })
  })
})
