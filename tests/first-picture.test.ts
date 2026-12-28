import { describe, expect, it } from 'vitest'

import {
  createGraphStore,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine, startInitialLayout } from '@graphspotlight/engine'
import {
  createInitialLayout,
  type InitialLayoutOptions,
  type LayoutLabelGeometry
} from '@graphspotlight/layouts'

import database from '../blog/tutorials/postgres-schema-graph/src/schema.json'
import imports from '../blog/tutorials/typescript-import-graph/src/graph.json'
import packages from '../examples/react/npm-explorer/src/sample.json'

type Link = readonly [source: string | number, target: string | number]

function graphOf(
  names: readonly (readonly [id: string | number, name: string])[],
  links: readonly Link[]
): RawGraph {
  const ids = new Set(names.map(([id]) => id))
  return {
    nodes: names.map(([id, label]) => ({ id, label })),
    edges: links.flatMap(([source, target], id) =>
      source !== target && ids.has(source) && ids.has(target)
        ? [{ id, source, target }]
        : []
    )
  }
}

const npm = graphOf(
  packages.packages.map(({ id, name }) => [id, name]),
  packages.requirements.map(({ source, target }) => [source, target])
)
const schema = graphOf(
  database.tables.map(({ id }) => [id, id]),
  database.foreignKeys.map(({ from, to }) => [from, to])
)
const hono = graphOf(
  imports.files.map((file) => [file, file.split('/').at(-1)!]),
  imports.imports.map(({ from, to }) => [from, to])
)
const tree = (count: number, children = 3) =>
  graphOf(
    Array.from({ length: count }, (_, id) => [id, `Service ${id}`]),
    Array.from({ length: count - 1 }, (_, id) => [
      Math.floor(id / children),
      id + 1
    ])
  )
const chain = (count: number) => tree(count, 1)

const BODY = 32
const WIDE = { width: 1152, height: 652 }
const HIGH = { width: 342, height: 652 }

const nameSizes = (graph: RawGraph): LayoutLabelGeometry[] =>
  createGraphStore(graph)
    .snapshot()
    .nodes.map(({ id, key, label }) => ({
      id: key,
      ownerType: 'node',
      ownerId: id,
      ownerKey: key,
      size: { width: 6.6 * label!.length, height: 15 },
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    }))

async function arrange(
  graph: RawGraph,
  options?: InitialLayoutOptions,
  labelSizes?: readonly LayoutLabelGeometry[]
): Promise<readonly Point[]> {
  const { positions } = await createInitialLayout(options).run(
    createGraphStore(graph).snapshot(),
    labelSizes && { labelSizes }
  )
  return positions.map(({ position }) => position)
}

function extentOf(points: readonly Point[]) {
  const xs = points.map(({ x }) => x)
  const ys = points.map(({ y }) => y)
  return {
    width: Math.max(...xs) - Math.min(...xs) + BODY,
    height: Math.max(...ys) - Math.min(...ys) + BODY
  }
}

/** The zoom that shows all nodes. */
function zoomIn(points: readonly Point[], view: typeof WIDE): number {
  const { width, height } = extentOf(points)
  return Math.min(view.width / width, view.height / height)
}

