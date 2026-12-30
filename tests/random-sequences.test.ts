/**
 * Seeded random sequences for the engine and the edit history, and one test
 * for each fault that much longer runs of them have found.
 *
 * Replay one failing sequence with
 * `GRAPHORA_PROPERTY_SEED=<seed> pnpm vitest run tests/random-sequences.test.ts`.
 * `GRAPHORA_PROPERTY_RUNS` raises the number of sequences for a longer soak.
 */
import { describe, expect, it } from 'vitest'
import {
  GraphError,
  createGraphStore,
  type GraphBatchOperation,
  type GraphId,
  type GraphStore,
  type RawEdge,
  type RawGraph,
  type RawNode
} from '@graphspotlight/core'
import { createEditHistory } from '@graphspotlight/editing'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphEngineOptions,
  type GraphStyleRules,
  type GraphViewFilter,
  type GraphViewGrouping
} from '@graphspotlight/engine'
import {
  DEFAULT_RENDER_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  type RenderSnapshot,
  type RenderThemeInput
} from '@graphspotlight/renderer'

const RUNS = Number(process.env.GRAPHORA_PROPERTY_RUNS ?? 40)
const SEED = process.env.GRAPHORA_PROPERTY_SEED
const seeds = SEED
  ? [Number(SEED)]
  : Array.from({ length: RUNS }, (_, index) => index + 1)

function createRandom(seed: number) {
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
  return {
    int: (limit: number) => Math.floor(next() * limit),
    chance: (probability: number) => next() < probability,
    pick: <T>(values: readonly T[]): T =>
      values[Math.floor(next() * values.length)]
  }
}
type Random = ReturnType<typeof createRandom>

// `1` and `'1'` share a key, and the last two are names of object members.
const IDS: readonly GraphId[] = ['a', 'b', 'c', 1, '1', '', '__proto__']

function randomNode(random: Random): RawNode {
  return {
    id: random.pick(IDS),
    label: random.pick([undefined, '', 'Node']),
    ...(random.chance(0.7)
      ? { position: { x: random.int(400), y: random.int(300) } }
      : {}),
    attributes: { tier: random.int(3) }
  }
}

function randomOperation(
  random: Random,
  store: GraphStore
): GraphBatchOperation {
  const nodeIds = store.getNodes().map((node) => node.id)
  const edgeIds = store.getEdges().map((edge) => edge.id)
  const node = () => random.pick(nodeIds.length ? nodeIds : IDS)
  const edge = () => random.pick(edgeIds.length ? edgeIds : ['none'])
  const endpoint = () => (random.chance(0.8) ? node() : random.pick(IDS))
  const create: readonly (() => GraphBatchOperation)[] = [
    () => ({ type: 'add-node', node: randomNode(random) }),
    () => {
      const added: RawEdge = {
        ...(random.chance(0.4) ? { id: random.pick(['e', 7, '7']) } : {}),
        source: endpoint(),
        target: endpoint(),
        directed: random.chance(0.5),
        attributes: { tier: random.int(3) }
      }
      return { type: 'add-edge', edge: added }
    },
    () => ({ type: 'remove-node', id: node() }),
    () => ({ type: 'remove-edge', id: edge() }),
    () => ({
      type: 'update-node-label',
      id: node(),
      label: random.pick([undefined, 'New'])
    }),
    () => ({
      type: 'update-edge-endpoints',
      id: edge(),
      source: endpoint(),
      target: endpoint()
    }),
    () => ({
      type: 'update-node-attributes',
      id: node(),
      attributes: { tier: random.int(3) },
      mode: random.pick(['merge', 'replace'])
    }),
    () => ({
      type: 'update-node-position',
      id: node(),
      position: random.pick([null, { x: random.int(400), y: 5 }])
    })
  ]
  return random.pick(create)()
}

/** Random edits may be refused, but only with an error for the app. */
function attempt(edit: () => unknown): boolean {
  try {
    edit()
    return true
  } catch (error) {
    if (!(error instanceof GraphError)) throw error
    return false
  }
}

/** Everything undo restores. It does not restore the order of the items. */
function contents(store: GraphStore) {
  const byKey = (a: { key: string }, b: { key: string }) =>
    a.key < b.key ? -1 : 1
  return {
    nodes: store
      .getNodes()
      .map((node) => ({ ...node, index: 0 }))
      .sort(byKey),
    edges: store
      .getEdges()
      .map((edge) => ({ ...edge, index: 0 }))
      .sort(byKey)
  }
}

