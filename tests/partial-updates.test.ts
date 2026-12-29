import { describe, expect, it } from 'vitest'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  GRAPHORA_STYLE_ATTRIBUTE,
  resolveRenderLabelLayouts,
  type GraphRenderer,
  type InteractionRenderStateInput,
  type RenderLabelLayoutOptions,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { recordChanges } from '@graphspotlight/renderer/internal'
import { createColorResolver } from '../packages/renderer-webgl/src/color.js'
import { NODE_INSTANCE_FLOATS } from '../packages/renderer-webgl/src/scene.js'

import {
  EDGE_INSTANCE_BYTES,
  mergeRanges,
  WorldScene
} from '../packages/renderer-webgl/src/world-scene.js'
import { NodePictures } from '../packages/renderer-webgl/src/node-pictures.js'
import { ActiveItems } from '../packages/renderer-webgl/src/active-items.js'

function randomizer(seed: number) {
  let state = seed
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  const below = (limit: number) => Math.floor(next() * limit)
  return {
    next,
    below,
    pick: <T>(values: readonly T[]) => values[below(values.length)]
  }
}
type Random = ReturnType<typeof randomizer>

const SHAPES = ['circle', 'square', 'hexagon', 'pill', 'diamond'] as const

function randomGraph(random: Random, count: number, bent: boolean) {
  const nodes = Array.from({ length: count }, (_, index) => ({
    id: `n${index}`,
    position: { x: random.below(900) - 450, y: random.below(700) - 350 },
    ...(random.next() < 0.6 ? { label: `Node ${index}` } : {}),
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        radius: 4 + random.below(16),
        shape: random.pick(SHAPES),
        ...(random.next() < 0.3 ? { icon: 'server' } : {}),
        ...(random.next() < 0.3
          ? { image: `/${random.below(3)}.png`, opacity: 0.8 }
          : {}),
        ...(random.next() < 0.2 ? { badges: [{ text: 3 }, {}] } : {}),
        visible: random.next() > 0.05
      }
    }
  }))
  const edges = Array.from({ length: count * 3 }, (_, index) => ({
    id: `e${index}`,
    source: `n${random.below(count)}`,
    // Few targets give parallel edges and loops.
    target: `n${random.below(Math.ceil(count / (bent ? 8 : 1)))}`,
    ...(random.next() < 0.1 ? { label: `Edge ${index}` } : {}),
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        strokeWidth: 1 + random.below(4),
        shape: bent
          ? random.pick(['line', 'curve', 'curve-horizontal'] as const)
          : 'line',
        arrow: { visible: random.next() < 0.5, size: 4 + random.below(10) },
        ...(bent && random.next() < 0.3
          ? {
              startMarker: {
                shape: random.pick(['bar', 'circle', 'diamond'] as const),
                size: 8
              }
            }
          : {})
      }
    }
  }))
  return { directed: true, nodes, edges }
}
type RandomGraph = ReturnType<typeof randomGraph>

