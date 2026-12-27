import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GraphError,
  type GraphSnapshot
} from '@graphspotlight/core'
import {
  findPaths,
  type FindPathsOptions,
  type TraversalDirection
} from '@graphspotlight/analytics'

interface Payment {
  readonly time: number
  readonly amount: number
}
type Payments = GraphSnapshot<unknown, Payment>
type Row = [
  id: string,
  source: string,
  target: string,
  time: number,
  amount?: number
]

const payments = (rows: readonly Row[], directed = true): Payments => {
  const ids = new Set(rows.flatMap(([, source, target]) => [source, target]))
  return createGraphStore<unknown, Payment>({
    nodes: [...ids].map((id) => ({ id })),
    edges: rows.map(([id, source, target, time, amount = 100]) => ({
      id,
      source,
      target,
      directed,
      data: { time, amount }
    }))
  }).snapshot()
}
const inTimeOrder: FindPathsOptions<Payment> = {
  canContinue: (previous, next) => next.data!.time >= previous.data!.time
}
const edges = (
  graph: Payments,
  source: string,
  target: string,
  options?: FindPathsOptions<Payment>
) =>
  findPaths(graph, source, target, options)!.paths.map(({ edgeIds }) =>
    edgeIds.join(' ')
  )

/** Independent reference: tries every sequence of edges. */
function everyPath(
  graph: Payments,
  source: string,
  target: string,
  direction: TraversalDirection,
  maxSteps: number
): string[] {
  const found: string[] = []
  const walk = (node: string, seen: string[], used: number[]) => {
    if (used.length > 0 && node === target) {
      found.push(used.map((e) => graph.edges[e]!.id).join(' '))
      return
    }
    if (used.length === maxSteps) return
    graph.edges.forEach((edge, e) => {
      const last = graph.edges[used.at(-1)!]
      if (used.includes(e) || edge.sourceKey === edge.targetKey) return
      if (last && edge.data!.time < last.data!.time) return
      const ends = new Set<string>()
      if (edge.sourceKey === node && (direction !== 'in' || !edge.directed))
        ends.add(edge.targetKey)
      if (edge.targetKey === node && (direction !== 'out' || !edge.directed))
        ends.add(edge.sourceKey)
      for (const end of ends)
        if (!seen.includes(end) || (end === target && source === target))
          walk(end, [...seen, end], [...used, e])
    })
  }
  walk(source, [source], [])
  return found.sort()
}

