import { describe, expect, it, vi } from 'vitest'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  analyzeUndirectedConnectivity,
  createConnectionsQuestion,
  createConnectorsQuestion,
  createCoreQuestion,
  createGroupsQuestion,
  createInfluenceQuestion,
  createLinksQuestion,
  createPartsQuestion,
  createWeakPointsQuestion,
  createWeaklyConnectedComponents,
  estimateBetweenness,
  estimateEdgeBetweenness,
  type AnalysisAnswer,
  type AnalysisQuestion
} from '@graphspotlight/analytics'
import type { GraphAnalysisQuestion } from '@graphspotlight/engine'

const toGraph = (pairs: readonly string[], more: readonly string[] = []) => {
  const names = new Set([...pairs.flatMap((pair) => pair.split(' ')), ...more])
  const graph: RawGraph<unknown, { strength: number }> = {
    nodes: [...names].map((id) => ({ id, label: id.toUpperCase() })),
    edges: pairs.map((pair) => {
      const [source, target] = pair.split(' ') as [string, string]
      return { id: pair, source, target, data: { strength: 1 } }
    })
  }
  return createGraphStore(graph).snapshot()
}
/** Two triangles with one edge between them, and a pair on its own. */
const small = toGraph(['a b', 'b c', 'c a', 'c d', 'd e', 'e f', 'f d', 'x y'])
const numbers = ({ nodeValues }: AnalysisAnswer) =>
  Object.fromEntries(nodeValues!)

