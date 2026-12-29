import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import {
  createChainSearch,
  createPatternSearch,
  createRingSearch,
  createStarSearch,
  createTriangleSearch,
  findPattern,
  findPatternInSlices,
  type FindPatternResult,
  type GraphPattern
} from '@graphspotlight/analytics'
import {
  createGraphStore,
  type GraphEdge,
  type GraphNode,
  type GraphSnapshot,
  type RawEdgeInput
} from '@graphspotlight/core'

const graphOf = (
  names: string,
  edges: readonly (string | RawEdgeInput)[]
): GraphSnapshot =>
  createGraphStore({
    nodes: names.split(' ').map((id) => ({ id, data: { kind: id[0] } })),
    edges: edges.map((edge, index) => {
      if (typeof edge !== 'string') return edge
      const [source, sign, target] = edge.split(/(-|>)/)
      return {
        id: `${edge} ${index}`,
        source: source!,
        target: target!,
        directed: sign === '>'
      }
    })
  }).snapshot()

const kindIs = (kind: string) => (node: GraphNode<unknown>) =>
  (node.data as { kind: string }).kind === kind
const setsOf = ({ matches }: FindPatternResult) =>
  matches.map(({ nodeIds }) => [...nodeIds].sort().join(' ')).sort()

const read = (file: string): unknown =>
  JSON.parse(
    readFileSync(
      new URL(`./fixtures/networkx/${file}.json`, import.meta.url),
      'utf8'
    )
  )

describe('NetworkX finds the same places', () => {
  const { graphs } = read('reference') as {
    graphs: readonly {
      readonly name: string
      readonly directed: boolean
      readonly nodes: number
      readonly edges: readonly (readonly [number, number, number])[]
    }[]
  }
  const answers = read('patterns') as Record<
    string,
    Record<string, readonly (readonly number[])[] | null>
  >
  const ofKind = (kind: number) => (node: GraphNode) =>
    Number(node.id) % 3 === kind
  const isEven = ofKind(0)
  const weighs = (least: number) => (edge: GraphEdge) =>
    (edge.data as number) >= least
  const both = { directed: false }
  const patterns: Record<string, GraphPattern> = {
    'shared by kind': {
      nodes: [
        { id: 'a', where: isEven },
        { id: 'b', where: isEven },
        { id: 'c', where: ofKind(1) },
        { id: 'd', where: ofKind(2) }
      ],
      edges: ['ac', 'bc', 'ad', 'bd'].map((ends) => ({
        source: ends[0]!,
        target: ends[1]!,
        ...both
      }))
    },
    'heavy chain': {
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { source: 'a', target: 'b', where: weighs(5) },
        { source: 'b', target: 'c', where: weighs(7) }
      ]
    }
  }
  const searches = {
    triangle: createTriangleSearch(),
    square: createRingSearch({ minNodes: 4, maxNodes: 4 }),
    'ring of five': createRingSearch({ minNodes: 5, maxNodes: 5 }),
    feedback: createRingSearch({ directed: true, maxNodes: 3 })
  }

  for (const { name, directed, nodes, edges } of graphs) {
    const graph = createGraphStore({
      nodes: Array.from({ length: nodes }, (_, id) => ({ id })),
      edges: edges.map(([source, target, weight], id) => ({
        id,
        source,
        target,
        directed,
        data: weight
      }))
    }).snapshot()
    const inOrder = ({ matches, status }: FindPatternResult) => {
      expect(status).toBe('complete')
      return matches
        .map(({ nodeIds }) => nodeIds.map(Number).sort((a, b) => a - b))
        .sort((a, b) => {
          const at = a.findIndex((node, index) => node !== b[index])
          return at < 0 ? 0 : a[at]! - b[at]!
        })
    }
    for (const [pattern, expected] of Object.entries(answers[name]!))
      if (expected)
        it(`${name}, ${pattern}`, async () => {
          const options = { maxMatches: 10_000 }
          const found = patterns[pattern]
            ? findPattern(graph, patterns[pattern], options)
            : await searches[pattern as keyof typeof searches].run(
                graph,
                options
              )
          expect(inOrder(found)).toEqual(expected)
        })
  }
})

