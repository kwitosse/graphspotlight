import { describe, expect, it, vi } from 'vitest'
import { analyzeCriticalPath } from '@graphspotlight/analytics'
import {
  createGraphStore,
  GraphError,
  type GraphId
} from '@graphspotlight/core'

function fixture(
  activities: readonly (readonly [GraphId, number])[],
  links: readonly (readonly [GraphId, GraphId, GraphId, boolean?])[] = []
) {
  return createGraphStore({
    nodes: activities.map(([id, hours]) => ({ id, data: { hours } })),
    edges: links.map(([id, source, target, directed = true]) => ({
      id,
      source,
      target,
      directed
    }))
  }).snapshot()
}

const duration = ({ data }: { readonly data?: { hours: number } }) =>
  data?.hours ?? Number.NaN

describe('analyzeCriticalPath', () => {
  it('matches the reference schedule for competing paths and a disconnected activity', () => {
    const graph = fixture(
      [
        ['release', 1],
        ['review', 6],
        ['archive', 2],
        ['intake', 2],
        ['build', 4]
      ],
      [
        ['build-release', 'build', 'release'],
        ['intake-build', 'intake', 'build'],
        ['review-release', 'review', 'release'],
        ['intake-review', 'intake', 'review']
      ]
    )
    const selectDuration = vi.fn(duration)
    const result = analyzeCriticalPath(graph, { duration: selectDuration })
    expect(result.status).toBe('complete')
    if (result.status !== 'complete') throw new Error('Expected a schedule')

    expect(result.graphVersion).toBe(graph.version)
    expect(result.totalDuration).toBe(9)
    expect(
      result.timings.map(
        ({
          nodeId,
          duration,
          earliestStart,
          earliestFinish,
          latestStart,
          latestFinish,
          slack
        }) => [
          nodeId,
          duration,
          earliestStart,
          earliestFinish,
          latestStart,
          latestFinish,
          slack
        ]
      )
    ).toEqual([
      ['release', 1, 8, 9, 8, 9, 0],
      ['review', 6, 2, 8, 2, 8, 0],
      ['archive', 2, 0, 2, 7, 9, 7],
      ['intake', 2, 0, 2, 0, 2, 0],
      ['build', 4, 2, 6, 4, 8, 2]
    ])
    expect(result.criticalNodeIds).toEqual(['release', 'review', 'intake'])
    expect(result.criticalEdgeIds).toEqual(['review-release', 'intake-review'])
    expect(selectDuration.mock.calls.map(([node]) => node)).toEqual(graph.nodes)
    expect(graph.nodes[4].data?.hours).toBe(4)
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.timings)).toBe(true)
    expect(Object.isFrozen(result.timings[0])).toBe(true)
    expect(Object.isFrozen(result.criticalEdgeIds)).toBe(true)
  })

  it('reports both equal critical paths, exact parallel IDs and only tight links', () => {
    const graph = fixture(
      [
        ['end', 0],
        ['east', 3],
        [1, 2],
        ['west', 3]
      ],
      [
        [9, '1', 'west'],
        ['not-tight', 1, 'end'],
        ['east-end', 'east', 'end'],
        ['parallel', 1, 'west'],
        ['west-end', 'west', 'end'],
        ['start-east', 1, 'east']
      ]
    )
    const result = analyzeCriticalPath(graph, { duration })
    expect(result).toMatchObject({
      status: 'complete',
      totalDuration: 5,
      criticalNodeIds: ['end', 'east', 1, 'west'],
      criticalEdgeIds: [9, 'east-end', 'parallel', 'west-end', 'start-east']
    })
    expect(analyzeCriticalPath(graph, { duration })).toEqual(result)
  })

  it('gives shorter disconnected chains slack against the common finish', () => {
    const graph = fixture(
      [
        ['short-start', 1],
        ['short-finish', 2],
        ['long-start', 4],
        ['long-finish', 2]
      ],
      [
        ['short', 'short-start', 'short-finish'],
        ['long', 'long-start', 'long-finish']
      ]
    )
    expect(analyzeCriticalPath(graph, { duration })).toMatchObject({
      status: 'complete',
      totalDuration: 6,
      timings: [
        { latestStart: 3, latestFinish: 4, slack: 3 },
        { latestStart: 4, latestFinish: 6, slack: 3 },
        { latestStart: 0, latestFinish: 4, slack: 0 },
        { latestStart: 4, latestFinish: 6, slack: 0 }
      ],
      criticalEdgeIds: ['long']
    })
  })

  it('returns a zero-length empty schedule and keeps zero-duration links critical', () => {
    const empty = fixture([])
    const unused = vi.fn(duration)
    expect(analyzeCriticalPath(empty, { duration: unused })).toEqual({
      graphVersion: empty.version,
      status: 'complete',
      totalDuration: 0,
      timings: [],
      criticalNodeIds: [],
      criticalEdgeIds: []
    })
    expect(unused).not.toHaveBeenCalled()
    const zero = fixture(
      [
        ['start', -0],
        ['finish', 0],
        ['isolate', 0]
      ],
      [['dependency', 'start', 'finish']]
    )
    expect(analyzeCriticalPath(zero, { duration })).toMatchObject({
      status: 'complete',
      totalDuration: 0,
      timings: [{ duration: 0, slack: 0 }, { slack: 0 }, { slack: 0 }],
      criticalNodeIds: ['start', 'finish', 'isolate'],
      criticalEdgeIds: ['dependency']
    })
  })

  it('keeps a tight fractional chain critical through both passes', () => {
    const graph = fixture(
      [
        ['a', 0.1],
        ['b', 0.2],
        ['c', 0.3]
      ],
      [
        ['a-b', 'a', 'b'],
        ['b-c', 'b', 'c']
      ]
    )
    const result = analyzeCriticalPath(graph, { duration })
    expect(result).toMatchObject({
      status: 'complete',
      timings: [{ slack: 0 }, { slack: 0 }, { slack: 0 }],
      criticalEdgeIds: ['a-b', 'b-c']
    })
  })

  it.each([
    [0.15, 0.08, 0.23],
    [1, 2 ** -53, 1 + 2 ** -52],
    [2 ** 53, 1, 2 ** 53 + 2]
  ])(
    'keeps a shorter path noncritical with zero displayed slack (durations %s and %s, finish %s)',
    (prefix, durationOfEnd, finish) => {
      const graph = fixture(
        [
          ['short-start', prefix],
          ['short-end', durationOfEnd],
          ['first', finish],
          ['second', finish],
          ['milestone', 0]
        ],
        [
          ['short-link', 'short-start', 'short-end'],
          ['first-link', 'first', 'milestone'],
          ['first-parallel', 'first', 'milestone'],
          ['second-link', 'second', 'milestone']
        ]
      )
      const result = analyzeCriticalPath(graph, { duration })
      if (result.status !== 'complete') throw new Error('Expected a schedule')
      const [start, end] = result.timings
      expect(start.latestFinish).toBeLessThanOrEqual(end.latestStart)
      expect(end.earliestFinish).toBeLessThan(result.totalDuration)
      expect(end.slack).toBe(end.latestStart - end.earliestStart)
      expect(end.slack).toBe(0)
      expect(result.criticalNodeIds).toEqual(['first', 'second', 'milestone'])
      expect(result.criticalEdgeIds).toEqual([
        'first-link',
        'first-parallel',
        'second-link'
      ])
    }
  )

  it('keeps decimal predecessors within the published latest start of their successor', () => {
    const graph = fixture(
      [
        ['A', 0.1],
        ['B', 0.4],
        ['C', 0.1],
        ['independent', 1.1]
      ],
      [
        ['A-C', 'A', 'C'],
        ['B-C', 'B', 'C']
      ]
    )
    const result = analyzeCriticalPath(graph, { duration })
    expect(result.status).toBe('complete')
    if (result.status !== 'complete') throw new Error('Expected a schedule')
    const [a, b, c] = result.timings
    expect(c.latestStart).toBe(1)
    expect(a.latestFinish).toBe(1)
    expect(b.latestFinish).toBe(1)
    expect(result.totalDuration).toBe(1.1)
    for (const timing of result.timings) {
      expect(timing.latestFinish).toBe(timing.latestStart + timing.duration)
      expect(timing.slack).toBe(timing.latestStart - timing.earliestStart)
    }
  })

  it('rounds a latest start down when subtraction would round its finish past the bound', () => {
    const graph = fixture(
      [
        ['predecessor', 0.04],
        ['successor', 0.01],
        ['deadline', 0.12]
      ],
      [['dependency', 'predecessor', 'successor']]
    )
    const result = analyzeCriticalPath(graph, { duration })
    expect(result.status).toBe('complete')
    if (result.status !== 'complete') throw new Error('Expected a schedule')
    const [predecessor, successor] = result.timings
    expect(successor.latestStart).toBe(0.11)
    expect(0.07 + predecessor.duration).toBeGreaterThan(successor.latestStart)
    expect(predecessor.latestStart).toBe(0.06999999999999999)
    expect(predecessor.latestFinish).toBe(predecessor.latestStart + 0.04)
    expect(predecessor.latestFinish).toBeLessThanOrEqual(successor.latestStart)
  })

  it('reports cycles and their blocked descendants without publishing partial times', () => {
    const graph = fixture(
      [
        ['downstream', 1],
        ['a', 0],
        ['start', 1],
        ['b', 0],
        ['independent', 3],
        ['self', 0]
      ],
      [
        ['enter', 'start', 'a'],
        ['a-b', 'a', 'b'],
        ['b-a', 'b', 'a'],
        ['exit', 'b', 'downstream'],
        ['loop', 'self', 'self']
      ]
    )
    expect(analyzeCriticalPath(graph, { duration })).toEqual({
      graphVersion: graph.version,
      status: 'cyclic',
      blockedNodeIds: ['downstream', 'a', 'b', 'self']
    })
  })

  it.each([-1, Number.NaN, Infinity, -Infinity])(
    'rejects invalid activity duration %s even on an isolate',
    (value) => {
      const graph = fixture([
        ['valid', 1],
        [7, value]
      ])
      expect(() => analyzeCriticalPath(graph, { duration })).toThrow(
        expect.objectContaining({
          issues: [
            expect.objectContaining({
              code: 'INVALID_NODE',
              itemId: 7,
              field: 'duration'
            })
          ]
        })
      )
    }
  )

  it('rejects undirected and dangling edges with their exact IDs', () => {
    const graph = fixture(
      [
        ['from', 1],
        ['to', 2]
      ],
      [['undirected', 'from', 'to', false]]
    )
    expect(() => analyzeCriticalPath(graph, { duration })).toThrow(
      expect.objectContaining({
        issues: [
          expect.objectContaining({ itemId: 'undirected', field: 'directed' })
        ]
      })
    )
    const partial = {
      ...graph,
      nodes: graph.nodes.slice(0, 1),
      edges: [{ ...graph.edges[0], id: 'dangling', directed: true }]
    }
    expect(() => analyzeCriticalPath(partial, { duration })).toThrow(
      expect.objectContaining({
        code: 'MISSING_EDGE_TARGET',
        issues: [
          expect.objectContaining({ itemId: 'dangling', field: 'target' })
        ]
      })
    )
  })

  it('distinguishes overflowing path sums from finite disconnected totals', () => {
    const activities = [
      ['from', Number.MAX_VALUE],
      ['to', Number.MAX_VALUE]
    ] as const
    expect(
      analyzeCriticalPath(fixture(activities), { duration })
    ).toMatchObject({
      status: 'complete',
      totalDuration: Number.MAX_VALUE
    })
    const graph = fixture(activities, [['dependency', 'from', 'to']])
    expect(() => analyzeCriticalPath(graph, { duration })).toThrow(GraphError)
    expect(() => analyzeCriticalPath(graph, { duration })).toThrow(
      expect.objectContaining({
        issues: [
          expect.objectContaining({ itemId: 'to', field: 'earliestFinish' })
        ]
      })
    )
  })
})