function createRecorder(graph: RandomGraph, raiseActiveItems: boolean) {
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
    graph,
    renderer,
    raiseActiveItems,
    renderScheduler: {
      schedule(callback) {
        scheduled = callback
        return 1
      },
      cancel() {
        scheduled = undefined
      }
    },
    viewport: createViewport({ width: 900, height: 700 }),
    // A larger body also moves the ends of the edges at the node.
    interactionStyles: {
      hover: { node: { radius: 30 }, label: { fontSize: 18 } }
    }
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

function randomStep(
  random: Random,
  engine: GraphEngine,
  graph: RandomGraph
): void {
  const node = () => random.pick(graph.nodes).id
  const edge = () => random.pick(graph.edges).id
  const some = (id: () => string) =>
    random.next() < 0.5 ? [] : [...new Set([id(), id(), id()])]
  if (random.next() < 0.4) {
    const target = random.pick(graph.nodes)
    target.position = { x: random.below(900) - 450, y: random.below(700) - 350 }
    engine.updateNodePosition(target.id, target.position)
  }
  if (random.next() < 0.3)
    engine.setViewport({
      ...engine.getViewport(),
      zoom: 0.5 + random.next() * 2
    })
  const state: InteractionRenderStateInput = {
    hoveredNodeId: random.next() < 0.5 ? node() : null,
    hoveredEdgeId: random.next() < 0.5 ? edge() : null,
    focusedNodeId: random.next() < 0.3 ? node() : null,
    draggingNodeId: random.next() < 0.3 ? node() : null,
    selectedNodeIds: some(node),
    selectedEdgeIds: some(edge),
    highlightedNodeIds: random.next() < 0.8 ? [] : some(node),
    highlightedEdgeIds: []
  }
  engine.setInteractionState(state)
}

/** The same drawing without any memory of earlier frames. */
function forget(snapshot: RenderSnapshot): RenderSnapshot {
  return {
    ...snapshot,
    nodes: [...snapshot.nodes],
    edges: [...snapshot.edges],
    labels: [...snapshot.labels]
  }
}

/** Icons and badges without a GPU, which only paints them. */
function createPictures(colors: ReturnType<typeof createColorResolver>) {
  return new NodePictures(
    { createTexture: () => ({}) } as unknown as WebGL2RenderingContext,
    {
      createElement: () => ({ getContext: () => ({}) })
    } as unknown as Document,
    {} as ConstructorParameters<typeof NodePictures>[2],
    colors
  )
}

function instances(bytes: Float32Array, floats: number): number[][] {
  const result: number[][] = []
  for (let at = 0; at < bytes.length; at += floats) {
    const row = [...bytes.subarray(at, at + floats)]
    if (row.some((value) => value !== 0)) result.push(row)
  }
  return result
}

function drawnNodes(scene: WorldScene): number[][] {
  return scene.nodeRuns.flatMap(([from, to]) =>
    instances(
      scene.nodes.subarray(
        from * NODE_INSTANCE_FLOATS,
        to * NODE_INSTANCE_FLOATS
      ),
      NODE_INSTANCE_FLOATS
    )
  )
}

/** Ends, size and kind, then the color. */
function drawnEdges(scene: WorldScene): number[][] {
  const { edges } = scene
  const floats = EDGE_INSTANCE_BYTES / 4
  const all = new Float32Array(edges.buffer, 0, scene.edgeCount * floats)
  const colors = new Uint16Array(edges.buffer, 0, scene.edgeCount * floats * 2)
  const result: number[][] = []
  for (const [from, to] of scene.edgeRuns)
    for (let index = from; index < to; index++) {
      const row = [...all.subarray(index * floats, index * floats + 6)]
      if (row.every((value) => value === 0)) continue
      result.push([
        ...row.map((value) => Math.round(value * 100) / 100 + 0),
        ...colors.subarray(index * floats * 2 + 12, index * floats * 2 + 16)
      ])
    }
  return result
}

/** What the GPU holds when only the reported ranges are sent to it. */
function createUploads(scene: WorldScene) {
  const nodeBytes = NODE_INSTANCE_FLOATS * 4
  const nodes = () => bytesOf(scene.nodes)
  const edges = () => bytesOf(scene.edges)
  const sent = { nodes: nodes().slice(), edges: edges().slice() }
  const send = (
    name: 'nodes' | 'edges',
    data: Uint8Array,
    size: number,
    ranges: readonly (readonly [number, number])[]
  ) => {
    // A larger buffer is sent as a whole.
    if (data.length > sent[name].length) sent[name] = data.slice()
    for (const [from, to] of ranges)
      sent[name].set(data.subarray(from * size, to * size), from * size)
  }
  const stale = (
    sentBytes: Uint8Array,
    data: Uint8Array,
    size: number,
    runs: readonly (readonly [number, number])[]
  ) =>
    runs.flatMap(([from, to]) => {
      const places: number[] = []
      for (let at = from * size; at < to * size; at++)
        if (sentBytes[at] !== data[at]) places.push(Math.floor(at / size))
      return places
    })
  return {
    send(update: NonNullable<ReturnType<WorldScene['update']>>) {
      send('nodes', nodes(), nodeBytes, update.nodes)
      send('edges', edges(), EDGE_INSTANCE_BYTES, update.edges)
    },
    /** Drawn instances whose latest values were never sent. */
    stale: () => ({
      nodes: stale(sent.nodes, nodes(), nodeBytes, scene.nodeRuns),
      edges: stale(sent.edges, edges(), EDGE_INSTANCE_BYTES, scene.edgeRuns)
    })
  }
}

function bytesOf(data: Float32Array | Uint8Array): Uint8Array {
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
}

function expectClose(actual: number[][], expected: number[][]): void {
  expect(actual.length).toBe(expected.length)
  let worst = 0
  actual.forEach((row, index) =>
    row.forEach((value, at) => {
      worst = Math.max(worst, Math.abs(value - expected[index][at]))
    })
  )
  expect(worst).toBeLessThan(0.05)
}

const cases = [
  { bent: false, raise: false, seed: 1 },
  { bent: false, raise: true, seed: 2 },
  { bent: true, raise: false, seed: 3 },
  { bent: true, raise: true, seed: 4 }
]

describe('updates of a few items', () => {
  it.each(cases)(
    'draw the same as a new engine ($bent, $raise)',
    ({ bent, raise, seed }) => {
      const random = randomizer(seed)
      const graph = randomGraph(random, 80, bent)
      const { engine, frame } = createRecorder(graph, raise)
      const colors = createColorResolver(undefined)
      const pictures = createPictures(colors)
      let scene: WorldScene | undefined
      let uploads: ReturnType<typeof createUploads> | undefined
      let kept = 0,
        reused = 0,
        glowing = 0
      let { base } = recordChanges(frame().nodes)
      for (let step = 0; step < 60; step++) {
        randomStep(random, engine, graph)
        const updated = frame()
        const before = base
        ;({ base } = recordChanges(updated.nodes))
        if (base === before) kept++

        const other = createRecorder(graph, raise)
        other.engine.setViewport(engine.getViewport())
        other.engine.setInteractionState(engine.getInteractionState())
        const expected = other.frame()
        other.engine.destroy()
        expect(updated.nodes).toEqual(expected.nodes)
        expect(updated.edges).toEqual(expected.edges)
        expect(updated.labels).toEqual(expected.labels)

        const changes = scene?.accepts(updated) ? scene.update(updated) : null
        if (scene && uploads && changes) {
          reused++
          uploads.send(changes)
          expect(uploads.stale()).toEqual({ nodes: [], edges: [] })
        } else {
          scene = new WorldScene(
            updated,
            colors,
            null,
            pictures.begin(updated.theme)
          )
          scene.update(updated)
          uploads = createUploads(scene)
        }
        // A glow needs an instance that the scene had no room for.
        if (scene.nodeRuns.length > 1) glowing++
        const fresh = new WorldScene(forget(updated), colors, null, pictures)
        expectClose(drawnNodes(scene), drawnNodes(fresh))
        expectClose(drawnEdges(scene), drawnEdges(fresh))
      }
      // Otherwise this test would compare full rebuilds.
      expect(kept).toBeGreaterThan(10)
      expect(reused).toBeGreaterThan(10)
      if (!raise) expect(glowing).toBeGreaterThan(5)
      engine.destroy()
    }
  )

  it.each(cases)(
    'know which items an earlier image does not show ($bent, $raise)',
    ({ bent, raise, seed }) => {
      const random = randomizer(seed + 20)
      const graph = randomGraph(random, 80, bent)
      const { engine, frame } = createRecorder(graph, raise)
      const colors = createColorResolver(undefined)
      const pictures = createPictures(colors)
      const active = new ActiveItems()
      const looks = (scene: WorldScene, updated: RenderSnapshot) =>
        (['nodes', 'edges'] as const).map((kind) =>
          updated[kind].map((_, place) => [
            ...new Uint32Array(scene.look(kind, place).buffer)
          ])
        )
      let scene: WorldScene | undefined
      let image: number[][][] = []
      let compared = 0
      for (let step = 0; step < 60; step++) {
        randomStep(random, engine, graph)
        const updated = frame()
        const changes = scene?.accepts(updated)
          ? scene.update(updated, true)?.changes
          : undefined
        if (!scene || !changes) {
          scene = new WorldScene(
            updated,
            colors,
            null,
            pictures.begin(updated.theme)
          )
          scene.update(updated)
          active.clear()
          image = looks(scene, updated)
          continue
        }
        active.add(changes)
        const now = looks(scene, updated)
        const different = now.map((all, kind) =>
          all.flatMap((look, place) =>
            JSON.stringify(look) === JSON.stringify(image[kind][place])
              ? []
              : [place]
          )
        )
        const { nodes, edges } = active.instances(scene)!
        const length = (kind: number) =>
          different[kind].reduce((sum, p) => sum + now[kind][p].length, 0)
        expect(nodes.length).toBe(length(0))
        expect(edges.length).toBe(length(1))
        expect(active.count).toBe(different.flat().length)
        // Everything else is what an image without these items shows.
        const count = (runs: readonly (readonly [number, number])[]) =>
          runs.reduce((sum, [from, to]) => sum + to - from, 0)
        expect(count(scene.runsWithout('nodes', different[0]))).toBe(
          count(scene.nodeRuns) - nodes.length / NODE_INSTANCE_FLOATS
        )
        expect(count(scene.runsWithout('edges', different[1]))).toBe(
          count(scene.edgeRuns) - edges.length / (EDGE_INSTANCE_BYTES / 4)
        )
        if (different.flat().length > 0) compared++
      }
      expect(compared).toBeGreaterThan(10)
      engine.destroy()
    }
  )

  it.each(cases)(
    'keep labels where a full layout puts them ($bent, $raise)',
    ({ bent, raise, seed }) => {
      const random = randomizer(seed + 10)
      const graph = randomGraph(random, 80, bent)
      const { engine, frame } = createRecorder(graph, raise)
      const measure = (text: string) => ({ width: text.length * 7 })
      // Only with a layout cache are labels skipped before they are measured.
      const fast = Object.assign((text: string) => measure(text), {
        layouts: new WeakMap()
      })
      const options: RenderLabelLayoutOptions[] = [
        {},
        { mode: 'all' },
        { avoidNodeOverlap: true }
      ]
      for (let step = 0; step < 60; step++) {
        randomStep(random, engine, graph)
        const updated = frame()
        for (const option of options)
          expect(resolveRenderLabelLayouts(updated, fast, option)).toEqual(
            resolveRenderLabelLayouts(forget(updated), measure, option)
          )
      }
      engine.destroy()
    }
  )

  it.each(cases)(
    'pick the same items ($bent, $raise)',
    ({ bent, raise, seed }) => {
      const random = randomizer(seed + 20)
      const graph = randomGraph(random, 300, bent)
      const { engine, frame } = createRecorder(graph, raise)
      const hits = { node: 0, edge: 0, canvas: 0, label: 0 }
      for (const worldEdgeStroke of [undefined, { minPixels: 3 }]) {
        const quick = new CanvasGraphRenderer({ worldEdgeStroke })
        const full = new CanvasGraphRenderer({ worldEdgeStroke })
        for (let step = 0; step < 12; step++) {
          randomStep(random, engine, graph)
          const updated = frame()
          const plain = forget(updated)
          for (let i = 0; i < 20; i++) {
            const point = { x: random.next() * 900, y: random.next() * 700 }
            const picked = quick.pick(point, updated)
            expect(picked).toEqual(full.pick(point, plain))
            if (picked) hits[picked.type]++
          }
        }
        quick.destroy()
        full.destroy()
      }
      expect(hits.node).toBeGreaterThan(10)
      expect(hits.edge).toBeGreaterThan(10)
      expect(hits.canvas).toBeGreaterThan(10)
      engine.destroy()
    }
  )

  it('upload everything that several updates changed', () => {
    // The second update lies inside of the first one.
    expect(
      mergeRanges([
        [0, 10],
        [2, 5]
      ])
    ).toEqual([[0, 10]])
    const many = Array.from({ length: 100 }, (_, i): [number, number] => [
      i * 3 + 1,
      i * 3 + 2
    ])
    expect(mergeRanges([[0, 900], ...many])).toEqual([[0, 900]])
  })

  it('keep records whose rules return an equal appearance again', () => {
    let shown = 2
    let fill = '#111111'
    let latest: RenderSnapshot | undefined
    let anchor = 5
    const engine = createGraphEngine({
      graph: {
        nodes: ['a', 'b', 'c'].map((id, index) => ({
          id,
          label: id,
          position: { x: index * 100, y: 0 }
        })),
        edges: [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'bc', source: 'b', target: 'c' }
        ]
      },
      viewFilters: [
        {
          id: 'shown',
          kind: 'node-filter',
          predicate: ({ id }) => ['a', 'b', 'c'].indexOf(String(id)) < shown
        }
      ],
      styleRules: {
        nodes: [
          {
            id: 'look',
            appearance: () => ({ node: { fill }, label: { fontSize: 11 } })
          }
        ],
        edges: [
          {
            id: 'look',
            appearance: () => ({ edge: { stroke: fill, arrow: { size: 5 } } })
          }
        ]
      },
      edgeAnchors: ({ source }) => ({
        source: { x: source.position.x + anchor, y: 0 }
      }),
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render(snapshot) {
          latest = snapshot
        },
        pick: () => null
      }
    })
    const frame = () => {
      engine.refreshView()
      engine.render()
      return latest!
    }
    const first = frame()
    shown = 3
    const grown = frame()
    expect(grown.nodes).toHaveLength(3)
    expect(grown.nodes[0]).toBe(first.nodes[0])
    expect(grown.edges[0]).toBe(first.edges[0])
    expect(grown.nodes[2].style).toBe(grown.nodes[0].style)
    expect(grown.labels[2].style).toBe(grown.labels[0].style)

    fill = '#222222'
    const recolored = frame()
    expect(recolored.nodes[0].style.fill).toBe('#222222')
    expect(recolored.edges[0].style.stroke).toBe('#222222')
    anchor = 9
    expect(frame().edges[0].sourceAnchor).toEqual({ x: 9, y: 0 })
    engine.destroy()
  })
})
