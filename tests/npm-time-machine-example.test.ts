import type { CustomLayoutResult } from '@graphspotlight/layouts'
import { describe, expect, it } from 'vitest'
import {
  contributions,
  loadHistory,
  monthAt,
  packageNames,
  readHistory,
  spanAt,
  turningPoints,
  wayTo,
  type SavedHistory
} from '../examples/react/npm-time-machine/src/history'

/**
 * app needs a and b, both need shared. From March, a also needs deep. In April,
 * b leaves for a month.
 */
const saved: SavedHistory = {
  name: 'app',
  from: '2019-12',
  versions: ['1.0.0', '1.1.0', null, '2.0.0', '2.1.0', '3.0.0'],
  packages: [
    ['app', [[0]], [0, 0]],
    ['a', [[0]], [90, 0]],
    ['b', [[0, 4], [5]], [0, 90]],
    ['shared', [[0]], [90, 90]],
    ['deep', [[3]], [180, 0]]
  ],
  dependencies: [
    [0, 1, [[0]]],
    [0, 2, [[0, 4], [5]]],
    [1, 3, [[0]]],
    [2, 3, [[0, 4], [5]]],
    [1, 4, [[3]]]
  ]
}
const month = (text: string) => Date.parse(`${text}-01`)

describe('npm time machine: reading a history', () => {
  const history = readHistory(saved)

  it('counts the installed packages of each month', () => {
    expect(history.months.map((time) => new Date(time).toISOString())).toEqual(
      ['2019-12', '2020-01', '2020-02', '2020-03', '2020-04', '2020-05'].map(
        (text) => `${text}-01T00:00:00.000Z`
      )
    )
    expect(history.counts).toEqual([4, 4, 4, 5, 4, 5])
    expect(history.versions).toBe(saved.versions)
  })

  it('keeps every package in its saved place', () => {
    const { positions } = history.layout.run({
      nodes: [],
      edges: []
    } as never) as CustomLayoutResult
    expect(positions).toHaveLength(5)
    expect(positions[4]).toEqual({ id: 'deep', position: { x: 180, y: 0 } })
  })

  it('makes a graph with spans', () => {
    expect(history.graph.nodes.map(({ id }) => id)).toEqual([
      'app',
      'a',
      'b',
      'shared',
      'deep'
    ])
    expect(history.graph.nodes[2]!.data!.spans).toEqual([
      { from: new Date(month('2019-12')), to: new Date(month('2020-04')) },
      { from: new Date(month('2020-05')), to: null }
    ])
    expect(history.graph.edges![4]).toMatchObject({
      id: 'a deep',
      source: 'a',
      target: 'deep',
      directed: true
    })
  })

  it('finds the month and the span of a time', () => {
    expect(monthAt(history, month('2020-03'))).toBe(3)
    expect(monthAt(history, month('2020-03') - 1)).toBe(2)
    expect(monthAt(history, 0)).toBe(0)
    const b = history.graph.nodes[2]!.data!
    expect(spanAt(b, month('2020-04') - 1)).toBe(b.spans[0])
    expect(spanAt(b, month('2020-04'))).toBeUndefined()
    expect(spanAt(b, month('2030-01'))).toBe(b.spans[1])
  })

  it('counts what only one dependency brings along', () => {
    // Without b, shared stays because of a.
    expect(contributions(history, month('2020-03'))).toEqual([
      { name: 'a', count: 2 },
      { name: 'b', count: 1 }
    ])
    // Without b in the graph, shared belongs to a alone.
    expect(contributions(history, month('2020-04'))).toEqual([
      { name: 'a', count: 3 }
    ])
  })

  it('finds the shortest way at a time', () => {
    const time = month('2020-03')
    expect(wayTo(history, 'deep', time)).toEqual(['app', 'a', 'deep'])
    expect(wayTo(history, 'app', time)).toEqual(['app'])
    expect(wayTo(history, 'deep', month('2020-02'))).toEqual([])
    expect(wayTo(history, 'unknown', time)).toEqual([])
  })

  it('lists the largest changes in the order of time', () => {
    const counts = [10, 40, 41, 30, 36, 20, 24]
    expect(turningPoints({ ...history, counts }, 3)).toEqual([
      { index: 1, change: 30 },
      { index: 3, change: -11 },
      { index: 5, change: -16 }
    ])
    // Small steps are not worth a jump.
    expect(turningPoints(history)).toEqual([])
  })
})

describe('npm time machine: saved histories', () => {
  // The first count, the most and the last. Update them with the data.
  const expected = {
    webpack: [6, 271, 62],
    gulp: [24, 283, 141],
    karma: [51, 262, 143],
    eslint: [16, 144, 76],
    mocha: [2, 179, 25],
    express: [2, 70, 68]
  }

  it.each(packageNames)('%s is consistent', async (name) => {
    const history = await loadHistory(name)
    // Vite can serve the file as it is, without the types.
    const { default: file } = (await import(
      `../examples/react/npm-time-machine/src/data/${name}.json`
    )) as { default: SavedHistory }
    const { counts, graph, months } = history

    expect(history.name).toBe(name)
    expect(file.packages[0]!.slice(0, 2)).toEqual([name, [[0]]])
    for (const [, , place] of file.packages)
      expect(place).toEqual([expect.any(Number), expect.any(Number)])
    expect([counts[0], Math.max(...counts), counts.at(-1)]).toEqual(
      expected[name]
    )
    expect(months.every(Number.isFinite)).toBe(true)

    const names = graph.nodes.map(({ id }) => id)
    expect(new Set(names).size).toBe(names.length)
    const pairs = graph.edges!.map(({ id }) => id)
    expect(new Set(pairs).size).toBe(pairs.length)
    for (const [from, to] of file.dependencies) {
      expect(file.packages[from]).toBeDefined()
      expect(file.packages[to]).toBeDefined()
    }

    for (const [, , spans] of [
      ...file.packages.map(([key, list]) => [key, key, list] as const),
      ...file.dependencies
    ]) {
      expect(spans.length).toBeGreaterThan(0)
      let free = 0
      for (const [index, [from, to]] of spans.entries()) {
        expect(from).toBeGreaterThanOrEqual(free)
        if (to === undefined) {
          // Only the last span is open.
          expect(index).toBe(spans.length - 1)
          expect(from).toBeLessThan(months.length)
        } else {
          expect(to).toBeGreaterThan(from)
          expect(to).toBeLessThan(months.length)
          free = to + 1
        }
      }
    }

    // Every installed package can be reached, and no other one.
    for (const index of [0, Math.floor(months.length / 2), months.length - 1]) {
      const time = months[index]!
      const reached = graph.nodes.filter(
        ({ id }) => wayTo(history, String(id), time).length > 0
      )
      expect(reached.map(({ id }) => id)).toEqual(
        graph.nodes
          .filter(({ data }) => spanAt(data!, time))
          .map(({ id }) => id)
      )
    }
  })
})
