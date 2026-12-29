import { beforeAll, describe, expect, it } from 'vitest'
import type { GraphBatchOperation } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphStyleRules
} from '@graphspotlight/engine'
import {
  createViewport,
  GRAPHORA_STYLE_ATTRIBUTE,
  type GraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  largeGraphTools,
  loadLargeGraphTools
} from '@graphspotlight/renderer/internal'
import { createColorResolver } from '../packages/renderer-webgl/src/color.js'
import { WorldScene } from '../packages/renderer-webgl/src/world-scene.js'

const NODES = 400

function randomizer(seed: number) {
  let state = seed
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  return { next, below: (limit: number) => Math.floor(next() * limit) }
}
type Random = ReturnType<typeof randomizer>

const point = (random: Random) => ({
  x: random.below(900) - 450,
  y: random.below(700) - 350
})
const newNode = (random: Random, id: string) => ({
  id,
  position: point(random),
  ...(random.next() < 0.5 ? { label: `Node ${id}` } : {}),
  attributes:
    random.next() < 0.5
      ? { [GRAPHORA_STYLE_ATTRIBUTE]: { radius: 4 + random.below(16) } }
      : {}
})
const newEdge = (random: Random, id: string, ids: readonly string[]) => ({
  id,
  source: ids[random.below(ids.length)],
  // Few targets give parallel edges and loops.
  target: ids[random.below(Math.min(40, ids.length))],
  ...(random.next() < 0.2 ? { label: `Edge ${id}` } : {}),
  attributes:
    random.next() < 0.5
      ? { [GRAPHORA_STYLE_ATTRIBUTE]: { strokeWidth: 1 + random.below(4) } }
      : {}
})

function randomGraph(random: Random) {
  const nodes = Array.from({ length: NODES }, (_, index) =>
    newNode(random, `n${index}`)
  )
  const ids = nodes.map(({ id }) => id)
  const edges = Array.from({ length: NODES * 3 }, (_, index) =>
    newEdge(random, `e${index}`, ids)
  )
  return { directed: true, nodes, edges }
}

function createRecorder(graph: Parameters<typeof createGraphEngine>[0]) {
  let latest: RenderSnapshot | undefined
  let scheduled: (() => void) | undefined
  const renderer: GraphRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render(snapshot) {
      latest = snapshot
    },
    pick: () => null
  }
  const engine = createGraphEngine({
    ...graph,
    renderer,
    renderScheduler: {
      schedule(callback) {
        scheduled = callback
        return 1
      },
      cancel() {
        scheduled = undefined
      }
    },
    viewport: createViewport({ width: 900, height: 700 })
  })
  engine.mount({} as HTMLElement)
  return {
    engine,
    /** Unlike `engine.render()`, a scheduled frame reuses earlier work. */
    frame(): RenderSnapshot {
      const run = scheduled
      scheduled = undefined
      if (run) run()
      else engine.render()
      return latest!
    }
  }
}

