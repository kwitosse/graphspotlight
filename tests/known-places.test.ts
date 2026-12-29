import { describe, expect, it, vi } from 'vitest'
import {
  createGraphStore,
  type RawEdge,
  type RawGraph,
  type RawNode
} from '@graphspotlight/core'
import {
  createGraphPositionMemory,
  type GraphNodeMeasurement
} from '@graphspotlight/engine'

function generator(seed: number) {
  let state = seed
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  return { next, below: (limit: number) => Math.floor(next() * limit) }
}
type Random = ReturnType<typeof generator>
type Mutable<T> = { -readonly [K in keyof T]: T[K] }

const COUNT = 300

/** A tree that reads downwards, or nodes with edges in all directions. */
function graphOf(random: Random, layered: boolean) {
  const nodes: Mutable<RawNode>[] = Array.from({ length: COUNT }, (_, i) => ({
    id: i % 9 === 0 ? i : `n${i}`,
    label: i % 3 === 0 ? undefined : `Node ${i}`,
    position: layered
      ? { x: (i % 25) * 90, y: Math.floor(i / 25) * 110 }
      : { x: random.below(2400), y: random.below(2000) },
    attributes: i % 11 === 0 ? { width: 60, height: 30 } : undefined
  }))
  const edges: Mutable<RawEdge>[] = Array.from({ length: COUNT }, (_, i) => ({
    source: nodes[layered ? Math.max(0, i - 25) : random.below(COUNT)].id,
    target: nodes[i].id,
    directed: i % 20 === 0 ? false : undefined
  }))
  return { nodes, edges }
}

/** One update as an app sends it. */
function change(
  random: Random,
  graph: ReturnType<typeof graphOf>,
  step: number
) {
  const any = () => graph.nodes[random.below(graph.nodes.length)]
  const kind = random.below(10)
  if (kind < 5)
    for (let i = random.below(4); i >= 0; i--) {
      const id = `new${step}-${i}`
      const near = any().id
      graph.nodes.push({ id, label: random.next() < 0.5 ? id : undefined })
      const links = random.below(3)
      for (let link = 0; link <= links; link++)
        graph.edges.push(
          random.next() < 0.8
            ? { source: link ? any().id : near, target: id }
            : { source: id, target: near }
        )
      if (random.next() < 0.2) graph.edges.pop()
    }
  if (kind === 5) {
    const { id } = any()
    graph.nodes = graph.nodes.filter((node) => node.id !== id)
    graph.edges = graph.edges.filter(
      ({ source, target }) => source !== id && target !== id
    )
  }
  if (kind === 6) any().position = { x: random.below(2400), y: 40 }
  if (kind === 7) any().label = `Changed ${step}`
  if (kind === 8) graph.edges.splice(random.below(graph.edges.length), 1)
  if (kind === 9 && random.next() < 0.4)
    graph.nodes.push(...graph.nodes.splice(random.below(COUNT), 1))
  if (random.next() < 0.1) {
    const edge = graph.edges[random.below(graph.edges.length)]
    ;[edge.source, edge.target] = [edge.target, edge.source]
  }
  if (random.next() < 0.1) any().attributes = { width: 90, height: 90 }
}

/**
 * With a list of groups, even an empty one, the memory reads the whole graph
 * each time.
 */
const READ_ALL = { groups: { groups: [] } }

/** The order in which places are summed up changes the last digit. */
const rounded = (nodes: readonly RawNode[]) =>
  nodes.map(({ position, ...node }) => ({
    ...node,
    x: Math.round(position!.x * 1e6),
    y: Math.round(position!.y * 1e6)
  }))

describe('places of new nodes in a large graph', () => {
  it.each([
    { layered: true, seed: 1 },
    { layered: true, seed: 2 },
    { layered: false, seed: 3 },
    { layered: false, seed: 4 },
    { layered: false, seed: 5 }
  ])(
    'are the same as when the whole graph is read ($layered, $seed)',
    async ({ layered, seed }) => {
      const random = generator(seed)
      const graph = graphOf(random, layered)
      const kept = createGraphPositionMemory()
      const whole = createGraphPositionMemory()
      // The part for large graphs loads with the first one.
      kept.prepare(graph)
      whole.prepare(graph, READ_ALL)
      await vi.dynamicImportSettled()
      const sizes = new Map<string, GraphNodeMeasurement>()
      let placed = 0
      for (let step = 0; step < 70; step++) {
        change(random, graph, step)
        placed += graph.nodes.filter(({ position }) => !position).length
        const input = structuredClone(graph) as RawGraph
        const found = kept.prepare(input)
        const expected = whole.prepare(input, READ_ALL)
        expect(rounded(found.nodes)).toEqual(rounded(expected.nodes))
        expect(found.edges).toEqual(expected.edges)

        if (random.next() < 0.3) continue
        // What the engine shows then, sometimes after a drag.
        const shown = structuredClone(found.nodes) as Mutable<RawNode>[]
        if (random.next() < 0.2)
          shown[random.below(shown.length)].position = {
            x: random.below(2400),
            y: random.below(2000)
          }
        for (const { id } of shown.slice(random.below(200)))
          if (!sizes.has(String(id)))
            sizes.set(String(id), {
              id,
              width: 30 + random.below(3) * 10,
              height: 30
            } as GraphNodeMeasurement)
        const snapshot = createGraphStore({ nodes: shown }).snapshot()
        kept.capture(snapshot, [...sizes.values()])
        whole.capture(snapshot, [...sizes.values()])
        if (random.next() < 0.05) {
          kept.clear()
          whole.clear()
        }
      }
      expect(placed).toBeGreaterThan(100)
    }
  )

  it('are searched again after an update with groups', async () => {
    const random = generator(8)
    const graph = graphOf(random, false)
    const kept = createGraphPositionMemory()
    const whole = createGraphPositionMemory()
    kept.prepare(graph)
    whole.prepare(graph, READ_ALL)
    await vi.dynamicImportSettled()
    for (let step = 0; step < 12; step++) {
      graph.nodes.push({ id: `late${step}` })
      graph.edges.push({ source: 'n1', target: `late${step}` })
      const found = kept.prepare(graph, step % 3 === 1 ? READ_ALL : {})
      expect(found).toEqual(whole.prepare(graph, READ_ALL))
    }
  })
})
