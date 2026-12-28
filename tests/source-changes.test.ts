import { beforeAll, describe, expect, it } from 'vitest'
import {
  type GraphEvent,
  type RawEdge,
  type RawGraph,
  type RawNode
} from '@graphspotlight/core'
import {
  createGraphEngine,
  createGraphPositionMemory
} from '@graphspotlight/engine'
import { createGraphSourceUpdates } from '@graphspotlight/interactions/internal'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

const NODES = 300

function graphOf(withIds = true): RawGraph {
  return {
    nodes: Array.from({ length: NODES }, (_, i) => ({
      id: i % 7 === 0 ? i : `n${i}`,
      label: `Node ${i}`,
      position: { x: (i % 20) * 50, y: Math.floor(i / 20) * 50 },
      data: { load: i },
      attributes: i % 5 === 0 ? { rank: i, tags: ['a'] } : undefined
    })),
    edges: Array.from({ length: NODES }, (_, i) => ({
      ...(withIds ? { id: `e${i}` } : {}),
      source: i % 7 === 0 ? i : `n${i}`,
      target: 'n1',
      label: i % 9 === 0 ? 'calls' : undefined
    }))
  }
}

/** Updates an engine as the framework components do. */
function host(graph: RawGraph) {
  const engine = createGraphEngine({ graph })
  const memory = createGraphPositionMemory()
  const events: GraphEvent[] = []
  let loads = 0
  let changed: readonly [string[], string[]] | undefined
  const updates = createGraphSourceUpdates(
    {
      snapshot: () => engine.snapshot(),
      loadGraph: (next) => engine.loadGraph(next),
      loadGraphForInput(next, operations) {
        if (!operations) loads++
        return engine.loadGraphForInput(next, operations)
      },
      on: (type, handler) => engine.on(type, handler),
      getInteractionState: () => engine.getInteractionState()
    },
    {
      pointerCancel: () => {},
      deferGraphUpdate({ node, edge, nodeRemoved, edgeRemoved }) {
        const ids = Array.from({ length: NODES * 2 }, (_, i) => i)
        changed = [
          ids.flatMap((i) =>
            [i, `n${i}`]
              .filter((id) => node(id) || nodeRemoved?.(id))
              .map(String)
          ),
          ids.flatMap((i) =>
            [`e${i}`].filter((id) => edge(id) || edgeRemoved?.(id))
          )
        ]
        return null
      }
    },
    {
      preparePreservedGraph(next, live) {
        memory.capture(live)
        return memory.prepare(next)
      }
    }
  )
  engine.onAny((event) => events.push(event))
  return {
    engine,
    update(next: RawGraph) {
      memory.capture(engine.snapshot())
      changed = undefined
      events.length = 0
      let error: unknown
      let result: string | undefined
      try {
        result = updates.updateGraph(next)
      } catch (caught) {
        error = String(caught)
      }
      return { result, error, changed, events: [...events] }
    },
    loads: () => loads
  }
}

function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

/** One small change, as an app makes it: without touching the old graph. */
function change(graph: RawGraph, next: () => number, step: number): RawGraph {
  const nodes = [...graph.nodes]
  const edges = [...(graph.edges ?? [])]
  const node = Math.floor(next() * nodes.length)
  const edge = Math.floor(next() * edges.length)
  const patchNode = (patch: Partial<RawNode>) => {
    nodes[node] = { ...nodes[node], ...patch }
  }
  const patchEdge = (patch: Partial<RawEdge>) => {
    edges[edge] = { ...edges[edge], ...patch }
  }
  const actions = [
    () => patchNode({ data: { load: step } }),
    () => patchNode({ label: next() < 0.5 ? undefined : `New ${step}` }),
    () => patchNode({ position: { x: step, y: next() * 100 } }),
    () => patchNode({ position: undefined }),
    () => patchNode({ attributes: { rank: step, tags: [step] } }),
    () => patchNode({ attributes: undefined }),
    () => patchEdge({ label: `edge ${step}`, data: step }),
    () => patchEdge({ attributes: { weight: step } }),
    () => patchEdge({ target: 'n2', directed: next() < 0.5 }),
    () => {
      for (let i = 0; i < 3; i++) {
        const id = `new${step}-${i}`
        const position =
          next() < 0.7 ? { x: next() * 900, y: next() * 900 } : undefined
        nodes.push({ id, label: id, position })
        edges.push({
          ...(graph.edges?.[0]?.id === undefined ? {} : { id: `x${id}` }),
          source: id,
          target: nodes[node].id
        })
      }
    },
    () => void edges.splice(edge, 1),
    () => {
      const [{ id }] = nodes.splice(node, 1)
      for (let i = edges.length - 1; i >= 0; i--)
        if (edges[i].source === id || edges[i].target === id) edges.splice(i, 1)
    },
    () => void nodes.push(...nodes.splice(node, 1)),
    // Mistakes.
    () => nodes.push({ id: String(nodes[node].id) }),
    () => edges.push({ id: 'broken', source: 'n1', target: 'nobody' }),
    () => patchNode({ position: { x: NaN, y: 0 } }),
    () => patchNode({ attributes: { fn: (() => 1) as never } }),
    () => void nodes.splice(node, 1)
  ]
  for (let count = 1 + Math.floor(next() * 3); count > 0; count--)
    actions[Math.floor(next() * actions.length)]()
  // Some apps make every object anew.
  return next() < 0.3
    ? {
        nodes: nodes.map((n) => ({ ...n })),
        edges: edges.map((e) => ({ ...e }))
      }
    : { nodes, edges }
}