let added = 0
function change(random: Random, engine: GraphEngine): void {
  const { store } = engine
  const node = () => store.getNodes()[random.below(store.getNodes().length)]
  const edge = () => store.getEdges()[random.below(store.getEdges().length)]
  const ids = () => store.getNodes().map(({ id }) => String(id))
  const steps = [
    () => store.removeNode(node().id),
    () => store.removeEdge(edge().id),
    () => store.addNode(newNode(random, `new${added++}`)),
    () => store.addEdge(newEdge(random, `new${added++}`, ids())),
    () => engine.updateNodePosition(node().id, point(random)),
    () => store.updateNodeAttributes(node().id, { weight: random.below(9) }),
    // Removes an item and adds another one with the same ID at the end.
    () => {
      const { id } = edge()
      store.removeEdge(id)
      store.addEdge(newEdge(random, String(id), ids()))
    },
    () => {
      const { id } = node()
      store.removeNode(id)
      store.addNode(newNode(random, String(id)))
    },
    () => {
      const operations: GraphBatchOperation[] = [
        { type: 'add-node', node: newNode(random, `new${added}`) },
        {
          type: 'add-edge',
          edge: {
            id: `new${added}`,
            source: `new${added++}`,
            target: node().id
          }
        },
        { type: 'remove-edge', id: edge().id }
      ]
      store.applyBatch(operations)
    },
    // Neighbors in the list go while new ones arrive. The first nodes have so
    // many edges that everything is made again without them.
    () => {
      const operations: GraphBatchOperation[] = []
      const from = 40 + random.below(300)
      for (const { id } of store.getNodes().slice(from, from + 3))
        operations.push({ type: 'remove-node', id })
      for (let left = random.below(4); left > 0; left--) {
        const id = `new${added++}`
        const target = store.getNodes().at(-1)!.id
        operations.push(
          { type: 'add-node', node: newNode(random, id) },
          { type: 'add-edge', edge: { id, source: id, target } }
        )
      }
      store.applyBatch(operations)
    }
  ]
  for (let left = 1 + random.below(3); left > 0; left--)
    steps[random.below(steps.length)]()
  engine.setInteractionState({
    hoveredNodeId: random.next() < 0.5 ? node().id : null,
    hoveredEdgeId: random.next() < 0.3 ? edge().id : null,
    selectedNodeIds: random.next() < 0.5 ? [node().id] : [],
    selectedEdgeIds: random.next() < 0.5 ? [edge().id] : [],
    highlightedNodeIds: random.next() < 0.1 ? [node().id] : []
  })
}

function sharedShare(before: RenderSnapshot, after: RenderSnapshot): number {
  const known = new Set<object>([...before.nodes, ...before.edges])
  const all = [...after.nodes, ...after.edges]
  return all.filter((record) => known.has(record)).length / all.length
}

function expectSameRecords(actual: RenderSnapshot, expected: RenderSnapshot) {
  expect(actual.nodes).toEqual(expected.nodes)
  expect(actual.edges).toEqual(expected.edges)
  expect(actual.labels).toEqual(expected.labels)
}

/** Rules that read the item itself, its neighbors or nothing. */
function rulesFor(read: () => GraphEngine): GraphStyleRules {
  return {
    nodes: [
      { id: 'thin', appearance: { node: { strokeWidth: 1 } } },
      {
        id: 'degree',
        appearance: ({ id }) => {
          const degree = read().store.getIncidentEdges(id).length
          return {
            node: { radius: 5 + degree, badges: degree > 5 ? [{}] : [] },
            label: { fontSize: 10 + (degree % 4) }
          }
        }
      },
      {
        id: 'weight',
        when: ({ attributes }) => Number(attributes.weight ?? 0) > 3,
        appearance: { node: { fill: '#dc2626' } }
      }
    ],
    edges: [
      {
        id: 'from-heavy',
        appearance: ({ source }) => {
          const weight = Number(
            read().store.getNode(source)?.attributes.weight ?? 0
          )
          return weight > 0
            ? { edge: { strokeDash: [weight, 2], arrow: { size: 9 } } }
            : null
        }
      }
    ]
  }
}

