import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  captureSavedView,
  restoreSavedView,
  parseSavedView,
  GraphViewAggregationError,
  type GraphViewEdgeAggregation,
  type SavedViewEdgeAggregationCodec
} from '@graphspotlight/engine'
import { projectGroupedInteraction } from '../packages/engine/src/semantic-interaction.js'
type Rel = { type: string; weight: number }
const graph = () => ({
  nodes: [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 100, y: 0 } }
  ],
  edges: [
    { id: 'e1', source: 'a', target: 'b', data: { type: 'http', weight: 2 } },
    { id: 'e2', source: 'a', target: 'b', data: { type: 'http', weight: 3 } },
    { id: 'e3', source: 'a', target: 'b', data: { type: 'queue', weight: 7 } },
    { id: 'e4', source: 'b', target: 'a', data: { type: 'http', weight: 11 } },
    {
      id: 'e5',
      source: 'a',
      target: 'b',
      directed: false,
      data: { type: 'http', weight: 1 }
    },
    {
      id: 'e6',
      source: 'b',
      target: 'a',
      directed: false,
      data: { type: 'http', weight: 4 }
    },
    { id: 'e7', source: 'a', target: 'a', data: { type: 'http', weight: 5 } },
    { id: 'e8', source: 'a', target: 'a', data: { type: 'http', weight: 6 } }
  ]
})
const config = (
  patch: Partial<GraphViewEdgeAggregation<unknown, Rel>> = {}
): GraphViewEdgeAggregation<unknown, Rel> => ({
  id: 'requests',
  key: (edge) => [edge.data!.type],
  weight: (edge) => edge.data!.weight,
  ...patch
})
const fixture = (
  aggregation: GraphViewEdgeAggregation<unknown, Rel> | null = config()
) =>
  createGraphEngine<unknown, Rel>({
    graph: graph(),
    viewEdgeAggregation: aggregation ?? undefined
  })
const proofs = (engine: ReturnType<typeof fixture>) =>
  engine
    .viewSnapshot()
    .provenance.edges.flatMap((p) =>
      p.kind === 'aggregate' && p.aggregation
        ? [{ ...p, aggregation: p.aggregation }]
        : []
    )
