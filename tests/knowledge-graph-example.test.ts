import {
  createGraphStore,
  createNeighborLoader,
  snapshotToRawGraph
} from '@graphspotlight/core'
import { expect, it } from 'vitest'

import {
  sampleNodes,
  sampleRelationships
} from '../examples/react/knowledge-graph/src/data/sample'
import { createSampleSource } from '../examples/react/knowledge-graph/src/neo4j/sampleSource'
import { toGraph } from '../examples/react/knowledge-graph/src/neo4j/toGraph'
import {
  findPath,
  toVisibleGraph,
  withUtilization
} from '../examples/react/knowledge-graph/src/visibleGraph'

const { signal } = new AbortController()
const nothingHidden = {
  kinds: new Set<string>(),
  types: new Set<string>(),
  nodes: new Set<string>(),
  focus: null
}

async function loadEverything() {
  const source = createSampleSource(0)
  const store = createGraphStore(toGraph(await source.start(signal)))
  const loader = createNeighborLoader({
    store,
    transport: async ({ nodeId, signal }) =>
      toGraph(await source.neighbors(String(nodeId), signal))
  })
  const done = new Set<unknown>()
  for (;;) {
    const next = store.getNodes().find(({ id }) => !done.has(id))
    if (!next) return store
    done.add(next.id)
    expect((await loader.load(next.id)).status).toBe('success')
    // The badge shows degree minus loaded edges, so this has to reach zero.
    expect(store.getIncidentEdges(next.id)).toHaveLength(next.data!.degree)
  }
}

it('loads the complete sample neighbor by neighbor', async () => {
  const store = await loadEverything()
  expect(store.getNodes()).toHaveLength(sampleNodes.length)
  expect(store.getEdges()).toHaveLength(sampleRelationships.length)
})

it('turns driver rows into nodes and directed edges with plain values', () => {
  const integer = (value: number, safe = true) => ({
    inSafeRange: () => safe,
    toNumber: () => value,
    toString: () => (safe ? String(value) : '9007199254740993')
  })
  const relationship = {
    elementId: 'r1',
    type: 'WORKS_AT',
    startNodeElementId: 'a',
    endNodeElementId: 'b',
    properties: { since: integer(2012), utilization: integer(88) }
  }
  const node = (elementId: string, labels: string[], properties: object) => ({
    elementId,
    labels,
    properties: { ...properties }
  })
  const graph = toGraph([
    {
      node: node('a', ['Person'], { name: 'Amara', big: integer(0, false) }),
      relationships: [relationship],
      degree: 3
    },
    { node: node('b', [], {}), relationships: [relationship], degree: 1 }
  ])
  expect(graph.nodes.map(({ id, label }) => [id, label])).toEqual([
    ['a', 'Amara'],
    ['b', 'Node']
  ])
  expect(graph.nodes[0]?.data?.properties.big).toBe('9007199254740993')
  // The relationship is in both rows but becomes one edge.
  expect(graph.edges).toEqual([
    {
      id: 'r1',
      source: 'a',
      target: 'b',
      directed: true,
      label: 'works at',
      data: {
        type: 'WORKS_AT',
        properties: { since: 2012, utilization: 88 },
        utilization: 88
      }
    }
  ])
})

it('finds paths only through visible nodes', async () => {
  const store = await loadEverything()
  const graph = snapshotToRawGraph(store.snapshot())
  const id = (name: string) =>
    graph.nodes.find((node) => node.label === name)!.id as string
  const [from, to] = [id('Night air transects'), id('Urban climate')]
  const path = findPath(toVisibleGraph(graph, nothingHidden), from, to)
  expect(path?.edges).toHaveLength(2)
  const withoutPapers = toVisibleGraph(graph, {
    ...nothingHidden,
    kinds: new Set(['Paper'])
  })
  expect(withoutPapers.nodes.some(({ data }) => data.kind === 'Paper')).toBe(
    false
  )
  expect(findPath(withoutPapers, from, to)).toBeNull()
})

it('changes the utilization of one edge without touching the loaded graph', async () => {
  const store = await loadEverything()
  const graph = snapshotToRawGraph(store.snapshot())
  const pipe = graph.edges!.find(({ data }) => data?.utilization !== undefined)!
  const before = pipe.data!.utilization
  const changed = withUtilization(graph, new Map([[String(pipe.id), 0]]))
  const differing = changed.edges!.filter(
    ({ data }, index) =>
      data?.utilization !== graph.edges![index]?.data?.utilization
  )
  expect(differing.map(({ id }) => id)).toEqual([pipe.id])
  expect(pipe.data!.utilization).toBe(before)
})