describe('the view shapes the first picture', () => {
  it.each([
    // The gain at the best angle, and a little less for other machines.
    ['packages', npm, 1.4],
    ['a database schema', schema, 1.3],
    ['imports', hono, 1.05],
    ['a tree', tree(100), 1.02]
  ])('shows %s larger than without its size', async (_, graph, gain) => {
    const before = zoomIn(await arrange(graph), WIDE)
    const after = zoomIn(await arrange(graph, { viewSize: WIDE }), WIDE)
    expect(after / before).toBeGreaterThan(gain)
  })

  it('is high on a phone and wide on a desktop', async () => {
    for (const graph of [npm, chain(8), chain(3)]) {
      const wide = extentOf(await arrange(graph, { viewSize: WIDE }))
      const high = extentOf(await arrange(graph, { viewSize: HIGH }))
      expect(wide.width).toBeGreaterThan(wide.height)
      expect(high.height).toBeGreaterThan(high.width)
    }
  })

  it('only turns a connected graph', async () => {
    const [before, after] = [
      await arrange(npm),
      await arrange(npm, { viewSize: WIDE })
    ]
    const distances = (points: readonly Point[]) =>
      points.map(({ x, y }) => Math.hypot(x - points[0]!.x, y - points[0]!.y))
    const expected = distances(before)
    for (const [index, distance] of distances(after).entries())
      expect(distance).toBeCloseTo(expected[index]!, 6)
  })

  it('packs separate parts without overlaps', async () => {
    const parts = {
      nodes: Array.from({ length: 60 }, (_, id) => ({ id })),
      // Ten chains of four, and twenty single nodes.
      edges: Array.from({ length: 40 }, (_, source) => source)
        .filter((source) => source % 4 < 3)
        .map((source) => ({ id: source, source, target: source + 1 }))
    }
    for (const view of [WIDE, HIGH]) {
      const points = await arrange(parts, { viewSize: view })
      for (const [index, { x, y }] of points.entries())
        for (const other of points.slice(0, index))
          expect(
            Math.max(Math.abs(x - other.x), Math.abs(y - other.y))
          ).toBeGreaterThan(BODY)
      const { width, height } = extentOf(points)
      const ratio = width / height / (view.width / view.height)
      expect(ratio).toBeGreaterThan(0.6)
      expect(ratio).toBeLessThan(1.7)
      expect(zoomIn(points, view)).toBeGreaterThan(
        zoomIn(await arrange(parts), view)
      )
    }
  })

  it('leaves placed and pinned nodes where they are', async () => {
    const placed = {
      ...npm,
      nodes: npm.nodes.map((node, index) => ({
        ...node,
        position:
          index < 2 ? { x: index * 100, y: index * 900 } : { x: index, y: 0 }
      }))
    }
    expect(await arrange(placed, { viewSize: WIDE })).toEqual(
      await arrange(placed)
    )
    const snapshot = createGraphStore(chain(6)).snapshot()
    const { id, key } = snapshot.nodes[0]!
    const context = {
      fixedNodes: [{ id, key, position: { x: 40, y: 80 } }]
    }
    expect(
      await createInitialLayout({ viewSize: HIGH }).run(snapshot, context)
    ).toEqual(await createInitialLayout().run(snapshot, context))
  })

  it('keeps the angle when the graph changes in another view', async () => {
    const snapshot = createGraphStore(npm).snapshot()
    const before = await createInitialLayout({ viewSize: WIDE }).run(snapshot)
    const previousPositions = new Map(
      before.positions.map(({ key, position }) => [key, position])
    )
    const grown = {
      nodes: [
        ...npm.nodes,
        ...Array.from({ length: 20 }, (_, id) => ({ id: `new ${id}` }))
      ],
      edges: [
        ...npm.edges!,
        ...Array.from({ length: 20 }, (_, id) => ({
          id: `new ${id}`,
          source: npm.nodes[id]!.id,
          target: `new ${id}`
        }))
      ]
    }
    const after = await arrange(grown, { viewSize: HIGH, previousPositions })
    const { width, height } = extentOf(after)
    expect(width).toBeGreaterThan(height)
  })

  it('rejects a view without a size', () => {
    expect(() =>
      createInitialLayout({ viewSize: { width: 0, height: 10 } })
    ).toThrow(RangeError)
  })

  it('uses the size of the host', async () => {
    const extents = []
    for (const [clientWidth, clientHeight] of [
      [1200, 700],
      [390, 700]
    ]) {
      const engine = createGraphEngine({
        graph: chain(8),
        renderer: {
          mount() {},
          unmount() {},
          resize() {},
          pick: () => null,
          render() {}
        },
        resizeObserverFactory: null
      })
      engine.mount({
        clientWidth,
        clientHeight,
        children: []
      } as unknown as HTMLElement)
      await startInitialLayout(engine)!.finished
      extents.push(
        extentOf(engine.snapshot().nodes.map(({ position }) => position!))
      )
      engine.destroy()
    }
    const [wide, high] = extents
    expect(wide!.width).toBeGreaterThan(2 * wide!.height)
    expect(high!.height).toBeGreaterThan(high!.width)
  })
})