/** Tries every way to put the pattern into the graph. */
function tryAll(
  graph: GraphSnapshot,
  { nodes, edges }: GraphPattern
): string[] {
  const found = new Set<string>()
  const taken: GraphNode[] = []
  const fits = (
    line: GraphPattern['edges'][number],
    edge: GraphEdge
  ): boolean => {
    const place = (id: string) => taken[nodes.findIndex((n) => n.id === id)]!
    const [from, to] = [place(line.source).key, place(line.target).key]
    const isForward = edge.sourceKey === from && edge.targetKey === to
    const isBack = edge.sourceKey === to && edge.targetKey === from
    return (
      (isForward || (isBack && (line.directed === false || !edge.directed))) &&
      (line.where?.(edge) ?? true)
    )
  }
  const assign = (
    lines: GraphPattern['edges'],
    free: readonly GraphEdge[]
  ): boolean => {
    const [line, ...rest] = lines
    return (
      !line ||
      free.some(
        (edge) =>
          fits(line, edge) &&
          assign(
            rest,
            free.filter((other) => other !== edge)
          )
      )
    )
  }
  const place = () => {
    if (taken.length === nodes.length) {
      if (
        !edges.some(
          (line) => line.absent && graph.edges.some((edge) => fits(line, edge))
        ) &&
        assign(
          edges.filter(({ absent }) => !absent),
          graph.edges
        )
      )
        found.add(
          taken
            .map(({ key }) => key)
            .sort()
            .join(' ')
        )
      return
    }
    for (const node of graph.nodes) {
      const { where } = nodes[taken.length]!
      if (taken.includes(node) || (where && !where(node))) continue
      taken.push(node)
      place()
      taken.pop()
    }
  }
  place()
  return [...found].sort()
}

it('finds the same places as trying every way, in random graphs', () => {
  let seed = 7
  const random = (count: number) => {
    seed = (seed * 48_271) % 2_147_483_647
    return seed % count
  }
  const isA = kindIs('a')
  const isB = kindIs('b')
  const isMarked = (edge: GraphEdge) => String(edge.id).endsWith('1')
  const nodeKinds = [undefined, undefined, isA, isB]
  let places = 0
  for (let round = 0; round < 1_500; round += 1) {
    const names = Array.from(
      { length: 3 + random(4) },
      (_, index) => `${'ab'[random(2)]}${index}`
    )
    // Loops, edges side by side and both kinds of direction.
    const graph = graphOf(
      names.join(' '),
      Array.from(
        { length: 2 + random(12) },
        () =>
          `${names[random(names.length)]}${'->'[random(2)]}${names[random(names.length)]}`
      )
    )
    const size = 1 + random(4)
    const edge = (source: number, target: number) => ({
      source: String(source),
      target: String(target),
      ...(random(2) === 0 && { directed: false }),
      ...(random(4) === 0 && { where: isMarked })
    })
    const pattern: GraphPattern = {
      nodes: Array.from({ length: size }, (_, id) => ({
        id: String(id),
        where: nodeKinds[random(4)]
      })),
      edges: [
        ...Array.from({ length: size - 1 }, (_, index) =>
          random(2) === 0
            ? edge(index + 1, random(index + 1))
            : edge(random(index + 1), index + 1)
        ),
        ...Array.from({ length: random(3) }, () => ({
          ...edge(random(size), random(size)),
          ...(random(2) === 0 && { absent: true })
        }))
      ]
    }
    const expected = tryAll(graph, pattern)
    places += expected.length
    const found = findPattern(graph, pattern)
    expect(setsOf(found), JSON.stringify({ round, pattern })).toEqual(expected)
    expect(found.status).toBe('complete')
  }
  expect(places).toBeGreaterThan(1_000)
})

