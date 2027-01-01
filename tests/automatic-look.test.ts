import { describe, expect, it, vi } from 'vitest'

import {
  createGraphStore,
  type RawEdge,
  type RawGraphInput,
  type RawNode
} from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphEngineOptions
} from '@graphspotlight/engine'
import {
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const normal = GRAPHORA_LIGHT_THEME.node

const frames = new WeakMap<GraphEngine, () => RenderSnapshot>()

function createEngine(
  graph: RawGraphInput,
  options: Partial<GraphEngineOptions> = {}
): GraphEngine {
  const render = vi.fn<(snapshot: RenderSnapshot) => void>()
  const engine = createGraphEngine({
    graph,
    // Wide enough for every node in a row.
    viewport: createViewport({ width: 1e6, height: 1000 }),
    renderer: { mount() {}, render, resize() {}, pick: () => null },
    ...options
  })
  frames.set(engine, () => {
    engine.render()
    return render.mock.lastCall![0]
  })
  return engine
}

const drawn = (engine: GraphEngine) => frames.get(engine)!()

function looks(engine: GraphEngine) {
  return new Map(
    drawn(engine).nodes.map(({ id, style: { fill, radius } }) => [
      id,
      { fill, radius }
    ])
  )
}
const fills = (engine: GraphEngine) =>
  Object.fromEntries([...looks(engine)].map(([id, { fill }]) => [id, fill]))

/** One node for each type, all in a row. */
const typed = (...types: readonly (string | undefined)[]): RawGraphInput => ({
  nodes: types.map((type, index) => ({
    id: index,
    ...(type !== undefined && { type }),
    position: { x: index * 100, y: 0 }
  })),
  edges: []
})

/** One node with many links, and the nodes at their ends. */
function star(links: number, extra: Partial<RawNode> = {}): RawGraphInput {
  const nodes: RawNode[] = [{ id: 'hub', ...extra }]
  const edges: RawEdge[] = []
  for (let index = 0; index < links; index++) {
    nodes.push({ id: index })
    edges.push({ source: 'hub', target: index })
  }
  return {
    nodes: nodes.map((node, x) => ({ ...node, position: { x: x * 90, y: 0 } })),
    edges
  }
}

describe('colors by type', () => {
  it('gives nodes of one type one color', () => {
    const shown = fills(createEngine(typed('db', 'api', 'db', 'job')))
    expect(shown[0]).toBe(shown[2])
    expect(new Set(Object.values(shown)).size).toBe(3)
  })

  it.each(['type', 'kind', 'category', 'group'])('reads data.%s', (field) => {
    const { nodes } = typed('db', 'api', 'db')
    const graph = {
      nodes: nodes.map(({ type, ...node }) => ({
        ...node,
        data: { [field]: type }
      }))
    }
    const shown = fills(createEngine(graph))
    expect(shown[0]).toBe(shown[2])
    expect(shown[0]).not.toBe(shown[1])
  })

  it('keeps the colors when types come and go', () => {
    const engine = createEngine(typed('db', 'api', 'db', 'job'))
    const before = fills(engine)
    engine.loadGraph(typed('queue', 'api', 'queue', 'job', 'queue'))
    const after = fills(engine)
    expect(after[1]).toBe(before[1])
    expect(after[3]).toBe(before[3])
    expect(Object.values(before)).not.toContain(after[0])
  })

  it('has colors for a dark background', () => {
    const graph = typed('db', 'api')
    const light = createEngine(graph)
    const dark = createEngine(graph, { theme: GRAPHORA_DARK_THEME })
    expect(fills(dark)).not.toEqual(fills(light))
    light.setTheme(GRAPHORA_DARK_THEME)
    expect(fills(light)).toEqual(fills(dark))
  })

  it.each<[string, RawGraphInput]>([
    ['one type', typed('db', 'db')],
    ['hardly any types', typed('db', 'api', undefined, undefined, undefined)],
    [
      'a name in place of a type',
      typed(...Array.from({ length: 30 }, (_, index) => `n${index}`))
    ]
  ])('changes nothing for %s', (_, graph) => {
    expect(new Set(Object.values(fills(createEngine(graph))))).toEqual(
      new Set([normal.fill])
    )
  })

  it('leaves colors to rules, themes and data that set them', () => {
    const graph = typed('db', 'api', 'db')
    const rule = createEngine(graph, {
      styleRules: {
        nodes: [
          {
            id: 'down',
            when: ({ id }) => id === 9,
            appearance: { node: { fill: '#ff0000' } }
          }
        ]
      }
    })
    const theme = createEngine(graph, { theme: { node: { fill: '#00ff00' } } })
    const data = createEngine({
      nodes: graph.nodes.map((node, index) => ({
        ...node,
        ...(index > 0 && { color: '#0000ff' })
      }))
    })
    expect(new Set(Object.values(fills(rule)))).toEqual(new Set([normal.fill]))
    expect(new Set(Object.values(fills(theme)))).toEqual(new Set(['#00ff00']))
    expect(fills(data)).toEqual({ 0: normal.fill, 1: '#0000ff', 2: '#0000ff' })
    // Without the rule, the types have their colors again.
    rule.setStyleRules({})
    expect(new Set(Object.values(fills(rule))).size).toBe(2)
  })

  it('draws a node without a type in gray', () => {
    const shown = fills(createEngine(typed('db', 'api', 'db', undefined)))
    expect(shown[3]).toBe('#8a94a8')
  })

  it('keeps the types when single nodes have a color', () => {
    const graph = typed('db', 'api', 'db')
    const before = fills(createEngine(graph))
    const [first, ...others] = graph.nodes
    const engine = createEngine({
      nodes: [{ ...first!, color: '#ff0000' }, ...others]
    })
    expect(fills(engine)).toEqual({ ...before, 0: '#ff0000' })
  })

  it('stays next to rules that say something else', () => {
    const engine = createEngine(typed('db', 'api'), {
      styleRules: {
        nodes: [{ id: 'faint', appearance: { node: { opacity: 0.5 } } }]
      }
    })
    const [first, second] = drawn(engine).nodes
    expect(first!.style.fill).not.toBe(second!.style.fill)
    expect(first!.style.opacity).toBe(0.5)
  })
})

describe('sizes by links', () => {
  it('draws the best connected node larger', () => {
    const shown = looks(createEngine(star(12)))
    expect(shown.get('hub')!.radius).toBeGreaterThan(normal.radius * 1.5)
    expect(shown.get(0)!.radius).toBe(normal.radius)
  })

  it('has a limit, and one for small graphs too', () => {
    expect(looks(createEngine(star(500))).get('hub')!.radius).toBeLessThan(
      normal.radius * 2
    )
    expect(looks(createEngine(star(4))).get('hub')!.radius).toBe(normal.radius)
  })

  it('leaves sizes to a theme or to data that set one', () => {
    const theme = createEngine(star(12), { theme: { node: { radius: 10 } } })
    expect(looks(theme).get('hub')!.radius).toBe(10)
    const data = looks(createEngine(star(12, { size: 20 })))
    expect(data.get('hub')!.radius).toBe(10)
  })

  it('runs a layout with the sizes that are drawn', () => {
    const { nodes } = createEngine(star(12)).createLayoutGeometry()
    expect(nodes[0]!.size.width).toBeGreaterThan(nodes[1]!.size.width * 1.5)
  })
})

describe('color, size and type on an item', () => {
  const graph: RawGraphInput = {
    nodes: [
      { id: 'a', color: '#ff0000', size: 60, type: 'db' },
      {
        id: 'b',
        color: '#ff0000',
        attributes: { team: 'x', [GRAPHORA_STYLE_ATTRIBUTE]: { radius: 5 } }
      },
      // Data from a file can hold anything.
      { id: 'c', color: 7, size: '9', type: null } as unknown as RawNode
    ],
    edges: [{ source: 'a', target: 'b', color: 'green' }]
  }

  it('draws them', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const snapshot = drawn(
      createEngine({
        ...graph,
        nodes: graph.nodes.map((node, x) => ({
          ...node,
          position: { x: x * 200, y: 0 }
        }))
      })
    )
    expect(
      snapshot.nodes.map(({ style }) => [style.fill, style.radius])
    ).toEqual([
      ['#ff0000', 30],
      ['#ff0000', 5],
      [normal.fill, normal.radius]
    ])
    expect(snapshot.edges[0]!.style.stroke).toBe('green')
  })

  it('keeps them in the attributes, where rules can read them', () => {
    const store = createGraphStore(graph)
    expect(store.getNode('a')!.attributes).toEqual({
      type: 'db',
      [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#ff0000', radius: 30 }
    })
    expect(store.getNode('b')!.attributes).toEqual({
      team: 'x',
      [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#ff0000', radius: 5 }
    })
    store.addNode({ id: 'd', color: 'blue' })
    expect(store.getNode('d')!.attributes).toEqual({
      [GRAPHORA_STYLE_ATTRIBUTE]: { fill: 'blue' }
    })
  })
})