describe('a small view', () => {
  it.each([
    ['a database schema', schema, 0.3],
    ['imports', hono, 0.2]
  ])('shows %s large in spite of long names', async (_, graph, least) => {
    const engine = createGraphEngine({
      graph,
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render() {}
      },
      resizeObserverFactory: null
    })
    engine.mount({
      clientWidth: 390,
      clientHeight: 700,
      children: []
    } as unknown as HTMLElement)
    await startInitialLayout(engine)!.finished
    const { zoom, center } = engine.getViewport()
    expect(zoom).toBeGreaterThan(least)
    for (const { position } of engine.snapshot().nodes) {
      expect(Math.abs(position!.x - center.x) * zoom).toBeLessThan(195)
      expect(Math.abs(position!.y - center.y) * zoom).toBeLessThan(350)
    }
    engine.destroy()
  })
})

describe('small graphs have room for every name', () => {
  /** How many names cover neither an earlier name nor another node. */
  const free = (
    points: readonly Point[],
    names: readonly LayoutLabelGeometry[],
    view: typeof WIDE
  ) => {
    // The names of the outer nodes need room, too.
    let zoom = 1.25
    const boxesAt = (scale: number) =>
      points.map(({ x, y }, index) => {
        const { width, height } = names[index]!.size
        const top = y * scale + (BODY * scale) / 2 + 9
        return {
          left: x * scale - width / 2,
          right: x * scale + width / 2,
          top,
          bottom: top + height
        }
      })
    const fits = () => {
      const boxes = boxesAt(zoom)
      const { height } = extentOf(points)
      return (
        Math.max(...boxes.map(({ right }) => right)) -
          Math.min(...boxes.map(({ left }) => left)) <=
          view.width && height * zoom + 24 <= view.height
      )
    }
    while (!fits()) zoom *= 0.98
    const boxes = boxesAt(zoom)
    const shown = boxes.filter(
      (box, index) =>
        !boxes
          .slice(0, index)
          .some(
            (other) =>
              box.left < other.right &&
              other.left < box.right &&
              box.top < other.bottom &&
              other.top < box.bottom
          )
    )
    return { share: shown.length / names.length, zoom }
  }

  it.each([
    ['packages', npm],
    ['a database schema', schema],
    ['a tree', tree(50)]
  ])('shows at least 95 %% of the names of %s', async (_, graph) => {
    const names = nameSizes(graph)
    const points = await arrange(graph, { viewSize: WIDE }, names)
    const { share, zoom } = free(points, names, WIDE)
    expect(share).toBeGreaterThanOrEqual(0.95)
    // Tiny nodes with long names would be no gain.
    expect(zoom).toBeGreaterThan(0.55)
    const plain = await arrange(graph, { viewSize: WIDE })
    expect(share).toBeGreaterThan(free(plain, names, WIDE).share)
  })

  it('leaves a picture alone whose names cannot fit', async () => {
    const viewSize = { width: 300, height: 200 }
    const points = await arrange(npm, { viewSize }, nameSizes(npm))
    const lengths = (places: readonly Point[]) =>
      places.map(({ x, y }) => Math.hypot(x - places[0]!.x, y - places[0]!.y))
    const expected = lengths(await arrange(npm))
    for (const [index, length] of lengths(points).entries())
      expect(length).toBeCloseTo(expected[index]!, 6)
  })

  it('stays calm after a small change', async () => {
    const snapshot = createGraphStore(tree(50)).snapshot()
    const labelSizes = nameSizes(tree(50))
    const before = await createInitialLayout({ viewSize: WIDE }).run(snapshot, {
      labelSizes
    })
    const previousPositions = new Map(
      before.positions.map(({ key, position }) => [key, position])
    )
    const after = await arrange(
      tree(51),
      { viewSize: WIDE, previousPositions },
      nameSizes(tree(51))
    )
    // Without names, 23 nodes stay and the others move up to 17 pixels.
    const moves = before.positions.map(({ position }, index) =>
      Math.hypot(position.x - after[index]!.x, position.y - after[index]!.y)
    )
    expect(moves.filter((move) => move === 0).length).toBeGreaterThan(12)
    expect(Math.max(...moves)).toBeLessThan(60)
  })
})