describe('records after adding and removing items', () => {
  beforeAll(loadLargeGraphTools)

  it.each([4, 5])('follow style rules (seed %i)', (seed) => {
    const random = randomizer(seed)
    const { engine, frame } = createRecorder({ graph: randomGraph(random) })
    engine.setStyleRules(rulesFor(() => engine))
    let last = frame()
    let kept = 0
    for (let step = 0; step < 50; step++) {
      change(random, engine)
      const updated = frame()
      if (sharedShare(last, updated) > 0.9) kept++
      last = updated

      const other = createRecorder({ graph: engine.store.snapshot() })
      other.engine.setStyleRules(rulesFor(() => other.engine))
      other.engine.setInteractionState(engine.getInteractionState())
      expectSameRecords(updated, other.frame())
      other.engine.destroy()
    }
    expect(kept).toBeGreaterThan(20)
    engine.destroy()
  })

  it.each([1, 2, 3])('equal those of a new engine (seed %i)', (seed) => {
    const random = randomizer(seed)
    const { engine, frame } = createRecorder({ graph: randomGraph(random) })
    const colors = createColorResolver(undefined)
    let last = frame()
    let kept = 0
    for (let step = 0; step < 50; step++) {
      change(random, engine)
      const updated = frame()
      if (sharedShare(last, updated) > 0.9) kept++
      last = updated

      const other = createRecorder({ graph: engine.store.snapshot() })
      other.engine.setInteractionState(engine.getInteractionState())
      const expected = other.frame()
      other.engine.destroy()
      expectSameRecords(updated, expected)
      const scene = new WorldScene(updated, colors)
      expect(scene.nodeCount).toBe(new WorldScene(expected, colors).nodeCount)
    }
    // Otherwise this test would compare full rebuilds.
    expect(kept).toBeGreaterThan(20)
    engine.destroy()
  })

  it('follow measured sizes', () => {
    const random = randomizer(6)
    const { engine, frame } = createRecorder({ graph: randomGraph(random) })
    let last = frame()
    let kept = 0
    for (let step = 0; step < 50; step++) {
      if (random.next() < 0.5) change(random, engine)
      const nodes = engine.store.getNodes()
      const { id } = nodes[random.below(nodes.length)]
      engine.updateNodeMeasurements([
        { id, width: 20 + random.below(80), height: 20 + random.below(40) }
      ])
      if (random.next() < 0.3) {
        const measured = engine.getNodeMeasurements()
        engine.clearNodeMeasurements([
          measured[random.below(measured.length)].id
        ])
      }
      if (step === 40) engine.clearNodeMeasurements()
      const updated = frame()
      if (sharedShare(last, updated) > 0.9) kept++
      last = updated

      const other = createRecorder({ graph: engine.store.snapshot() })
      other.engine.setInteractionState(engine.getInteractionState())
      other.engine.updateNodeMeasurements(engine.getNodeMeasurements())
      expectSameRecords(updated, other.frame())
      other.engine.destroy()
    }
    expect(kept).toBeGreaterThan(20)
    engine.destroy()
  })

  it.each(['hidden items', 'collapsed groups', 'open groups'])(
    'equal those of a new engine with %s',
    (kind) => {
      const random = randomizer(7)
      const { engine, frame } = createRecorder({ graph: randomGraph(random) })
      const members = Array.from({ length: 20 }, (_, index) => `n${index}`)
      const configure = (target: GraphEngine) => {
        if (kind === 'hidden items') target.hideItems({ nodeIds: ['n30'] })
        else
          target.setViewGroups({
            groups: [{ id: 'group', nodeIds: members }],
            collapsedGroupIds: kind === 'open groups' ? [] : ['group']
          })
      }
      frame()
      configure(engine)
      frame()
      for (let step = 0; step < 15; step++) {
        const candidates = engine.store.getNodes().slice(40)
        engine.store.removeNode(candidates[random.below(candidates.length)].id)
        engine.store.addNode(newNode(random, `grouped${step}`))
        engine.store.addEdge(
          newEdge(random, `grouped${step}`, [...members, `grouped${step}`])
        )
        const updated = frame()
        const other = createRecorder({ graph: engine.store.snapshot() })
        configure(other.engine)
        expectSameRecords(updated, other.frame())
        other.engine.destroy()
      }
      engine.destroy()
    }
  )

  it('are all made again if a node with edges moves to the end', () => {
    const { engine, frame } = createRecorder({
      graph: {
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      }
    })
    const before = engine.store.snapshot()
    const { keepRecords } = largeGraphTools()!
    const keep = (nodes: typeof before.nodes) =>
      keepRecords(
        frame(),
        before,
        { nodes, edges: before.edges },
        {
          node: () => frame().nodes[0],
          edge: () => frame().edges[0],
          nodeLabel: () => undefined,
          edgeLabel: () => undefined
        }
      )
    const [a, b] = before.nodes
    expect(keep([a, b])).not.toBeNull()
    expect(keep([b, a])).toBeNull()
  })
})
