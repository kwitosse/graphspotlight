import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  queryGraph,
  projectGraphQuery,
  validateGraphQuery,
  parseGraphQuery,
  stringifyGraphQuery,
  type GraphQueryRecipe
} from '@graphspotlight/analytics'
const fixture = () =>
  createGraphStore({
    nodes: [
      { id: 7, attributes: { team: 'Platform', risk: 3, nullable: null } },
      { id: 'b', attributes: { team: 'Platform' } },
      { id: 'c', attributes: { team: 'Other', risk: '3' } },
      { id: 'd', attributes: { team: 'Other', risk: 1 } }
    ],
    edges: [
      { id: 1, source: 7, target: 'b', directed: true },
      { id: 'parallel', source: 7, target: 'b', directed: true },
      { id: 'bc', source: 'b', target: 'c', directed: true },
      { id: 'cycle', source: 'c', target: 7, directed: true },
      { id: 'dc', source: 'd', target: 'c', directed: false }
    ]
  }).snapshot()
const recipe: GraphQueryRecipe = {
  version: 1,
  scope: 'source',
  where: {
    kind: 'and',
    conditions: [
      { kind: 'attribute', field: 'team', op: 'eq', value: 'Platform' },
      {
        kind: 'or',
        conditions: [
          { kind: 'attribute', field: 'risk', op: 'gte', value: 2 },
          { kind: 'attribute', field: 'risk', op: 'missing' }
        ]
      }
    ]
  },
  hops: { direction: 'out', minDepth: 1, maxDepth: 2 }
}
describe('bounded saved graph queries', () => {
  it('combines typed predicates with exact cyclic and parallel original path identities', () => {
    const source = fixture(),
      result = queryGraph(source, source, recipe)
    expect(result.status).toBe('complete')
    expect(result.matches.map((m) => [m.rootId, m.targetId])).toEqual([
      [7, 'b'],
      [7, 'c'],
      ['b', 'c'],
      ['b', 7],
      ['b', 'd']
    ])
    expect(result.nodeIds).toEqual([7, 'b', 'c', 'd'])
    expect(result.edgeIds).toEqual([1, 'bc', 'cycle', 'dc'])
    expect(result.matches[1].edgeIds).toEqual([1, 'bc'])
    expect(Object.isFrozen(result.recipe.where)).toBe(true)
  })
  it('distinguishes type mismatch, missing, present null and string operations', () => {
    const source = fixture()
    const run = (field: string, op: string, value?: unknown) =>
      queryGraph(source, source, {
        ...recipe,
        where: {
          kind: 'attribute',
          field,
          op,
          ...(op === 'missing' ? {} : { value })
        },
        hops: null
      }).nodeIds
    expect(run('risk', 'eq', 3)).toEqual([7])
    expect(run('risk', 'gte', 2)).toEqual([7])
    expect(run('risk', 'missing')).toEqual(['b'])
    expect(run('nullable', 'eq', null)).toEqual([7])
    expect(run('risk', 'contains', '3')).toEqual(['c'])
  })
  it('uses visible original membership and excludes synthetic output', () => {
    const source = fixture(),
      visible = createGraphStore({
        nodes: [{ id: 7 }, { id: 'b' }, { id: 'synthetic' }],
        edges: [
          { id: 1, source: 7, target: 'b', directed: true },
          { id: 'summary', source: 7, target: 'synthetic' }
        ]
      }).snapshot()
    const result = queryGraph(source, visible, { ...recipe, scope: 'visible' })
    expect(result.nodeIds).toEqual([7, 'b'])
    expect(result.edgeIds).toEqual([1])
    expect(
      projectGraphQuery(queryGraph(source, visible, recipe), source, visible)
        .highlightedNodeIds
    ).toEqual([7, 'b'])
  })
  it('honors incoming orientation and inclusive zero-hop boundaries', () => {
    const source = fixture(),
      where = { kind: 'attribute', field: 'risk', op: 'eq', value: 3 }
    expect(
      queryGraph(source, source, {
        ...recipe,
        where,
        hops: { direction: 'in', minDepth: 1, maxDepth: 1 }
      }).edgeIds
    ).toEqual(['cycle'])
    expect(
      queryGraph(source, source, {
        ...recipe,
        where,
        hops: { direction: 'out', minDepth: 0, maxDepth: 0 }
      }).nodeIds
    ).toEqual([7])
  })
  it('roundtrips descriptors and rejects invalid, cyclic, accessor and excessive input', () => {
    expect(parseGraphQuery(stringifyGraphQuery(recipe))).toEqual(recipe)
    for (const input of [
      { ...recipe, version: 2 },
      { ...recipe, extra: true },
      { ...recipe, where: () => true },
      { ...recipe, hops: { direction: 'out', minDepth: 0, maxDepth: 9 } },
      {
        ...recipe,
        where: {
          kind: 'attribute',
          field: 'x',
          op: 'eq',
          value: 'x'.repeat(257)
        }
      }
    ])
      expect(() => validateGraphQuery(input)).toThrow(TypeError)
    const cyclic: { kind: 'and'; conditions: unknown[] } = {
      kind: 'and',
      conditions: []
    }
    cyclic.conditions.push(cyclic)
    expect(() => validateGraphQuery({ ...recipe, where: cyclic })).toThrow(
      TypeError
    )
    const getter = { ...recipe }
    Object.defineProperty(getter, 'where', {
      get() {
        throw new Error('executed getter')
      }
    })
    expect(() => validateGraphQuery(getter)).toThrow('Invalid v1')
    expect(() => parseGraphQuery(' '.repeat(196609))).toThrow(TypeError)
  })
  it('roundtrips the full 64-condition AST with maximally escaped field/value strings', () => {
    const leaf = {
      kind: 'attribute',
      field: '\0'.repeat(128),
      op: 'eq',
      value: '\0'.repeat(256)
    }
    // 1 root + 3 groups + 48 grouped leaves + 12 direct leaves = 64.
    const where = {
      kind: 'and',
      conditions: [
        ...Array.from({ length: 3 }, () => ({
          kind: 'or',
          conditions: Array.from({ length: 16 }, () => leaf)
        })),
        ...Array.from({ length: 12 }, () => leaf)
      ]
    }
    const maximal = validateGraphQuery({ ...recipe, where })
    const text = stringifyGraphQuery(maximal)
    expect(text.length).toBeGreaterThan(65536)
    expect(text.length).toBeLessThanOrEqual(196608)
    expect(parseGraphQuery(text)).toEqual(maximal)
    expect(() =>
      validateGraphQuery({
        ...recipe,
        where: { ...where, conditions: [...where.conditions, leaf] }
      })
    ).toThrow(TypeError)
    expect(() => parseGraphQuery(' '.repeat(196609))).toThrow(TypeError)
  })
  it('never publishes partial results on input, work, or result caps', () => {
    const source = fixture()
    for (const budget of [
      { maxInputNodes: 2 },
      { maxInputEdges: 2 },
      { maxWork: 10 },
      { maxWork: 40 },
      { maxResults: 2 }
    ]) {
      const result = queryGraph(source, source, recipe, budget)
      expect(result.status).toBe('limited')
      expect(result.nodeIds).toEqual([])
      expect(result.edgeIds).toEqual([])
      expect(result.matches).toEqual([])
      expect(result.work).toBeLessThanOrEqual(budget.maxWork ?? 100000)
    }
    expect(() =>
      queryGraph(source, source, recipe, { maxWork: 100001 })
    ).toThrow(TypeError)
  })
  it('guards cancellation and source/view identity changes, even with reused versions', () => {
    const source = fixture(),
      result = queryGraph(source, source, recipe),
      controller = new AbortController()
    expect(
      projectGraphQuery(result, source, source).highlightedEdgeIds
    ).toEqual(result.edgeIds)
    expect(
      projectGraphQuery(result, { ...source }, source).highlightedEdgeIds
    ).toEqual(result.edgeIds)
    for (const projected of [
      projectGraphQuery(result, fixture(), source),
      projectGraphQuery(result, source, { ...source }),
      projectGraphQuery(result, source, null)
    ])
      expect(projected.highlightedNodeIds).toEqual([])
    controller.abort()
    expect(
      projectGraphQuery(result, source, source, controller.signal)
        .highlightedNodeIds
    ).toEqual([])
    expect(
      queryGraph(source, source, recipe, { signal: controller.signal }).status
    ).toBe('cancelled')
  })
})
