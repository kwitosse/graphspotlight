import { describe, expect, it } from 'vitest'
import {
  bridgeHiddenNodes,
  createGraphEngine,
  captureSavedView,
  restoreSavedView,
  parseSavedView,
  projectionViewEdgeId,
  GraphViewProjectionError,
  type GraphViewProjection,
  type SavedViewFilterCodec
} from '@graphspotlight/engine'
import { projectGroupedInteraction } from '../packages/engine/src/semantic-interaction.js'

const graph = () => ({
  nodes: ['a', 'b', 'c', 'q', 't'].map((id) => ({
    id,
    data: { id },
    position: { x: 0, y: 0 }
  })),
  edges: [
    { id: 'aq', source: 'a', target: 'q' },
    { id: 'aq2', source: 'a', target: 'q' },
    { id: 'qb', source: 'q', target: 'b' },
    { id: 'qc', source: 'q', target: 'c' },
    { id: 'qt', source: 'q', target: 't' },
    { id: 'tb', source: 't', target: 'b' },
    { id: 'tq', source: 't', target: 'q' },
    { id: 'qq', source: 'q', target: 'q' },
    { id: 'ab', source: 'a', target: 'b' }
  ]
})
const filter = {
  id: 'services',
  kind: 'node-filter' as const,
  predicate: (node: { id: string | number }) =>
    !['q', 't'].includes(String(node.id))
}
const config = (
  overrides: Partial<GraphViewProjection> = {}
): GraphViewProjection => ({
  id: 'services-through-queues',
  terminalNodeIds: ['a', 'b', 'c'],
  viaNodeIds: ['q', 't'],
  edgeIds: ['aq', 'aq2', 'qb', 'qc', 'qt', 'tb', 'tq', 'qq'],
  ...overrides
})
const fixture = (projection: GraphViewProjection | undefined = config()) =>
  createGraphEngine({
    graph: graph(),
    viewFilters: [filter],
    viewProjection: projection
  })
const proofs = (engine: ReturnType<typeof fixture>) =>
  engine.viewSnapshot().provenance.edges.filter((p) => p.kind === 'projection')
const codec: SavedViewFilterCodec = {
  id: 'services',
  encode: () => null,
  decode: () => filter
}
const savedOptions = {
  codecs: [codec],
  filterCodecIds: { services: 'services' }
}