const codec: SavedViewEdgeAggregationCodec<unknown, Rel> = {
  id: 'requests-codec',
  encode: () => ({ mode: 'type-and-weight' }),
  decode: (_state, descriptor) => config({ id: descriptor.id })
}
const savedOptions = {
  edgeAggregationCodecs: [codec],
  edgeAggregationCodecId: codec.id
}
describe('semantic original-edge aggregation', () => {
  it('keeps directed/reverse/undirected/self and type buckets distinct with exact contributions', () => {
    const engine = fixture(),
      source = engine.snapshot(),
      view = engine.viewSnapshot(),
      p = proofs(engine)
    expect(view.edges).toHaveLength(5)
    expect(p.map((p) => p.aggregation.count).sort()).toEqual([2, 2, 2])
    expect(p.find((p) => p.sourceEdgeKeys.includes('e1'))!.aggregation).toEqual(
      {
        id: 'requests',
        key: ['http'],
        count: 2,
        sum: 5,
        contributions: [
          { edgeKey: 'e1', weight: 2 },
          { edgeKey: 'e2', weight: 3 }
        ]
      }
    )
    expect(
      p.find((p) => p.sourceEdgeKeys.includes('e5'))!.aggregation.sum
    ).toBe(5)
    expect(
      p.find((p) => p.sourceEdgeKeys.includes('e7'))!.aggregation.sum
    ).toBe(11)
    expect(
      view.edges.filter((e) => e.key === 'e3' || e.key === 'e4')
    ).toHaveLength(2)
    expect(p.reduce((n, p) => n + p.aggregation.count, 0) + 2).toBe(
      source.edges.length
    )
    expect(
      view.edges.find((e) => e.key === p[0].visibleKey)!.data
    ).toBeUndefined()
    expect(Object.isFrozen(p[0].aggregation.contributions[0])).toBe(true)
    expect(engine.snapshot()).toEqual(source)
    expect(source.edges).toHaveLength(8)
    engine.destroy()
  })
  it('uses unit weight and handles empty graphs without callback work', () => {
    const callback = vi.fn(() => []),
      engine = fixture(config({ key: callback, weight: undefined }))
    expect(callback).toHaveBeenCalledTimes(8)
    for (const p of proofs(engine))
      expect(p.aggregation.sum).toBe(p.aggregation.count)
    const empty = createGraphEngine({
      graph: { nodes: [] },
      viewEdgeAggregation: { id: 'empty', key: callback }
    })
    expect(callback).toHaveBeenCalledTimes(8)
    expect(empty.viewSnapshot().edgeAggregationReport).toMatchObject({
      aggregateEdges: 0,
      inputEdges: 0
    })
    engine.destroy()
    empty.destroy()
  })
  it('is deterministic across insertion order and invokes requested callbacks once per eligible edge', () => {
    const key = vi.fn((edge: { data?: Rel }) => [edge.data!.type]),
      weight = vi.fn((edge: { data?: Rel }) => edge.data!.weight)
    const first = fixture(config({ key, weight })),
      raw = graph()
    raw.edges.reverse()
    raw.nodes.reverse()
    const other = createGraphEngine({
      graph: raw,
      viewEdgeAggregation: config()
    })
    expect(proofs(first)).toEqual(proofs(other))
    expect(key).toHaveBeenCalledTimes(8)
    expect(weight).toHaveBeenCalledTimes(8)
    expect(
      key.mock.calls.map((call) => (call[0] as { key?: string }).key)
    ).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8'])
    first.destroy()
    other.destroy()
  })
  it('filters before callbacks and preserves singletons as source records', () => {
    const engine = fixture(),
      key = vi.fn(() => [])
    engine.setViewConfiguration(
      [
        {
          id: 'only-e1',
          kind: 'edge-filter',
          predicate: (edge) => edge.key === 'e1'
        }
      ],
      undefined,
      null,
      config({ key })
    )
    expect(key).toHaveBeenCalledTimes(1)
    expect(engine.viewSnapshot().edges.map((e) => e.key)).toEqual(['e1'])
    expect(engine.viewSnapshot().provenance.edges[0].kind).toBe('source')
    engine.destroy()
  })
  it('accepts typed zero/empty/false/null tuple parts without conflating primitive types', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id: 0 }, { id: '' }],
        edges: Array.from({ length: 8 }, (_, i) => ({
          id: i,
          source: '0',
          target: '',
          data: { part: [0, '0', false, null][Math.floor(i / 2)] }
        }))
      },
      viewEdgeAggregation: { id: 'typed', key: (edge) => [edge.data!.part, ''] }
    })
    const p = engine
      .viewSnapshot()
      .provenance.edges.filter((p) => p.kind === 'aggregate')
    expect(p).toHaveLength(4)
    expect(new Set(p.map((p) => p.visibleKey)).size).toBe(4)
    expect(
      engine
        .viewSnapshot()
        .edges.every((e) => e.source === 0 && e.target === '')
    ).toBe(true)
    engine.destroy()
  })
  it('does not execute caller iterators/toJSON/accessors and copies tuple entries', () => {
    const iterator = vi.fn(() => {
        throw Error('iterator')
      }),
      json = vi.fn(() => {
        throw Error('toJSON')
      }),
      tuple = ['http']
    Object.defineProperty(tuple, Symbol.iterator, { value: iterator })
    Object.defineProperty(tuple, 'toJSON', { get: json })
    const engine = fixture(config({ key: () => tuple }))
    expect(iterator).not.toHaveBeenCalled()
    expect(json).not.toHaveBeenCalled()
    tuple[0] = 'mutated'
    expect(proofs(engine)[0].aggregation.key).toEqual(['http'])
    const getter = vi.fn(() => 'bad'),
      bad: string[] = []
    Object.defineProperty(bad, '0', { get: getter })
    bad.length = 1
    const before = engine.viewSnapshot(),
      result = engine.setViewEdgeAggregation(config({ key: () => bad }))
    expect(result.ok).toBe(false)
    expect(getter).not.toHaveBeenCalled()
    expect(engine.viewSnapshot()).toBe(before)
    engine.destroy()
  })
  it.each([
    () => [NaN],
    () => [Infinity],
    () => [{}],
    () => [1n],
    () => Array(1),
    () => Array(9).fill('x')
  ])('rejects invalid own key data %#', (key) => {
    expect(() => fixture(config({ key: key as never }))).toThrow(
      GraphViewAggregationError
    )
  })
  it('copies configuration without freezing caller callbacks or executing option accessors', () => {
    const key = () => ['original'],
      input = { id: 'owned', key },
      engine = fixture(input)
    input.id = 'changed'
    input.key = () => ['changed']
    expect(engine.getViewConfiguration().edgeAggregation).toMatchObject({
      id: 'owned',
      key
    })
    expect(Object.isFrozen(engine.getViewConfiguration().edgeAggregation)).toBe(
      true
    )
    expect(Object.isFrozen(key)).toBe(false)
    const getter = vi.fn(() => 100),
      invalid = config()
    Object.defineProperty(invalid, 'maxEdges', { get: getter })
    expect(() => engine.setViewEdgeAggregation(invalid)).toThrow(
      GraphViewAggregationError
    )
    expect(getter).not.toHaveBeenCalled()
    engine.destroy()
  })
  it('compensates small contributions deterministically beside large finite weights', () => {
    const engine = fixture(
      config({
        key: () => [],
        weight: (edge) => (edge.key === 'e1' ? 1e12 : 0.0001)
      })
    )
    const summary = proofs(engine).find((p) =>
      p.sourceEdgeKeys.includes('e1')
    )!.aggregation
    expect(summary.count).toBe(3)
    expect(summary.sum).toBe(1000000000000.0002)
    engine.destroy()
  })
  it('bounds the full collision namespace even when filters hide every source node', () => {
    const key = vi.fn(() => []),
      engine = createGraphEngine({
        graph: { nodes: Array.from({ length: 20001 }, (_, id) => ({ id })) },
        viewFilters: [
          { id: 'hide-all', kind: 'node-filter', predicate: () => false }
        ]
      }),
      before = engine.viewSnapshot(),
      result = engine.setViewEdgeAggregation({ id: 'bounded', key })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatchObject({ kind: 'limit' })
    expect(key).not.toHaveBeenCalled()
    expect(engine.viewSnapshot()).toBe(before)
    engine.destroy()
  })
  it.each([NaN, Infinity, undefined, '2', 1e13])(
    'rejects invalid captured weight %s',
    (weight) => {
      expect(() => fixture(config({ weight: () => weight as number }))).toThrow(
        GraphViewAggregationError
      )
    }
  )
  it('validates singleton callbacks and retains signed/negative weights without exact-decimal claims', () => {
    const key = vi.fn(() => []),
      weight = vi.fn(() => -2),
      raw = graph()
    raw.edges = raw.edges.slice(0, 1)
    const engine = createGraphEngine({
      graph: raw,
      viewEdgeAggregation: config({ key, weight })
    })
    expect(key).toHaveBeenCalledTimes(1)
    expect(weight).toHaveBeenCalledTimes(1)
    expect(engine.viewSnapshot().edges[0].key).toBe('e1')
    engine.setViewEdgeAggregation(config({ weight: () => NaN }))
    expect(engine.viewSnapshot().edges[0].key).toBe('e1')
    engine.destroy()
    const negative = fixture(
      config({
        weight: (edge) => (edge.key === 'e1' ? -3 : edge.key === 'e2' ? 3 : 0)
      })
    )
    expect(
      proofs(negative).find((p) => p.sourceEdgeKeys.includes('e1'))!.aggregation
        .sum
    ).toBe(0)
    negative.destroy()
  })
  it('preserves synthetic selection on weight updates but retires it on membership changes', () => {
    const engine = fixture(),
      before = engine.viewSnapshot(),
      id = proofs(engine).find((p) =>
        p.sourceEdgeKeys.includes('e1')
      )!.visibleKey
    engine.setInteractionState({
      selectedEdgeIds: [id, 'e1'],
      focusedEdgeId: id
    })
    engine.store.updateEdgeData('e1', { type: 'http', weight: 20 })
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([id, 'e1'])
    expect(engine.getInteractionState().focusedEdgeId).toBe(id)
    expect(engine.viewSnapshot().view!.version).toBeGreaterThan(
      before.view!.version
    )
    expect(
      proofs(engine).find((p) => p.visibleKey === id)!.aggregation.sum
    ).toBe(23)
    engine.setViewFilters([
      { id: 'e2', kind: 'edge-filter', predicate: (edge) => edge.key !== 'e2' }
    ])
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['e1'])
    expect(engine.getInteractionState().focusedEdgeId).toBeNull()
    engine.setViewFilters([])
    engine.setViewEdgeAggregation(undefined)
    expect(
      projectGroupedInteraction(
        engine.getInteractionState(),
        engine.viewSnapshot()
      ).selectedEdgeIds
    ).toEqual(['e1'])
    engine.destroy()
  })
  it('maps source selection to its unique aggregate without changing source intent', () => {
    const engine = fixture(),
      id = proofs(engine).find((p) =>
        p.sourceEdgeKeys.includes('e1')
      )!.visibleKey
    engine.setInteractionState({ selectedEdgeIds: ['e1'] })
    expect(
      projectGroupedInteraction(
        engine.getInteractionState(),
        engine.viewSnapshot()
      ).selectedEdgeIds
    ).toEqual([id])
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['e1'])
    engine.destroy()
  })
  it('fails synthetic identities colliding with even filtered source records', () => {
    const first = fixture(),
      id = proofs(first)[0].visibleKey,
      raw = graph()
    first.destroy()
    raw.nodes.push({ id, position: { x: 0, y: 0 } })
    const engine = createGraphEngine({
      graph: raw,
      viewFilters: [
        {
          id: 'hide',
          kind: 'node-filter',
          predicate: (node) => node.key !== id
        }
      ]
    })
    const before = engine.viewSnapshot(),
      failed = engine.setViewEdgeAggregation(config())
    expect(failed.ok).toBe(false)
    if (!failed.ok) expect(failed.error).toMatchObject({ kind: 'collision' })
    expect(engine.viewSnapshot()).toBe(before)
    engine.destroy()
  })
  it.each([
    { maxEdges: 1 },
    { maxBuckets: 1 },
    { maxOutputEdges: 1 },
    { maxKeyCharacters: 1 },
    { maxIdentityCharacters: 1 }
  ])('enforces work and identity budgets %j', (budget) => {
    expect(() => fixture(config(budget))).toThrow(GraphViewAggregationError)
  })
  it('bounds retained candidate identities even when every edge would remain a singleton', () => {
    expect(() =>
      fixture(config({ key: (edge) => [edge.key], maxIdentityCharacters: 150 }))
    ).toThrow(/retained-identity/)
  })
  it('rejects projection combinations atomically and preserves config through legacy combined calls', () => {
    const engine = fixture(),
      before = engine.viewSnapshot()
    expect(
      engine.setViewProjection({
        id: 'none',
        terminalNodeIds: [],
        viaNodeIds: [],
        edgeIds: []
      }).ok
    ).toBe(false)
    expect(engine.viewSnapshot()).toBe(before)
    engine.setViewConfiguration([], undefined, null)
    expect(proofs(engine)).toHaveLength(3)
    engine.setViewConfiguration([], undefined, null, null)
    expect(proofs(engine)).toEqual([])
    engine.destroy()
  })

  it('formats a semantic summary or suppresses its primary label', () => {
    const engine = fixture(
      config({ label: (summary) => `Summe: ${summary.sum}` })
    )
    const [proof] = proofs(engine)
    const edge = () =>
      engine.viewSnapshot().edges.find((e) => e.key === proof.visibleKey)
    expect(edge()?.label).toBe(`Summe: ${proof.aggregation.sum}`)
    expect(engine.setViewEdgeAggregation(config({ label: false })).ok).toBe(
      true
    )
    expect(edge()?.label).toBeUndefined()
    expect(edge()?.attributes['graphora:aggregation']).toMatchObject({
      sum: proof.aggregation.sum
    })
    const before = engine.viewSnapshot()
    const beforeConfiguration = engine.getViewConfiguration()
    const failed = engine.setViewEdgeAggregation(
      config({
        label: () => {
          throw new Error('formatter failed')
        }
      })
    )
    expect(failed).toMatchObject({
      ok: false,
      error: { kind: 'callback', field: 'label' }
    })
    expect(engine.viewSnapshot()).toBe(before)
    expect(engine.getViewConfiguration()).toEqual(beforeConfiguration)
    engine.destroy()
  })
  it('short-circuits stale callback work after source mutations and supports explicit recovery', () => {
    const engine = fixture(null),
      key = vi.fn((edge: { data?: Rel }) => {
        engine.store.addEdge({
          id: 'added',
          source: 'a',
          target: 'b',
          data: { type: 'http', weight: 1 }
        })
        return [edge.data!.type]
      }),
      weight = vi.fn(() => 1)
    const failed = engine.setViewEdgeAggregation(config({ key, weight }))
    expect(failed.ok).toBe(false)
    if (!failed.ok) expect(failed.error).toMatchObject({ kind: 'stale' })
    expect(key).toHaveBeenCalledTimes(1)
    expect(weight).not.toHaveBeenCalled()
    expect(engine.getViewState().status).toBe('stale')
    expect(engine.setViewEdgeAggregation(config()).ok).toBe(true)
    expect(proofs(engine).some((p) => p.aggregation.count === 3)).toBe(true)
    engine.destroy()
  })
  it('cannot publish an older candidate after reentrant configuration or destroy', () => {
    for (const destroy of [false, true]) {
      const engine = fixture(null),
        key = vi.fn(() => {
          if (destroy) engine.destroy()
          else engine.setViewEdgeAggregation(undefined)
          return []
        }),
        weight = vi.fn(() => 1)
      const result = engine.setViewEdgeAggregation(config({ key, weight }))
      expect(result.ok).toBe(false)
      expect(key).toHaveBeenCalledTimes(1)
      expect(weight).not.toHaveBeenCalled()
      if (!destroy) {
        expect(engine.getViewConfiguration().edgeAggregation).toBeUndefined()
        engine.destroy()
      }
    }
  })
  it('retains captured callback errors and guards errors following source mutation', () => {
    const engine = fixture(null),
      cause = Error('app callback'),
      key = vi.fn(() => {
        throw cause
      })
    const failed = engine.setViewEdgeAggregation(config({ key }))
    expect(failed.ok).toBe(false)
    if (!failed.ok)
      expect(failed.error).toMatchObject({
        kind: 'callback',
        edgeKey: 'e1',
        field: 'key',
        cause
      })
    const changed = engine.setViewEdgeAggregation(
      config({
        key: () => {
          engine.store.updateEdgeData('e1', { type: 'http', weight: 10 })
          throw cause
        }
      })
    )
    expect(changed.ok).toBe(false)
    if (!changed.ok) expect(changed.error).toMatchObject({ kind: 'stale' })
    engine.destroy()
  })
  it('invalidates pending layout results when aggregation configuration changes', async () => {
    let finish!: (value: { positions: []; bounds: null }) => void
    const engine = createGraphEngine({
      graph: graph(),
      layout: {
        name: 'pending',
        run: () =>
          new Promise((resolve) => {
            finish = resolve
          })
      }
    })
    const pending = engine.runLayout(),
      failed = expect(pending).rejects.toThrow(/stale|view|changed/i)
    engine.setViewEdgeAggregation(config())
    finish({ positions: [], bounds: null })
    await failed
    engine.destroy()
  })
  it('roundtrips app-coded aggregation and synthetic selection; old v1 states disable it', () => {
    const engine = fixture(),
      id = proofs(engine)[0].visibleKey
    expect(() => captureSavedView(engine)).toThrow(/aggregation codec/)
    engine.setInteractionState({ selectedEdgeIds: [id] })
    const state = captureSavedView(engine, savedOptions)
    expect(state.edgeAggregation).toEqual({
      id: 'requests',
      codecId: codec.id,
      config: { mode: 'type-and-weight' }
    })
    expect(parseSavedView(JSON.stringify(state))).toEqual(state)
    engine.setViewEdgeAggregation(undefined)
    restoreSavedView(engine, state, savedOptions)
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([id])
    expect(proofs(engine)).toHaveLength(3)
    const { edgeAggregation: omitted, ...old } = state
    void omitted
    restoreSavedView(
      engine,
      { ...old, interaction: { ...old.interaction, selectedEdgeIds: [] } },
      savedOptions
    )
    expect(engine.getViewConfiguration().edgeAggregation).toBeUndefined()
    engine.destroy()
  })
  it('preflights unknown/invalid/source-mutating codecs before restoring positions or invoking keys', () => {
    const engine = fixture(),
      state = captureSavedView(engine, savedOptions)
    engine.setViewEdgeAggregation(undefined)
    const proposed = {
      ...state,
      sourcePositions: state.sourcePositions.map((p) => ({
        ...p,
        position: { x: 999, y: 999 }
      }))
    }
    const before = engine.snapshot()
    expect(() => restoreSavedView(engine, proposed)).toThrow(
      /unknown aggregation codec/
    )
    expect(engine.snapshot()).toEqual(before)
    const key = vi.fn(() => []),
      bad = {
        ...codec,
        decode: () => {
          engine.store.updateEdgeData('e1', { type: 'http', weight: 12 })
          return config({ key })
        }
      }
    expect(() =>
      restoreSavedView(engine, proposed, {
        ...savedOptions,
        edgeAggregationCodecs: [bad]
      })
    ).toThrow(/preflight/)
    expect(key).not.toHaveBeenCalled()
    expect(engine.store.getNode('a')!.position).toEqual({ x: 0, y: 0 })
    engine.destroy()
  })
  it('does not allow reentrant publication to pass saved-view configuration guards', () => {
    const engine = fixture(),
      state = captureSavedView(engine, savedOptions)
    engine.setViewEdgeAggregation(undefined)
    const dispose = engine.onLifecycle('view:changed', () => {
      dispose()
      engine.setViewEdgeAggregation(undefined)
    })
    expect(() => restoreSavedView(engine, state, savedOptions)).toThrow(
      /prior publication/
    )
    expect(engine.getViewConfiguration().edgeAggregation).toBeUndefined()
    engine.destroy()
  })
})