describe('findPaths', () => {
  it('follows payments in time order and names the edges', () => {
    const graph = payments([
      ['early', 'b', 'c', 1],
      ['first', 'a', 'b', 2],
      ['late', 'b', 'c', 3]
    ])
    expect(edges(graph, 'a', 'c')).toEqual(['first early', 'first late'])
    expect(findPaths(graph, 'a', 'c', inTimeOrder)).toEqual({
      paths: [{ nodeIds: ['a', 'b', 'c'], edgeIds: ['first', 'late'] }],
      status: 'exhausted',
      edgeVisits: expect.any(Number)
    })
  })

  it('keeps the amount similar and leaves out single edges', () => {
    const graph = payments([
      ['in', 'a', 'b', 1, 1000],
      ['fee', 'b', 'c', 2, 20],
      ['most', 'b', 'c', 3, 950],
      ['old', 'a', 'c', 0, 1000]
    ])
    expect(
      edges(graph, 'a', 'c', {
        edgeFilter: ({ data }) => data!.time > 0,
        canContinue: (previous, next) =>
          next.data!.amount <= previous.data!.amount &&
          next.data!.amount >= previous.data!.amount * 0.9
      })
    ).toEqual(['in most'])
  })

  it('takes a longer way when the shorter one breaks the condition', () => {
    const graph = payments([
      ['ab', 'a', 'b', 5],
      ['bd', 'b', 'd', 1],
      ['bc', 'b', 'c', 6],
      ['cd', 'c', 'd', 7]
    ])
    expect(edges(graph, 'a', 'd', inTimeOrder)).toEqual(['ab bc cd'])
    expect(edges(graph, 'a', 'd', { ...inTimeOrder, maxSteps: 2 })).toEqual([])
  })

  it('finds money that comes back', () => {
    const rows: Row[] = [
      ['ab', 'a', 'b', 1],
      ['bc', 'b', 'c', 2],
      ['ca', 'c', 'a', 3],
      ['ba', 'b', 'a', 0],
      ['aa', 'a', 'a', 4]
    ]
    expect(edges(payments(rows), 'a', 'a', inTimeOrder)).toEqual(['ab bc ca'])
    // Going back over the same undirected edge is no round trip.
    expect(edges(payments([['ab', 'a', 'b', 1]], false), 'a', 'a')).toEqual([])
  })

  it.each(['out', 'in', 'both'] as const)(
    'finds the same paths as trying everything (%s)',
    (direction) => {
      let state = 7
      const random = (below: number) =>
        (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) % below
      let found = 0
      for (let round = 0; round < 150; round++) {
        const graph = createGraphStore<unknown, Payment>({
          nodes: Array.from({ length: 6 }, (_, id) => ({ id: `${id}` })),
          edges: Array.from({ length: 11 }, (_, i) => ({
            id: `e${i}`,
            source: `${random(6)}`,
            target: `${random(6)}`,
            directed: random(3) !== 0,
            data: { time: random(8), amount: 1 }
          }))
        }).snapshot()
        const maxSteps = 1 + random(6)
        const target = `${random(3)}`
        const result = findPaths(graph, '0', target, {
          ...inTimeOrder,
          direction,
          maxSteps,
          maxPaths: 1000
        })!
        const steps = result.paths.map(({ edgeIds }) => edgeIds.length)
        expect(steps).toEqual([...steps].sort((a, b) => a - b))
        expect(result.status).toBe('exhausted')
        expect(
          result.paths.map(({ edgeIds }) => edgeIds.join(' ')).sort()
        ).toEqual(everyPath(graph, '0', target, direction, maxSteps))
        found += steps.length
      }
      expect(found).toBeGreaterThan(100)
    }
  )

  it('stops at its limits', () => {
    // Ten layers of ten nodes, all connected: 10^9 paths.
    const rows: Row[] = []
    for (let layer = 0; layer < 10; layer++)
      for (let a = 0; a < 10; a++)
        for (let b = 0; b < 10; b++)
          rows.push([
            `${layer}-${a}-${b}`,
            layer === 0 ? 'start' : `${layer}/${a}`,
            layer === 9 ? 'end' : `${layer + 1}/${b}`,
            layer
          ])
    const graph = payments(rows)
    const options = { ...inTimeOrder, maxSteps: 10, maxPaths: 25 }
    const some = findPaths(graph, 'start', 'end', options)!
    expect(some.paths).toHaveLength(25)
    expect(some.status).toBe('complete')
    expect(some.edgeVisits).toBeLessThan(20_000)
    const stopped = findPaths(graph, 'start', 'end', {
      ...options,
      maxEdgeVisits: 500
    })!
    expect(stopped.status).toBe('edges')
    expect(stopped.edgeVisits).toBeLessThanOrEqual(500)
  })

  it('still returns short paths when the work budget is small', () => {
    const rows: Row[] = [
      ['am', 'a', 'm', 1],
      ['mz', 'm', 'z', 2]
    ]
    for (let i = 0; i < 100; i++)
      rows.push([`a${i}`, 'a', `n${i}`, 1], [`n${i}`, `n${i}`, 'm', 1])
    const result = findPaths(payments(rows), 'a', 'z', {
      ...inTimeOrder,
      maxEdgeVisits: 60
    })!
    expect(result.status).toBe('edges')
    expect(result.paths[0]!.edgeIds).toEqual(['am', 'mz'])
  })

  it('returns null for a missing node and rejects invalid limits', () => {
    const graph = payments([['ab', 'a', 'b', 1]])
    expect(findPaths(graph, 'a', 'x')).toBeNull()
    for (const options of [
      { maxSteps: 0 },
      { maxPaths: 1001 },
      { maxEdgeVisits: -1 },
      { direction: 'up' as TraversalDirection }
    ])
      expect(() => findPaths(graph, 'a', 'b', options)).toThrow(GraphError)
  })
})
