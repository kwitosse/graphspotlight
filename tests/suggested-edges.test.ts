import { describe, expect, it } from 'vitest'
import {
  suggestEdges,
  type SuggestedEdge,
  type SuggestEdgesOptions,
  type SuggestEdgesResult
} from '@graphspotlight/analytics'
import {
  createGraphStore,
  GraphError,
  serializeRawGraph,
  snapshotToRawGraph,
  type GraphId
} from '@graphspotlight/core'
import {
  createGraphEngine,
  createSuggestedEdgeLayer,
  type SuggestedEdgeEnds,
  type SuggestedEdgeLayerOptions
} from '@graphspotlight/engine'
import { renderGraphToSvg } from '@graphspotlight/engine/server'
import type { GraphLayerContext } from '@graphspotlight/renderer'

type Link = readonly [GraphId, GraphId]
const links = (text: string) =>
  text.split(' ').map((pair) => pair.split('-') as [string, string])
const raw = (edges: readonly Link[], nodes: readonly GraphId[] = []) => ({
  nodes: [...new Set([...nodes, ...edges.flat()])].map((id) => ({ id })),
  edges: edges.map(([source, target], index) => ({
    id: `edge ${index}`,
    source,
    target
  }))
})
const snapshot = (edges: readonly Link[], nodes?: readonly GraphId[]) =>
  createGraphStore(raw(edges, nodes)).snapshot()
const names = ({ suggestions }: SuggestEdgesResult) =>
  suggestions.map(({ nodeIds }) => nodeIds.join('-'))

// Ann and Bob share three friends, and so do no others without an edge.
const friends = links(
  'ann-cem ann-dee ann-eva bob-cem bob-dee bob-eva cem-dee fay-gus gus-hal hal-ida'
)

describe('suggestEdges', () => {
  it('returns pairs without an edge, with the shared neighbors as reason', () => {
    const graph = snapshot(friends)
    const result: SuggestEdgesResult = suggestEdges(graph)
    const best: SuggestedEdge = result.suggestions[0]!
    expect(best.nodeIds).toEqual(['ann', 'bob'])
    expect(best.sharedNodeIds).toEqual(['cem', 'dee', 'eva'])
    // Three neighbors each among the seven other nodes.
    expect(best.expectedShared).toBeCloseTo(9 / 7)
    expect(best.score).toBeCloseTo(2 / Math.log(3) + 1 / Math.log(2))
    expect(names(result)).toEqual(['ann-bob', 'cem-eva', 'dee-eva'])
    expect(result.status).toBe('complete')
    expect(result.edgeVisits).toBeGreaterThan(friends.length)
    expect(result.graphVersion).toBe(graph.version)
    expect(graph.edges).toHaveLength(friends.length)
  })

  it('ignores direction, loops and repeated edges', () => {
    const plain = suggestEdges(snapshot(friends))
    const noisy = suggestEdges(
      snapshot([
        ...friends,
        ...friends.map(([a, b]) => [b, a] as const),
        ['ann', 'ann'],
        ['bob', 'cem']
      ])
    )
    expect(noisy.suggestions).toEqual(plain.suggestions)
  })

  it('leaves out what the numbers of neighbors explain', () => {
    // Everybody but the two hubs knows both of them, and nobody else.
    const people = Array.from({ length: 10 }, (_, index) => `p${index}`)
    const hubs = people.flatMap((id): Link[] => [
      ['x', id],
      ['y', id]
    ])
    // Ten shared neighbors, and ten of ten others are expected.
    expect(names(suggestEdges(snapshot(hubs)))).not.toContain('x-y')
    // In a larger graph, the same ten are a surprise.
    const more = Array.from({ length: 40 }, (_, index) => `q${index}`)
    expect(names(suggestEdges(snapshot(hubs, more)))[0]).toBe('x-y')
  })

  it('answers for one node, which comes first', () => {
    const options: SuggestEdgesOptions = { nodeId: 'eva' }
    expect(names(suggestEdges(snapshot(friends), options))).toEqual([
      'eva-cem',
      'eva-dee'
    ])
    expect(names(suggestEdges(snapshot(friends), { nodeId: 'zoe' }))).toEqual(
      []
    )
    const numbers = snapshot([
      [1, 3],
      [1, 4],
      [2, 3],
      [2, 4],
      [5, 6]
    ])
    expect(
      suggestEdges(numbers, { nodeId: '2' }).suggestions[0]!.nodeIds
    ).toEqual([2, 1])
  })

  it('can ask for more shared neighbors', () => {
    const options: SuggestEdgesOptions = { minShared: 3 }
    expect(names(suggestEdges(snapshot(friends), options))).toEqual(['ann-bob'])
  })

  it('asks whether two nodes can be connected', () => {
    const graph = snapshot(friends)
    expect(
      names(
        suggestEdges(graph, {
          maxSuggestions: 1,
          canConnect: ({ id }, other) => `${id}-${other.id}` !== 'ann-bob'
        })
      )
    ).toEqual(['cem-eva'])
  })

  it('keeps the best ones when there are more than it may return', () => {
    let state = 5
    const next = () => (state = (state * 48271) % 2147483647) / 2147483647
    const edges = Array.from({ length: 900 }, (): Link => [
      Math.floor(next() * 150),
      Math.floor(next() * 150)
    ])
    const all = suggestEdges(snapshot(edges), { maxSuggestions: 100_000 })
    expect(all.suggestions.length).toBeGreaterThan(1500)
    expect(
      suggestEdges(snapshot(edges), { maxSuggestions: 7 }).suggestions
    ).toEqual(all.suggestions.slice(0, 7))
    const linked = new Set(
      edges.flatMap(([a, b]) => [`${a}-${b}`, `${b}-${a}`])
    )
    for (const { nodeIds, sharedNodeIds, expectedShared } of all.suggestions) {
      expect(linked.has(nodeIds.join('-'))).toBe(false)
      expect(sharedNodeIds.length).toBeGreaterThan(expectedShared)
      expect(sharedNodeIds.length).toBeGreaterThan(1)
      for (const shared of sharedNodeIds)
        for (const id of nodeIds)
          expect(linked.has(`${shared}-${id}`)).toBe(true)
    }
  })

  it('stops at its budget and rejects wrong options', () => {
    const graph = snapshot(friends)
    const stopped = suggestEdges(graph, { maxEdgeVisits: 0 })
    expect(stopped).toMatchObject({ status: 'edges', suggestions: [] })
    expect(names(suggestEdges(snapshot([])))).toEqual([])
    for (const options of [
      { minShared: 0 },
      { maxSuggestions: 0 },
      { maxEdgeVisits: -1 },
      { minShared: 1.5 }
    ])
      expect(() => suggestEdges(graph, options)).toThrow(GraphError)
  })
})