describe('findPattern', () => {
  const people = graphOf('p1 p2 p3 a1 a2 k1 k2', [
    'p1>a1',
    'p2>a1',
    'p3>a2',
    'p1>k1',
    'p2>k1',
    'p2>k1',
    'p3>k2',
    'p1-p2'
  ])
  const shared: GraphPattern = {
    nodes: [
      { id: 'one', where: kindIs('p') },
      { id: 'other', where: kindIs('p') },
      { id: 'address', where: kindIs('a') },
      { id: 'account', where: kindIs('k') }
    ],
    edges: [
      { source: 'one', target: 'address' },
      { source: 'other', target: 'address' },
      { source: 'one', target: 'account' },
      { source: 'other', target: 'account' }
    ]
  }

  it('gives a node for each place, and all edges between them that fit', () => {
    const { matches, status } = findPattern(people, shared)
    expect(status).toBe('complete')
    expect(matches).toEqual([
      {
        nodeIds: ['p1', 'p2', 'a1', 'k1'],
        // Both edges from p2 to its account, but not the one between the two.
        edgeIds: ['p1>a1 0', 'p2>a1 1', 'p1>k1 3', 'p2>k1 4', 'p2>k1 5']
      }
    ])
  })

  it('leaves out places with an edge that must be absent', () => {
    const strangers = {
      ...shared,
      edges: [
        ...shared.edges,
        { source: 'one', target: 'other', directed: false, absent: true }
      ]
    }
    expect(findPattern(people, strangers).matches).toEqual([])
  })

  it('says when there are more places, or when the work ended the search', () => {
    const names = Array.from({ length: 12 }, (_, index) => `n${index}`)
    const all = graphOf(
      names.join(' '),
      names.flatMap((a, i) => names.slice(i + 1).map((b) => `${a}-${b}`))
    )
    const pair: GraphPattern = {
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }]
    }
    expect(findPattern(all, pair, { maxMatches: 66 })).toMatchObject({
      status: 'complete',
      matches: { length: 66 }
    })
    expect(findPattern(all, pair, { maxMatches: 65 })).toMatchObject({
      status: 'matches',
      matches: { length: 65 }
    })
    const cut = findPattern(all, pair, { maxSteps: 40 })
    expect(cut.status).toBe('steps')
    expect(cut.matches.length).toBeLessThan(66)
  })

  it('finds a large symmetric pattern once, without trying every way', () => {
    const leaves = Array.from({ length: 15 }, (_, index) => `n${index}`)
    const star = graphOf(
      ['hub', ...leaves].join(' '),
      leaves.map((leaf) => `hub>${leaf}`)
    )
    const pattern = {
      nodes: ['hub', ...leaves].map((id) => ({ id })),
      edges: leaves.map((target) => ({ source: 'hub', target }))
    }
    const { matches, steps } = findPattern(star, pattern)
    expect(matches).toHaveLength(1)
    expect(steps).toBeLessThan(1_000_000)
  })

  it.each([
    [{ nodes: [], edges: [] }, /at least one node/],
    [{ nodes: [{ id: 'a' }, { id: 'a' }], edges: [] }, /have the ID "a"/],
    [{ nodes: [{ id: 'a' }, { id: 'b' }], edges: [] }, /Nothing connects "b"/],
    [
      {
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b', absent: true }]
      },
      /Nothing connects "b"/
    ],
    [
      { nodes: [{ id: 'a' }], edges: [{ source: 'a', target: 'c' }] },
      /leads to "c"/
    ],
    [
      {
        nodes: Array.from({ length: 17 }, (_, id) => ({ id: String(id) })),
        edges: []
      },
      /up to 16 nodes/
    ]
  ])('explains what is wrong with a pattern (%#)', (pattern, message) => {
    expect(() => findPattern(people, pattern)).toThrow(message)
  })

  it('gives the same answer in slices, and can be stopped', async () => {
    await expect(findPatternInSlices(people, shared)).resolves.toEqual(
      findPattern(people, shared)
    )
    const abort = new AbortController()
    abort.abort(new Error('enough'))
    await expect(
      findPatternInSlices(people, shared, { signal: abort.signal })
    ).rejects.toThrow('enough')
    await expect(
      findPatternInSlices(people, { nodes: [], edges: [] })
    ).rejects.toThrow(/at least one node/)
  })
})