describe('random edits with undo and redo', () => {
  it.each(seeds)('returns to every earlier state (seed %i)', (seed) => {
    const random = createRandom(seed)
    const store = createGraphStore({
      nodes: [{ id: 'a' }, { id: 1, position: { x: 1, y: 1 } }],
      edges: [{ source: 'a', target: 1 }]
    })
    const history = createEditHistory(store)
    const states = [contents(store)]
    let current = 0
    const record = () => {
      if (history.getState().undoCount === current) return
      states.splice(++current, Infinity, contents(store))
    }

    for (let step = 0; step < 30; step++) {
      const kind = random.int(10)
      if (kind < 4) {
        attempt(() =>
          history.apply(
            'edit',
            Array.from({ length: 1 + random.int(4) }, () =>
              randomOperation(random, store)
            )
          )
        )
        record()
      } else if (kind < 6) {
        const transaction = history.begin('drag')
        for (let edits = random.int(5); edits >= 0; edits--)
          attempt(() => store.applyBatch([randomOperation(random, store)]))
        if (random.chance(0.3)) transaction.rollback()
        else {
          transaction.end()
          record()
        }
      } else if (kind < 8) {
        expect(history.undo().ok).toBe(current > 0)
        current = Math.max(0, current - 1)
      } else {
        expect(history.redo().ok).toBe(current < states.length - 1)
        current = Math.min(states.length - 1, current + 1)
      }
      expect(contents(store)).toEqual(states[current])
    }
  })
})

function mountEngine(options: GraphEngineOptions = {}) {
  let last: RenderSnapshot | undefined
  const engine = createGraphEngine({
    ...options,
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => {
        last = snapshot
      },
      pick: () => null
    }
  })
  return {
    engine,
    frame() {
      engine.render()
      return last!
    }
  }
}

const themes: readonly (RenderThemeInput | undefined)[] = [
  undefined,
  { node: { radius: 9 } },
  { node: { radius: 12 }, edge: { strokeWidth: 4 } },
  { backgroundColor: '#111111' }
]
const rules: readonly GraphStyleRules[] = [
  {},
  {
    nodes: [
      {
        id: 'tier',
        when: (node) => node.attributes.tier === 1,
        appearance: { node: { radius: 17 } }
      }
    ]
  }
]
const filters: readonly (readonly GraphViewFilter[])[] = [
  [],
  [
    {
      id: 'tier',
      kind: 'node-filter',
      predicate: (node) => node.attributes.tier !== 2
    }
  ],
  [
    {
      id: 'tier',
      kind: 'edge-filter',
      predicate: (edge) => edge.attributes.tier !== 0
    }
  ]
]

function randomGraph(random: Random): RawGraph {
  const ids = IDS.filter((id) => id !== 1 && random.chance(0.7))
  return {
    nodes: ids.map((id) => ({ ...randomNode(random), id })),
    edges: ids.map((source, index) => ({
      id: `e${index}`,
      source,
      target: random.pick(ids),
      attributes: { tier: random.int(3) }
    }))
  }
}

function changeEngine(random: Random, engine: GraphEngine): void {
  const nodeIds = engine.store.getNodes().map((node) => node.id)
  const some = () => nodeIds.filter(() => random.chance(0.4))
  const changes: readonly (() => unknown)[] = [
    () => engine.loadGraph(randomGraph(random)),
    () => engine.store.applyBatch([randomOperation(random, engine.store)]),
    () => engine.store.applyBatch([randomOperation(random, engine.store)]),
    () => engine.setTheme(random.pick(themes)),
    () => engine.setStyleRules(random.pick(rules)),
    () => engine.setViewFilters(random.pick(filters)),
    () => {
      const grouping: GraphViewGrouping = {
        groups: [{ id: 'group', nodeIds: some() }],
        collapsedGroupIds: random.pick([[], ['group']])
      }
      return engine.setViewGroups(random.chance(0.3) ? undefined : grouping)
    },
    () =>
      engine.setInteractionState({
        selectedNodeIds: some(),
        hoveredNodeId: random.pick([null, ...nodeIds])
      }),
    () => engine.setViewport({ zoom: random.pick([0.2, 1, 3]) })
  ]
  attempt(random.pick(changes))
}

describe('random engine changes', () => {
  it.each(seeds)('draws what a new engine draws (seed %i)', (seed) => {
    const random = createRandom(seed)
    const { engine, frame } = mountEngine({ graph: randomGraph(random) })
    let theme: RenderThemeInput | undefined
    let styleRules: GraphStyleRules | undefined
    const setTheme = engine.setTheme.bind(engine)
    engine.setTheme = (next) => setTheme((theme = next))
    const setStyleRules = engine.setStyleRules.bind(engine)
    engine.setStyleRules = (next) => setStyleRules((styleRules = next))

    for (let step = 0; step < 25; step++) {
      changeEngine(random, engine)
      if (random.chance(0.4)) continue
      const drawn = frame()
      const view = engine.getViewConfiguration()
      const fresh = mountEngine({
        store: engine.store,
        viewport: engine.getViewport(),
        viewFilters: view.filters,
        ...(theme === undefined ? {} : { theme }),
        ...(styleRules === undefined ? {} : { styleRules }),
        ...(view.grouping === undefined ? {} : { viewGroups: view.grouping })
      })
      fresh.engine.setSyntheticNodePositions(view.syntheticPositions)
      fresh.engine.setInteractionState(engine.getInteractionState())
      const expected = fresh.frame()
      expect(drawn.nodes).toEqual(expected.nodes)
      expect(drawn.edges).toEqual(expected.edges)
      fresh.engine.destroy()
    }
    engine.destroy()
  })
})