describe('authorized virtual service relationships', () => {
  it('rejects opaque prototypes and accessors without evaluating configuration code', () => {
    let reads = 0
    const accessor = Object.defineProperty(config(), 'id', {
      get() {
        reads++
        return 'changing'
      }
    })
    const arrayAccessor = config({
      terminalNodeIds: Object.defineProperty(['a', 'b', 'c'], '0', {
        get() {
          reads++
          return 'a'
        }
      })
    })
    for (const invalid of [
      accessor,
      arrayAccessor,
      Object.create(config()),
      { ...config(), [Symbol('unknown')]: true }
    ]) {
      expect(() => fixture(invalid)).toThrow(GraphViewProjectionError)
    }
    expect(reads).toBe(0)
  })
  it('bounds ID reads by array length rather than invoking a caller iterator', () => {
    let iteratorCalls = 0
    const terminals = ['a', 'b', 'c']
    Object.defineProperty(terminals, Symbol.iterator, {
      value() {
        iteratorCalls++
        throw new Error('Caller iterator must not execute')
      }
    })
    const engine = fixture(config({ terminalNodeIds: terminals }))
    expect(iteratorCalls).toBe(0)
    expect(proofs(engine)).toHaveLength(2)
    expect(engine.getViewConfiguration().projection!.terminalNodeIds).toEqual([
      'a',
      'b',
      'c'
    ])
    engine.destroy()
  })
  it('invalidates pending layout work when projection evidence changes', async () => {
    let finish!: (value: { positions: []; bounds: null }) => void
    const engine = createGraphEngine({
      graph: graph(),
      viewFilters: [filter],
      layout: {
        name: 'pending',
        run: () =>
          new Promise((resolve) => {
            finish = resolve
          })
      }
    })
    const pending = engine.runLayout()
    const rejected = expect(pending).rejects.toThrow(/stale|changed|view/i)
    engine.setViewProjection(config())
    finish({ positions: [], bounds: null })
    await rejected
    expect(proofs(engine)).toHaveLength(2)
    engine.destroy()
  })
  it('rejects reentrant projection setters inside filters without publishing either candidate', () => {
    const engine = fixture(),
      before = engine.viewSnapshot()
    const result = engine.setViewFilters([
      {
        id: 'reentrant',
        kind: 'node-filter',
        predicate: () => {
          engine.setViewProjection(undefined)
          return true
        }
      }
    ])
    expect(result.ok).toBe(false)
    expect(engine.viewSnapshot()).toBe(before)
    expect(engine.getViewConfiguration().projection?.id).toBe(config().id)
    engine.destroy()
  })
  it('reports stale source evidence after deletion and recovers only with explicit new authorization', () => {
    const engine = fixture(),
      version = engine.snapshot().version
    engine.store.removeEdge('aq')
    expect(engine.snapshot().version).toBe(version + 1)
    expect(engine.getViewState().status).toBe('stale')
    expect(() => engine.viewSnapshot()).toThrow(/stale/)
    const repaired = engine.setViewProjection(
      config({ edgeIds: config().edgeIds.filter((id) => id !== 'aq') })
    )
    expect(repaired.ok).toBe(true)
    expect(proofs(engine)[0].sourceEdgeKeys[0]).toBe('aq2')
    engine.destroy()
  })
  it('guards saved-view projection against reentrant configuration publication', () => {
    const engine = fixture(),
      saved = captureSavedView(engine, savedOptions)
    engine.setViewProjection(undefined)
    const unsubscribe = engine.onLifecycle('view:changed', () => {
      unsubscribe()
      engine.setViewProjection(undefined)
    })
    expect(() => restoreSavedView(engine, saved, savedOptions)).toThrow(
      /prior publication/
    )
    expect(engine.getViewConfiguration().projection).toBeUndefined()
    engine.destroy()
  })
  it('keeps direct edges and adds separate synthetic edges with exact shortest original witnesses', () => {
    const engine = fixture(),
      source = engine.snapshot(),
      view = engine.viewSnapshot()
    expect(view.nodes.map((n) => n.key)).toEqual(['a', 'b', 'c'])
    expect(view.edges.map((e) => e.id)).toEqual([
      'ab',
      projectionViewEdgeId(config().id, 'a', 'b'),
      projectionViewEdgeId(config().id, 'a', 'c')
    ])
    expect(proofs(engine).map((p) => p.witness)).toEqual([
      { nodeKeys: ['a', 'q', 'b'], edgeKeys: ['aq', 'qb'] },
      { nodeKeys: ['a', 'q', 'c'], edgeKeys: ['aq', 'qc'] }
    ])
    expect(view.edges[1].data).toBeUndefined()
    expect(view.projectionReport).toMatchObject({
      complete: true,
      outputEdges: 2,
      maxHops: 4,
      limitedBy: []
    })
    expect(source.edges).toHaveLength(9)
    expect(source.nodes).toHaveLength(5)
    expect(Object.isFrozen(proofs(engine)[0].witness.edgeKeys)).toBe(true)
    expect(engine.store.getEdge(view.edges[1].id)).toBeUndefined()
    engine.destroy()
  })
  it('requires explicit edge and intermediate authorization, independent of regular edge filters', () => {
    const engine = fixture(config({ edgeIds: ['aq', 'qt', 'tb'] }))
    expect(proofs(engine)[0].sourceEdgeKeys).toEqual(['aq', 'qt', 'tb'])
    engine.setViewFilters([
      filter,
      { id: 'deny-originals', kind: 'edge-filter', predicate: () => false }
    ])
    expect(engine.viewSnapshot().edges).toHaveLength(1)
    expect(proofs(engine)[0].sourceEdgeKeys).toEqual(['aq', 'qt', 'tb'])
    engine.setViewProjection(config({ edgeIds: ['aq', 'tb'] }))
    expect(proofs(engine)).toEqual([])
    engine.setViewProjection(
      config({ viaNodeIds: ['t'], edgeIds: ['aq', 'qt', 'tb'] })
    )
    expect(proofs(engine)).toEqual([])
    engine.destroy()
  })
  it('stops at visible services and visible via barriers; hidden terminals are inactive', () => {
    const engine = fixture()
    engine.setViewFilters([{ ...filter, predicate: (n) => n.key !== 't' }])
    expect(proofs(engine)).toEqual([])
    expect(engine.viewSnapshot().projectionReport?.visibleViaKeys).toEqual([
      'q'
    ])
    engine.setViewFilters([
      { ...filter, predicate: (n) => ['a', 'b'].includes(n.key) }
    ])
    expect(proofs(engine)).toHaveLength(1)
    expect(
      engine.viewSnapshot().projectionReport?.inactiveTerminalKeys
    ).toEqual(['c'])
    const barrier = createGraphEngine({
      graph: {
        nodes: ['a', 'q', 'b', 't', 'c'].map((id) => ({ id })),
        edges: [
          { id: 'aq', source: 'a', target: 'q' },
          { id: 'qb', source: 'q', target: 'b' },
          { id: 'bt', source: 'b', target: 't' },
          { id: 'tc', source: 't', target: 'c' }
        ]
      },
      viewFilters: [filter],
      viewProjection: config({ edgeIds: ['aq', 'qb', 'bt', 'tc'] })
    })
    expect(proofs(barrier).map((p) => p.witness.nodeKeys)).toEqual([
      ['a', 'q', 'b'],
      ['b', 't', 'c']
    ])
    engine.destroy()
    barrier.destroy()
  })
  it('handles cycles, parallel alternatives, direct-first reachability and hop scopes deterministically', () => {
    const first = fixture(
      config({
        edgeIds: ['ab', 'aq2', 'aq', 'qb', 'qc', 'qt', 'tb', 'tq', 'qq']
      })
    )
    const reversed = graph()
    reversed.nodes.reverse()
    reversed.edges.reverse()
    const other = createGraphEngine({
      graph: reversed,
      viewFilters: [filter],
      viewProjection: config({ edgeIds: [...config().edgeIds].reverse() })
    })
    expect(proofs(other)).toEqual(proofs(first))
    expect(
      proofs(first).every(
        (p) => p.witness.nodeKeys[0] !== p.witness.nodeKeys.at(-1)
      )
    ).toBe(true)
    first.setViewProjection(config({ edgeIds: ['aq', 'qt', 'tb'], maxHops: 2 }))
    expect(proofs(first)).toEqual([])
    expect(first.viewSnapshot().projectionReport?.complete).toBe(true)
    first.setViewProjection(config({ edgeIds: ['aq', 'qt', 'tb'], maxHops: 3 }))
    expect(proofs(first)[0].sourceEdgeKeys).toEqual(['aq', 'qt', 'tb'])
    first.destroy()
    other.destroy()
  })
  it.each([
    [{ maxFanout: 1 }, 'fanout'],
    [{ maxVisits: 1 }, 'visits'],
    [{ maxOutputEdges: 1 }, 'outputs'],
    [{ maxWitnessItems: 4 }, 'witness-items']
  ] as const)('reports bounded partial results for %j', (limits, reason) => {
    const engine = fixture(config(limits))
    const report = engine.viewSnapshot().projectionReport!
    expect(report.complete).toBe(false)
    expect(report.limitedBy).toContain(reason)
    expect(report.visits).toBeLessThanOrEqual(limits.maxVisits ?? 50000)
    expect(report.outputEdges).toBeLessThanOrEqual(limits.maxOutputEdges ?? 500)
    expect(report.witnessItems).toBeLessThanOrEqual(
      limits.maxWitnessItems ?? 10000
    )
    for (const p of proofs(engine))
      expect(p.witness.nodeKeys.length).toBe(p.witness.edgeKeys.length + 1)
    engine.destroy()
  })
  it('normalizes zero/empty/numeric aliases while preserving canonical endpoint IDs', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id: 0 }, { id: '' }, { id: 2 }],
        edges: [
          { id: 0, source: 0, target: '' },
          { id: 1, source: '', target: 2 }
        ]
      },
      viewFilters: [
        { id: 'hide', kind: 'node-filter', predicate: (n) => n.key !== '' }
      ],
      viewProjection: config({
        terminalNodeIds: ['0', '2'],
        viaNodeIds: [''],
        edgeIds: ['0', '1']
      })
    })
    const edge = engine.viewSnapshot().edges[0]
    expect(edge.source).toBe(0)
    expect(edge.target).toBe(2)
    expect(proofs(engine)[0].sourceEdgeKeys).toEqual(['0', '1'])
    engine.destroy()
  })
  it('fails collisions against filtered source nodes and source edges atomically', () => {
    const synthetic = projectionViewEdgeId(config().id, 'a', 'b')
    for (const kind of ['node', 'edge']) {
      const raw = graph()
      if (kind === 'node')
        raw.nodes.push({
          id: synthetic,
          data: { id: synthetic },
          position: { x: 0, y: 0 }
        })
      else raw.edges.push({ id: synthetic, source: 'q', target: 't' })
      const engine = createGraphEngine({
        graph: raw,
        viewFilters: [
          { ...filter, predicate: (n) => ['a', 'b', 'c'].includes(n.key) }
        ]
      })
      const before = engine.viewSnapshot(),
        version = engine.snapshot().version
      const result = engine.setViewProjection(config())
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error).toMatchObject({ kind: 'collision' })
      expect(engine.viewSnapshot()).toBe(before)
      expect(engine.snapshot().version).toBe(version)
      expect(engine.getViewConfiguration().projection).toBeUndefined()
      engine.destroy()
    }
  })
  it('keeps the paths through hidden nodes when groups are closed', () => {
    const engine = fixture()
    const groups = [{ id: 'clients', nodeIds: ['b', 'c'] }]
    expect(engine.setViewGroups({ groups }).ok).toBe(true)
    expect(proofs(engine).map(({ visibleKey }) => visibleKey)).toEqual([
      projectionViewEdgeId(config().id, 'a', 'b'),
      projectionViewEdgeId(config().id, 'a', 'c')
    ])

    engine.setViewGroups({ groups, collapsedGroupIds: ['clients'] })
    const closed = engine.viewSnapshot()
    expect(closed.edges).toHaveLength(1)
    const [merged] = closed.provenance.edges
    // The direct edge and both paths, each source edge once.
    expect(merged).toMatchObject({
      kind: 'aggregate',
      sourceEdgeKeys: ['ab', 'aq', 'qb', 'qc']
    })
    expect(
      merged!.kind === 'aggregate' &&
        merged.projections?.map(({ witness }) => witness.nodeKeys)
    ).toEqual([
      ['a', 'q', 'b'],
      ['a', 'q', 'c']
    ])
    // Nothing changed, so a selection of the merged edge can stay.
    engine.refreshView()
    expect(engine.viewSnapshot().view).toEqual(closed.view)

    engine.setViewProjection(undefined)
    expect(engine.viewSnapshot().provenance.edges[0]).toMatchObject({
      sourceEdgeKeys: ['ab']
    })
    engine.destroy()
  })
  it('gives a path of edges without direction one edge without direction', () => {
    const raw = graph()
    raw.edges = raw.edges.map((edge) => ({ ...edge, directed: false }))
    const engine = createGraphEngine({
      graph: raw,
      viewFilters: [filter],
      viewProjection: config()
    })
    const bridges = engine
      .viewSnapshot()
      .edges.filter(({ id }) => id !== 'ab')
      .map(({ source, target, directed }) => [source, target, directed])
    expect(bridges).toEqual([
      ['a', 'b', false],
      ['a', 'c', false],
      ['b', 'c', false]
    ])
    engine.destroy()
  })
  it('keeps the direction as soon as one edge of the path has one', () => {
    const raw = graph()
    raw.edges = [
      { id: 'aq', source: 'a', target: 'q' },
      { id: 'cq', source: 'c', target: 'q', directed: false } as never
    ]
    const engine = createGraphEngine({
      graph: raw,
      viewFilters: [filter],
      viewProjection: bridgeHiddenNodes()
    })
    expect(
      engine
        .viewSnapshot()
        .edges.map(({ source, target, directed }) => [source, target, directed])
    ).toEqual([['a', 'c', true]])
    engine.destroy()
  })
  it('copies config and preserves it through existing two-argument combined updates', () => {
    const terminals = ['a', 'b', 'c'],
      projection = config({ terminalNodeIds: terminals })
    const engine = fixture(projection),
      source = engine.snapshot()
    terminals.length = 0
    engine.setViewConfiguration([filter], undefined)
    expect(proofs(engine)).toHaveLength(2)
    expect(engine.snapshot()).toEqual(source)
    expect(
      Object.isFrozen(engine.getViewConfiguration().projection?.edgeIds)
    ).toBe(true)
    engine.setViewConfiguration([filter], undefined, null)
    expect(proofs(engine)).toEqual([])
    expect(engine.viewSnapshot().projectionReport).toBeUndefined()
    engine.destroy()
  })
  it('never assigns hidden original-edge selection to an arbitrary virtual witness', () => {
    const engine = fixture(),
      view = engine.viewSnapshot()
    engine.setInteractionState({ selectedEdgeIds: ['aq'], focusedEdgeId: 'aq' })
    let rendered = projectGroupedInteraction(engine.getInteractionState(), view)
    expect(rendered.selectedEdgeIds).toEqual([])
    expect(rendered.focusedEdgeId).toBeNull()
    const synthetic = view.edges[1].id
    engine.setInteractionState({ selectedEdgeIds: ['aq', synthetic] })
    rendered = projectGroupedInteraction(engine.getInteractionState(), view)
    expect(rendered.selectedEdgeIds).toEqual([synthetic])
    engine.setViewProjection(undefined)
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['aq'])
    engine.setViewFilters([])
    expect(
      projectGroupedInteraction(
        engine.getInteractionState(),
        engine.viewSnapshot()
      ).selectedEdgeIds
    ).toEqual(['aq'])
    engine.destroy()
  })
  it('changes view identity and retires virtual interaction when the witness changes', () => {
    const engine = fixture(),
      view = engine.viewSnapshot(),
      synthetic = view.edges[1].id
    engine.setInteractionState({ selectedEdgeIds: [synthetic] })
    engine.setViewProjection(
      config({ edgeIds: config().edgeIds.filter((id) => id !== 'aq') })
    )
    expect(engine.viewSnapshot().edges[1].id).toBe(synthetic)
    expect(proofs(engine)[0].sourceEdgeKeys[0]).toBe('aq2')
    expect(engine.viewSnapshot().view?.version).toBeGreaterThan(
      view.view!.version
    )
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([])
    engine.destroy()
  })
  it('captures strict projection config and restores virtual selection, while old v1 states disable projection', () => {
    const engine = fixture(),
      synthetic = engine.viewSnapshot().edges[1].id
    engine.setInteractionState({ selectedEdgeIds: [synthetic] })
    const state = captureSavedView(engine, savedOptions)
    expect(state.projection?.id).toBe(config().id)
    expect(parseSavedView(JSON.stringify(state))).toEqual(state)
    engine.setViewProjection(undefined)
    restoreSavedView(engine, state, savedOptions)
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([synthetic])
    expect(proofs(engine)).toHaveLength(2)
    const { projection: omitted, ...old } = state
    void omitted
    restoreSavedView(
      engine,
      { ...old, interaction: { ...old.interaction, selectedEdgeIds: [] } },
      savedOptions
    )
    expect(engine.getViewConfiguration().projection).toBeUndefined()
    expect(proofs(engine)).toEqual([])
    for (const projection of [
      { ...config(), maxHops: null },
      { ...config(), unexpected: true },
      { ...config(), terminalNodeIds: [{}] }
    ])
      expect(() => parseSavedView({ ...state, projection })).toThrow()
    engine.destroy()
  })
  it('rejects malformed budget/allowlist IDs before projection publication', () => {
    for (const patch of [
      { maxHops: 33 },
      { maxVisits: Infinity },
      { maxOutputEdges: 0 },
      { viaNodeIds: ['a'] },
      { edgeIds: [NaN] },
      { edgeIds: Array(1) },
      { terminalNodeIds: Array(1001).fill('a') },
      { id: '' }
    ])
      expect(() => fixture(config(patch))).toThrow(GraphViewProjectionError)
    const engine = fixture(),
      before = engine.viewSnapshot()
    const failed = engine.setViewProjection(config({ edgeIds: ['missing'] }))
    expect(failed.ok).toBe(false)
    expect(engine.viewSnapshot()).toBe(before)
    engine.destroy()
  })
})