describe('shapes', () => {
  it('finds stars with all their leaves, the largest first', async () => {
    const graph = graphOf('a b c d e f g h i j', [
      'a>b',
      'c>a',
      'a-d',
      'a-d',
      'e-f',
      'e-g',
      'e-h',
      'e-i',
      'a-e',
      'i-j'
    ])
    const { matches, status } = await createStarSearch().run(graph)
    expect(status).toBe('complete')
    expect(matches.map(({ nodeIds }) => nodeIds.join(''))).toEqual([
      'abcd',
      'efgh'
    ])
    // Both edges to the same leaf, but not the one to the next star.
    expect(matches[0]!.edgeIds).toHaveLength(4)
    const { matches: large } = await createStarSearch({ minLeaves: 4 }).run(
      graph
    )
    expect(large).toEqual([])
  })

  it('finds whole chains with the nodes at both ends', async () => {
    const graph = graphOf('a b c d e f g h i j k l m n', [
      // From the branch at a to the leaf e, mostly against the names.
      'b>a',
      'c>b',
      'c>d',
      'e>d',
      'a-f',
      'a-g',
      // A way back to a, and a circle on its own.
      'g-h',
      'h-i',
      'i-a',
      'j-k',
      'k-l',
      'l-m',
      'm-n',
      'n-j'
    ])
    const { matches, status } = await createChainSearch().run(graph)
    expect(status).toBe('complete')
    expect(matches.map(({ nodeIds }) => nodeIds.join(''))).toEqual(['edcba'])
    expect(matches[0]!.edgeIds).toHaveLength(4)
    const short = await createChainSearch({ minNodes: 6 }).run(graph)
    expect(short.matches).toEqual([])
  })

  it('finds rings without a shortcut, the smallest first', async () => {
    const graph = graphOf('a b c d e f g h', [
      'a>b',
      'b>c',
      'c>d',
      'd>a',
      // A ring against the direction, and with a shortcut.
      'd>e',
      'e>f',
      'g>f',
      'h>g',
      'h>d',
      'h>e'
    ])
    const { matches } = await createRingSearch().run(graph)
    expect(matches.map(({ nodeIds }) => [...nodeIds].sort().join(''))).toEqual([
      'abcd',
      'efgh'
    ])
    const { matches: around } = await createRingSearch({ directed: true }).run(
      graph
    )
    expect(around.map(({ nodeIds }) => nodeIds.join(''))).toEqual(['abcd'])
    const few = await createRingSearch().run(graph, { maxMatches: 1 })
    expect(few).toMatchObject({ status: 'matches', matches: { length: 1 } })
  })

  it('takes a pattern of your own, and other words', async () => {
    const search = createPatternSearch(
      {
        nodes: [{ id: 'x' }, { id: 'y' }],
        edges: [{ source: 'x', target: 'y' }]
      },
      { id: 'pairs', label: 'Pairs' }
    )
    expect(search).toMatchObject({ id: 'pairs', label: 'Pairs', meaning: '' })
    expect(setsOf(await search.run(graphOf('a b c', ['a>b'])))).toEqual(['a b'])
    expect(createRingSearch({ label: 'Ringe' }).label).toBe('Ringe')
    expect(createRingSearch({ directed: true }).meaning).toBe(
      '3 to 6 nodes in a circle, in the direction of the edges.'
    )
  })

  it.each([
    () => createStarSearch({ minLeaves: 1 }),
    () => createChainSearch({ minNodes: 2 }),
    () => createRingSearch({ minNodes: 2 }),
    () => createRingSearch({ minNodes: 5, maxNodes: 4 }),
    () => createRingSearch({ maxNodes: 13 })
  ])('refuses sizes that make no shape (%#)', (create) => {
    expect(create).toThrow()
  })
})