describe('faults found by random sequences', () => {
  it('draws unchanged nodes and edges in the new theme', () => {
    const { engine, frame } = mountEngine({
      graph: {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 90, y: 0 } }
        ],
        edges: [{ source: 'a', target: 'b' }]
      }
    })
    frame()
    for (const size of [9, 12]) {
      engine.setTheme({ node: { radius: size }, edge: { strokeWidth: size } })
      const { nodes, edges } = frame()
      expect(nodes[0].style.radius).toBe(size)
      expect(edges[0].style.strokeWidth).toBe(size)
    }
    engine.destroy()
  })

  it('ignores negative sizes in a theme and in the data', () => {
    const invalid = { radius: -1, strokeWidth: -1, haloWidth: -1 }
    const { engine, frame } = mountEngine({
      graph: {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          {
            id: 'b',
            position: { x: 90, y: 0 },
            attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: invalid }
          }
        ],
        edges: [{ source: 'a', target: 'b' }]
      }
    })
    const before = frame()
    engine.setTheme({
      node: invalid,
      edge: { strokeWidth: -1, arrow: { size: -1 } }
    })
    const after = frame()
    for (const { nodes, edges } of [before, after]) {
      expect(nodes.map(({ style }) => style.radius)).toEqual([
        DEFAULT_RENDER_THEME.node.radius,
        DEFAULT_RENDER_THEME.node.radius
      ])
      expect(edges[0].style.strokeWidth).toBe(
        DEFAULT_RENDER_THEME.edge.strokeWidth
      )
    }
    // This throws on a negative size.
    expect(() => engine.fitToView({ extent: 'rendered' })).not.toThrow()
    engine.destroy()
  })

  it('keeps drawing after a filter failed and was repaired', () => {
    const frames: (() => void)[] = []
    const flush = () => {
      for (const frame of frames.splice(0)) frame()
    }
    let broken = true
    let drawn: readonly GraphId[] = []
    let looks: readonly (readonly [number, string])[] = []
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }] },
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render: (snapshot) => {
          drawn = snapshot.nodes.map((node) => node.id)
          looks = snapshot.nodes.map(({ style }) => [style.radius, style.fill])
        },
        pick: () => null
      },
      renderScheduler: {
        schedule: (callback) => frames.push(() => callback(0)),
        cancel() {}
      },
      resizeObserverFactory: null,
      viewFilters: [
        {
          id: 'reads-data',
          kind: 'node-filter',
          predicate: (node) => {
            if (node.id === 'b' && broken) throw new Error('No data yet')
            return true
          }
        }
      ]
    })
    engine.mount({} as HTMLElement)
    flush()
    engine.store.addNode({ id: 'b', position: { x: 50, y: 0 } })
    expect(engine.getViewState().status).toBe('stale')
    engine.setViewport({ zoom: 2 })
    engine.setTheme({ node: { radius: 21 } })
    engine.setStyleRules({
      nodes: [{ id: 'red', appearance: { node: { fill: '#ff0000' } } }]
    })
    expect(flush).not.toThrow()
    expect(drawn).toEqual(['a'])

    broken = false
    expect(engine.refreshView().ok).toBe(true)
    flush()
    expect(drawn).toEqual(['a', 'b'])
    // Changes made in the meantime are not lost.
    expect(looks).toEqual([
      [21, '#ff0000'],
      [21, '#ff0000']
    ])
    engine.destroy()
  })

  it('undoes the replacement of a numeric ID by the same text', () => {
    const store = createGraphStore({
      nodes: [{ id: 1, label: 'Number' }, { id: 'a' }],
      edges: [
        { id: 'in', source: 'a', target: 1 },
        { source: 1, target: 1 }
      ]
    })
    const history = createEditHistory(store)
    const before = contents(store)
    history.apply('replace', [
      { type: 'remove-node', id: 1 },
      { type: 'add-node', node: { id: '1', label: 'Text' } },
      { type: 'add-edge', edge: { id: 'in', source: 'a', target: '1' } }
    ])
    const after = contents(store)
    // An edge from outside the history survives the undo.
    store.addEdge({ id: 'later', source: '1', target: 'a' })
    expect(history.undo().ok).toBe(true)
    expect(store.getEdge('later')).toBeDefined()
    store.removeEdge('later')
    expect(contents(store)).toEqual(before)
    expect(history.redo().ok).toBe(true)
    expect(contents(store)).toEqual(after)
  })

  it('refuses added items that could not be drawn, like loadGraph does', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const version = store.getVersion()
    for (const values of [
      { label: true },
      { label: { text: 'a' } },
      { attributes: null },
      { attributes: 'red' }
    ] as object[]) {
      const node = { id: 'b', ...values }
      const edge = { source: 'a', target: 'a', ...values }
      for (const add of [
        () => store.addNode(node),
        () => store.applyBatch([{ type: 'add-node', node }]),
        () => store.addEdge(edge),
        () => store.applyBatch([{ type: 'add-edge', edge }])
      ])
        expect(add).toThrow(GraphError)
    }
    expect(() =>
      store.addEdge({ source: 'a', target: 'a', directed: 'no' as never })
    ).toThrow('directed flag must be a boolean')
    expect(store.getVersion()).toBe(version)
  })
})