const SERIES = [
  [1, true],
  [2, true],
  [3, true],
  [4, false],
  [5, false]
] as const
const STEPS = 120

/** What a series of changes does to a graph, step by step. */
function play(seed: number, withIds: boolean) {
  const next = random(seed)
  let graph = graphOf(withIds)
  const { engine, update, ...counts } = host(graph)
  const steps = []
  let applied = 0
  for (let step = 1; step <= STEPS; step++) {
    const changed = change(graph, next, step)
    const outcome = update(changed)
    const { store } = engine
    steps.push({
      ...outcome,
      snapshot: engine.snapshot(),
      loaded: store.getGraphReplacementVersion(),
      incident: store.getIncidentEdges('n1').map(({ id }) => id)
    })
    if (outcome.error !== undefined) continue
    graph = changed
    applied++
  }
  const [first, second] = engine.snapshot().nodes
  engine.store.addEdge({ source: first.id, target: second.id })
  const lastEdge = engine.snapshot().edges.at(-1)
  engine.destroy()
  return { steps, lastEdge, applied, loads: counts.loads() }
}

describe('small changes to a large graph', () => {
  let full: ReturnType<typeof play>[]
  beforeAll(async () => {
    // The shortcut is still missing here, because it loads on demand.
    full = SERIES.map(([seed, withIds]) => play(seed, withIds))
    await loadLargeGraphTools()
  })

  it.each(SERIES)(
    'gives the same graph, events and errors as a full load (seed %s, edge IDs: %s)',
    (seed, withIds) => {
      const expected = full[seed - 1]
      const quick = play(seed, withIds)
      quick.steps.forEach((step, i) =>
        expect(step, `step ${i + 1}`).toEqual(expected.steps[i])
      )
      expect(quick.lastEdge).toEqual(expected.lastEdge)
      expect(quick.applied).toBeGreaterThan(30)
      expect(expected.loads).toBeGreaterThan(30)
      expect(quick.loads).toBeLessThan(expected.loads * 0.7)
    }
  )

  it('keeps the records of all items that say the same', () => {
    const graph = graphOf()
    const { engine, update, ...counts } = host(graph)
    const before = engine.snapshot()
    const nodes = graph.nodes.map((node) => ({ ...node }))
    nodes[4] = { ...nodes[4], data: { load: -1 } }
    expect(update({ nodes, edges: graph.edges }).result).toBe('applied')
    const after = engine.snapshot()
    expect(after.nodes[4].data).toEqual({ load: -1 })
    expect(
      after.nodes.filter((node, place) => node !== before.nodes[place])
    ).toHaveLength(1)
    expect(after.edges).toBe(before.edges)
    expect(counts.loads()).toBe(0)
    engine.destroy()
  })

  it('lets an edit made in the engine give way to the new graph', () => {
    const graph = graphOf()
    const { engine, update } = host(graph)
    engine.store.updateNodeData('n1', 'edited')
    engine.store.removeNode('n2')
    const nodes = [...graph.nodes]
    nodes[4] = { ...nodes[4], data: 'new' }
    update({ nodes, edges: graph.edges })
    expect(engine.snapshot().nodes.map(({ data }) => data)).toEqual(
      nodes.map(({ data }) => data)
    )
    engine.destroy()
  })
})