describe('createSuggestedEdgeLayer', () => {
  const graph = {
    nodes: [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 3, position: { x: 100, y: 150 } }
    ],
    edges: [{ id: 'real', source: 'a', target: 3 }]
  }
  const pair: SuggestedEdgeEnds = { nodeIds: ['a', 'b'] }
  /** What the layer draws for the current picture of an engine. */
  function setup(options: SuggestedEdgeLayerOptions) {
    let drawn!: GraphLayerContext['snapshot']
    const engine = createGraphEngine({
      graph,
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render: (next) => void (drawn = next)
      }
    })
    const layer = createSuggestedEdgeLayer(options)
    const context = () => {
      engine.render()
      return {
        snapshot: drawn,
        viewport: engine.getViewport()
      } as GraphLayerContext
    }
    return {
      engine,
      layer,
      shapes: () => layer.svg!(context()),
      bounds: () => layer.bounds!(context())
    }
  }

  it('draws a dashed arc with a question mark, the same at every zoom', () => {
    const options: SuggestedEdgeLayerOptions = {
      id: 'gaps',
      suggestions: [pair]
    }
    const { engine, layer, shapes, bounds } = setup(options)
    expect(layer.id).toBe('gaps')
    const [line, , mark] = shapes()
    expect(line).toMatchObject({
      type: 'path',
      commands: [
        ['M', 0, 0],
        ['Q', 100, 48, 200, 0]
      ],
      fill: 'none',
      strokeWidth: 2,
      strokeDash: [6, 5]
    })
    expect(mark).toMatchObject({ type: 'text', text: '?', x: 100 })
    expect(bounds()).toMatchObject([{ x: 0, y: 0, width: 200, height: 24 }])

    engine.setViewport({ zoom: 0.5 })
    expect(shapes()[0]).toMatchObject({ strokeWidth: 4, strokeDash: [12, 10] })
    // A short line has no room for the mark, but stays dashed.
    engine.setViewport({ zoom: 0.1 })
    expect(shapes()).toHaveLength(1)
    engine.destroy()
  })

  it('follows nodes, and disappears and fades with them', () => {
    let suggestions = [pair, { nodeIds: ['b', '3'] as const }]
    const { engine, shapes } = setup({
      suggestions: () => suggestions,
      color: '#0b7566'
    })
    expect(shapes()).toHaveLength(6)
    expect(shapes()[0]).toMatchObject({ stroke: '#0b7566' })
    engine.store.updateNodePositions([{ id: 'a', position: { x: 9, y: 7 } }])
    expect(shapes()[0]).toMatchObject({
      commands: [['M', 9, 7], expect.anything()]
    })
    engine.setStyleRules({
      nodes: [
        {
          id: 'dim',
          when: ({ id }) => id === 'a',
          appearance: { node: { opacity: 0.3 } }
        }
      ]
    })
    expect(shapes()[0]).toMatchObject({ opacity: 0.3 })
    engine.setViewFilters([
      { id: 'no-a', kind: 'node-filter', predicate: ({ id }) => id !== 'a' }
    ])
    expect(shapes()).toHaveLength(3)
    suggestions = [{ nodeIds: ['b', 'missing'] }]
    expect(shapes()).toEqual([])
    engine.destroy()
  })

  it('moves the question mark off a node on its way', () => {
    const { engine, shapes } = setup({ suggestions: [pair] })
    engine.store.updateNodePositions([{ id: 3, position: { x: 100, y: 24 } }])
    const [line, circle, mark] = shapes()
    expect(line).toMatchObject({ commands: [['M', 0, 0], expect.anything()] })
    expect(circle).toMatchObject({ type: 'circle' })
    const { cx, cy } = circle as { cx: number; cy: number }
    expect(mark).toMatchObject({ x: cx })
    expect(Math.hypot(cx - 100, cy - 24)).toBeGreaterThan(19)
    engine.destroy()
  })

  it('is part of the picture and never of the data', async () => {
    const { engine, shapes } = setup({ suggestions: [pair] })
    expect(shapes()).not.toEqual([])
    expect(engine.store.snapshot().edges.map(({ id }) => id)).toEqual(['real'])
    expect(engine.viewSnapshot().edges).toHaveLength(1)
    expect(
      serializeRawGraph(snapshotToRawGraph(engine.store.snapshot()))
    ).not.toContain('suggest')
    engine.destroy()

    const picture = await renderGraphToSvg({
      graph,
      layers: () => [createSuggestedEdgeLayer({ suggestions: [pair] })]
    })
    expect(picture.svg).toContain('stroke-dasharray')
    expect(picture.svg).toContain('?</text>')
  })
})