describe('bridgeHiddenNodes', () => {
  const pairs = (engine: ReturnType<typeof fixture>) =>
    engine.viewSnapshot().provenance.edges.flatMap((entry) => {
      if (entry.kind !== 'projection') return []
      const { nodeKeys } = entry.witness
      return [nodeKeys.join(' ')]
    })
  const without = (...hidden: string[]) => ({
    ...filter,
    predicate: (node: { id: string | number }) =>
      !hidden.includes(String(node.id))
  })

  it('is the same object without options, so it can stand in a render', () => {
    expect(bridgeHiddenNodes()).toBe(bridgeHiddenNodes())
    expect(bridgeHiddenNodes({ maxHops: 2 })).toEqual({
      ...bridgeHiddenNodes(),
      maxHops: 2
    })
  })

  it('gives the same connections as the lists written out', () => {
    const short = fixture(bridgeHiddenNodes())
    const long = fixture()
    expect(pairs(short)).toEqual(pairs(long))
    expect(pairs(short)).toHaveLength(2)
    expect(short.viewSnapshot().projectionReport?.complete).toBe(true)
    short.destroy()
    long.destroy()
  })

  it('follows filters, hidden items and new data', () => {
    const engine = fixture(bridgeHiddenNodes())
    engine.setViewFilters([])
    expect(pairs(engine)).toEqual([])
    engine.setViewFilters([without('q')])
    expect(pairs(engine)).toEqual(['a q b', 'a q c', 'a q t', 't q b', 't q c'])
    engine.setViewFilters([])
    engine.hideItems({ nodeIds: ['q'] })
    expect(pairs(engine)).toContain('a q t')
    engine.showAllItems()
    expect(pairs(engine)).toEqual([])

    engine.setViewFilters([without('new')])
    engine.store.addNode({ id: 'new', data: { id: 'new' } })
    engine.store.addEdge({ id: 'cn', source: 'c', target: 'new' })
    engine.store.addEdge({ id: 'na', source: 'new', target: 'a' })
    expect(pairs(engine)).toEqual(['c new a'])
    engine.setViewProjection(undefined)
    expect(pairs(engine)).toEqual([])
    engine.destroy()
  })

  it('does not go through edges that a filter hides', () => {
    const engine = fixture(bridgeHiddenNodes())
    engine.setViewFilters([
      filter,
      {
        id: 'no-c',
        kind: 'edge-filter',
        predicate: ({ id }) => id !== 'qc'
      }
    ])
    expect(pairs(engine)).toEqual(['a q b'])
    engine.destroy()
  })

  it('stays live after a round trip through a saved view', () => {
    const engine = fixture(bridgeHiddenNodes())
    const saved = parseSavedView(
      JSON.stringify(captureSavedView(engine, savedOptions))
    )
    const second = createGraphEngine({ graph: graph() })
    restoreSavedView(second, saved, savedOptions)
    expect(pairs(second)).toEqual(pairs(engine))
    second.setViewFilters([without('t', 'c', 'q')])
    expect(pairs(second)).toEqual(['a q b'])
    engine.destroy()
    second.destroy()
  })

  it('reports every connection of a hidden node with many neighbors', () => {
    const guests = Array.from({ length: 30 }, (_, index) => `guest-${index}`)
    const engine = createGraphEngine({
      graph: {
        nodes: ['hub', ...guests].map((id) => ({ id })),
        edges: guests.map((id) => ({
          id: `${id}-hub`,
          source: id,
          target: 'hub',
          directed: false
        }))
      },
      viewFilters: [without('hub')],
      viewProjection: bridgeHiddenNodes()
    })
    expect(engine.viewSnapshot().edges).toHaveLength((30 * 29) / 2)
    expect(engine.viewSnapshot().projectionReport?.complete).toBe(true)
    engine.destroy()
  })
})