describe('ready-made questions', () => {
  it('fit the analysis panel without a cast', () => {
    const questions: readonly GraphAnalysisQuestion<string, number>[] = [
      createConnectorsQuestion(),
      createInfluenceQuestion<number>({ weight: ({ data }) => data ?? 0 })
    ]
    expect(questions.map(({ id }) => id)).toEqual(['connectors', 'influence'])
  })

  it('counts neighbors once', async () => {
    const twice = toGraph(['a b', 'b a', 'b b', 'b c'])
    const answer = await createConnectionsQuestion().run(twice)
    expect(numbers(answer)).toEqual({ a: 1, b: 2, c: 1 })
    expect(answer.certainty).toBe('exact')
  })

  it('finds what connects the others', async () => {
    const nodes = await createConnectorsQuestion().run(small)
    expect(nodes.certainty).toBe('exact')
    expect(nodes.sampled).toBeUndefined()
    expect(nodes.nodeValues).toEqual(
      estimateBetweenness(small, { direction: 'both' }).scores.map(
        ({ nodeId, betweenness }) => [nodeId, betweenness]
      )
    )
    expect(numbers(nodes).c).toBeGreaterThan(numbers(nodes).a!)
    expect(nodes.formatValue!(0.125)).toMatch(/13\s?%/)

    const edges = await createLinksQuestion().run(small)
    expect(edges.edgeValues).toEqual(
      estimateEdgeBetweenness(small, { direction: 'both' }).scores.map(
        ({ edgeId, betweenness }) => [edgeId, betweenness]
      )
    )
    const best = [...edges.edgeValues!].sort((a, b) => b[1] - a[1])[0]
    expect(best![0]).toBe('c d')
  })

  it('says how many nodes an estimate looked at', async () => {
    const answer = await createConnectorsQuestion({ samples: 3 }).run(small)
    expect(answer).toMatchObject({ certainty: 'estimated', sampled: 3 })
  })

  it('gives a share of the influence to each node', async () => {
    const answer = await createInfluenceQuestion().run(small)
    const sum = answer.nodeValues!.reduce((all, [, share]) => all + share, 0)
    expect(sum).toBeCloseTo(1, 6)
    expect(answer.certainty).toBe('exact')
  })

  it('finds the dense core', async () => {
    const answer = await createCoreQuestion().run(small)
    expect(numbers(answer)).toMatchObject({ a: 2, d: 2, x: 1 })
  })

  it('names groups after their center', async () => {
    const answer = await createGroupsQuestion().run(small)
    expect(answer.nodeGroups).toEqual([
      { name: 'Around C', nodeIds: ['a', 'b', 'c'] },
      { name: 'Around D', nodeIds: ['d', 'e', 'f'] },
      { name: 'Around X', nodeIds: ['x', 'y'] }
    ])
    expect(answer.certainty).toBe('estimated')

    const german = await createGroupsQuestion({
      groupName: (node) => `Um ${node}`,
      meaning: (groups) => `${groups} Gruppen`
    }).run(small)
    expect(german.nodeGroups![0]!.name).toBe('Um C')
    expect(german.meaning).toBe('3 Gruppen')
  })

  it('keeps groups with the same center name apart', async () => {
    const graph = createGraphStore({
      nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id, label: 'Node' })),
      edges: [
        { id: 1, source: 'a', target: 'b' },
        { id: 2, source: 'c', target: 'd' }
      ]
    }).snapshot()
    const { nodeGroups } = await createPartsQuestion().run(graph)
    expect(nodeGroups!.map(({ name }) => name)).toEqual([
      'Around Node',
      'Around Node (2)'
    ])
  })

  it('tells whether everything is connected', async () => {
    const question = createPartsQuestion()
    const parts = await question.run(small)
    expect(parts.nodeGroups!.map(({ nodeIds }) => nodeIds.length)).toEqual([
      6, 2
    ])
    expect(parts.meaning).toContain('No, there are 2 parts')
    expect((await question.run(toGraph(['a b']))).meaning).toMatch(/^Yes/)
    // Nothing is connected and nothing is apart.
    expect((await question.run(toGraph([]))).nodeGroups).toEqual([])
  })

  it('counts what loses the rest of the graph', async () => {
    const question = createWeakPointsQuestion()
    expect(numbers(await question.run(small))).toEqual({
      ...{ a: 0, b: 0, c: 2, d: 2 },
      ...{ e: 0, f: 0, x: 0, y: 0 }
    })
    const star = await question.run(toGraph(['m a', 'm b', 'm c']))
    expect(numbers(star)).toEqual({ m: 2, a: 0, b: 0, c: 0 })
  })

  it('agrees with a search without the node, in random graphs', async () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let round = 0; round < 60; round++) {
      const size = 2 + Math.floor(random() * 14)
      const names = Array.from({ length: size }, (_, index) => `n${index}`)
      const pairs = new Set(
        Array.from(
          { length: Math.floor(random() * size * 1.6) },
          () =>
            `${names[Math.floor(random() * size)]} ${names[Math.floor(random() * size)]}`
        )
      )
      const graph = toGraph([...pairs], names)
      const found = numbers(await createWeakPointsQuestion().run(graph))
      const { articulationNodeIds } = analyzeUndirectedConnectivity(graph, {
        projection: 'undirected'
      })
      const parts = createWeaklyConnectedComponents(graph)
      for (const name of names) {
        const own = parts.find((part) => part.includes(name))!
        const rest = createWeaklyConnectedComponents(
          toGraph(
            [...pairs].filter((pair) => !pair.split(' ').includes(name)),
            names.filter((other) => other !== name)
          )
        ).filter((part) => own.includes(part[0]!))
        const largest = Math.max(0, ...rest.map(({ length }) => length))
        expect(found[name]).toBe(own.length - 1 - largest)
        expect(found[name]! > 0).toBe(articulationNodeIds.includes(name))
      }
    }
  })

  it('stops, and lets the page work in between', async () => {
    const size = 20_000
    const graph = createGraphStore({
      nodes: Array.from({ length: size }, (_, id) => ({ id })),
      edges: Array.from({ length: size * 2 }, (_, id) => ({
        id,
        source: id % size,
        // One large part, so that the work takes much longer than the two ticks.
        target: id < size ? (id + 1) % size : (id * 7919 + 13) % size
      }))
    }).snapshot()
    // Every step takes long on this clock, however fast the machine is.
    let time = 0
    const clock = vi
      .spyOn(performance, 'now')
      .mockImplementation(() => (time += 100))
    const abort = new AbortController()
    let others = 0
    const page = new MessageChannel()
    page.port1.onmessage = () => {
      if (++others === 2) abort.abort()
      else page.port2.postMessage(null)
    }
    page.port2.postMessage(null)
    try {
      const run = createConnectorsQuestion().run(graph, {
        signal: abort.signal
      })
      await expect(run).rejects.toMatchObject({ name: 'AbortError' })
      expect(others).toBe(2)
    } finally {
      page.port1.close()
      clock.mockRestore()
    }
  })

  it('takes other words', () => {
    const makers: ((texts: {
      label: string
      question: string
    }) => AnalysisQuestion)[] = [
      createConnectionsQuestion,
      createConnectorsQuestion,
      createCoreQuestion,
      createGroupsQuestion,
      createInfluenceQuestion,
      createLinksQuestion,
      createPartsQuestion,
      createWeakPointsQuestion
    ]
    const ids = makers.map((make) => {
      const { id, label, question } = make({ label: 'L', question: 'Q?' })
      expect([label, question]).toEqual(['L', 'Q?'])
      return id
    })
    expect(new Set(ids).size).toBe(8)
  })
})
