import { beforeAll, describe, expect, it } from 'vitest'
import {
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type RenderEdge,
  type RenderLabel,
  type RenderLabelLayoutOptions,
  type RenderNode,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  loadLargeGraphTools,
  prepareEdge,
  prepareLabel,
  prepareNode,
  raiseRecords,
  replaceRecords
} from '@graphspotlight/renderer/internal'
import {
  labelRanges,
  type LabelRangeBox
} from '../packages/renderer/src/label-ranges.js'
import {
  quadraticPoint,
  resolveEdgeGeometries
} from '../packages/renderer/src/edge-geometry.js'
import {
  freezeRenderSnapshot,
  prepareRecords
} from '../packages/renderer/src/immutable-snapshot.js'
import { resolveRenderLabelLayouts } from '../packages/renderer/src/label-rendering.js'
import { sortByWeight } from '../packages/renderer/src/label-order.js'
import {
  recordGrowth,
  recordRemoval
} from '../packages/renderer/src/grown-records.js'
import { sortManyByWeight } from '../packages/renderer/src/many-label-order.js'
import { manyLabelRanges } from '../packages/renderer/src/many-label-ranges.js'

function generator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

function frozen<T extends object>(records: readonly T[]): readonly T[] {
  prepareRecords(records)
  return records
}

function ends(random: () => number, count: number) {
  const [source, target] = [random(), random()].map((value) =>
    Math.floor(value * count)
  )
  return {
    source,
    target,
    sourceKey: `n${source}`,
    targetKey: `n${target}`
  }
}

function graph(count: number, seed = 5) {
  const random = generator(seed)
  const side = Math.sqrt(count) * 40
  const nodes = Array.from({ length: count }, (_, i): RenderNode => {
    const radius = 4 + Math.floor(random() * 8)
    return {
      id: i,
      key: `n${i}`,
      position: { x: (random() - 0.5) * side, y: (random() - 0.5) * side },
      radius,
      size: { width: radius * 2, height: radius * 2 },
      attributes: {},
      needsLayout: false,
      style: { ...DEFAULT_RENDER_THEME.node, visible: true }
    }
  })
  const labels = nodes.map(({ id, key, position }, i): RenderLabel => ({
    id: `l${i}`,
    ownerType: 'node',
    ownerId: id,
    ownerKey: key,
    text: 'Service'.slice(0, 3 + (i % 5)) + i,
    position,
    style: { ...DEFAULT_RENDER_THEME.label, visible: true }
  }))
  return freezeRenderSnapshot({
    nodes,
    edges: [],
    labels,
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    viewport: {
      center: { x: 0, y: 0 },
      zoom: 1,
      width: 900,
      height: 600,
      minZoom: 0.01,
      maxZoom: 20
    }
  })
}

const layouts = new WeakMap()
const measure = Object.assign(
  (text: string, label: RenderLabel) => ({
    width: text.length * label.style.fontSize * 0.6
  }),
  { layouts }
)

function shown(
  base: RenderSnapshot,
  zoom: number,
  center = { x: 0, y: 0 },
  options: RenderLabelLayoutOptions = {}
) {
  const viewport = { ...base.viewport, zoom, center }
  const { labels } = resolveRenderLabelLayouts(
    freezeRenderSnapshot({ ...base, viewport }),
    measure,
    options
  )
  return new Map(labels.map((label) => [label.ownerKey, label]))
}

/** Names of `before` that are missing now, but still completely in view. */
function lost(
  base: RenderSnapshot,
  before: ReadonlyMap<string, unknown>,
  now: ReadonlyMap<string, unknown>,
  zoom: number,
  center = { x: 0, y: 0 }
) {
  return base.nodes.filter(
    ({ key, position }) =>
      before.has(key) &&
      !now.has(key) &&
      Math.abs(position.x - center.x) * zoom < 380 &&
      // The name is below its node, which grows with the zoom.
      Math.abs(position.y - center.y) * zoom < 260 - 16 * zoom
  )
}

describe('names while the camera moves', () => {
  beforeAll(loadLargeGraphTools)

  it.each([
    [150, {}],
    [150, { mode: 'automatic', collisionPadding: 8 }],
    [150, { nodeGap: 14, sizeToNode: true }],
    [1500, {}]
  ] as const)(
    'keeps every name of %i while zooming in, %j',
    (count, options) => {
      const base = graph(count)
      let before = shown(base, 0.66, undefined, options)
      const first = before.size
      let most = 0
      for (let zoom = 0.66; zoom < 6; zoom *= 1.02) {
        const now = shown(base, zoom, undefined, options)
        expect(lost(base, before, now, zoom)).toEqual([])
        before = now
        most = Math.max(most, now.size)
      }
      expect(first).toBeGreaterThan(10)
      expect(most).toBeGreaterThanOrEqual(first)
    }
  )

  it('brings no name back while zooming out', () => {
    const base = graph(400)
    let before = shown(base, 4)
    for (let zoom = 4; zoom > 0.66; zoom /= 1.02) {
      const now = shown(base, zoom)
      const back = base.nodes.filter(
        ({ key, position }) =>
          now.has(key) &&
          !before.has(key) &&
          Math.abs(position.x) * zoom < 380 &&
          Math.abs(position.y) * zoom < 260 - 16 * zoom
      )
      expect(back).toEqual([])
      before = now
    }
  })

  it('shows the same names wherever the camera is', () => {
    const base = graph(1500)
    let before = shown(base, 1, { x: -300, y: 0 })
    for (let x = -297; x < 300; x += 3) {
      const now = shown(base, 1, { x, y: x / 3 })
      expect(lost(base, before, now, 1, { x, y: x / 3 })).toEqual([])
      before = now
    }
  })

  it('moves names at the side of the view inward, as far as there is room', () => {
    const base = graph(150)
    let moved = 0
    const last = new Map<string, number>()
    for (let x = -300; x < 300; x += 2) {
      const labels = [...shown(base, 1, { x, y: 0 }).values()]
      for (const { ownerKey, position, screenPoint } of labels) {
        const offset = screenPoint.x - (position.x - x + 450)
        if (offset) moved++
        // Two pixels of camera movement never make a name jump.
        expect(
          Math.abs(offset - (last.get(ownerKey) ?? offset))
        ).toBeLessThanOrEqual(4.001)
        last.set(ownerKey, offset)
      }
      labels.forEach((a, i) => {
        for (const b of labels.slice(i + 1))
          expect(
            Math.abs(a.screenPoint.x - b.screenPoint.x) >=
              (a.textLayout.width + b.textLayout.width) / 2 ||
              Math.abs(a.screenPoint.y - b.screenPoint.y) >=
                (a.textLayout.height + b.textLayout.height) / 2
          ).toBe(true)
      })
    }
    expect(moved).toBeGreaterThan(50)
  })

  it('shows a whole name for a node at the side of the view', () => {
    const base = graph(1)
    const { x, y } = base.nodes[0]!.position
    for (const side of [-1, 1]) {
      const view = shown(base, 1, { x: x + side * 445, y })
      const { screenPoint, textLayout } = view.get('n0')!
      const half = textLayout.width / 2
      expect(screenPoint.x - half).toBeGreaterThanOrEqual(0)
      expect(screenPoint.x + half).toBeLessThanOrEqual(900)
    }
  })

  it('shows each name at last, and never two on each other', () => {
    const base = graph(150)
    for (const zoom of [0.7, 1, 1.7, 3]) {
      const labels = [...shown(base, zoom).values()]
      labels.forEach((a, i) => {
        for (const b of labels.slice(i + 1))
          expect(
            Math.abs(a.screenPoint.x - b.screenPoint.x) >=
              (a.textLayout.width + b.textLayout.width) / 2 ||
              Math.abs(a.screenPoint.y - b.screenPoint.y) >=
                (a.textLayout.height + b.textLayout.height) / 2
          ).toBe(true)
      })
    }
    const { x, y } = base.nodes[77].position
    expect(shown(base, 20, { x, y }).has('n77')).toBe(true)
  })

  it('lets a moved name take free room at once', () => {
    const base = graph(400)
    const hidden = base.nodes.findIndex(
      ({ key, position }) =>
        !shown(base, 1).has(key) && Math.hypot(position.x, position.y) < 200
    )
    const position = { x: 3000, y: 3000 }
    const moved = freezeRenderSnapshot({
      ...base,
      nodes: replaceRecords(
        base.nodes,
        new Map([[hidden, { ...base.nodes[hidden], position }]])
      ),
      labels: replaceRecords(
        base.labels,
        new Map([[hidden, { ...base.labels[hidden], position }]])
      )
    })
    expect([...shown(moved, 1, position).keys()]).toEqual([`n${hidden}`])
  })
})

describe('edge labels while the camera moves', () => {
  const base = graph(3)
  const place = (index: number, x: number, y: number) => ({
    ...base.nodes[index],
    radius: 16,
    size: { width: 32, height: 32 },
    position: { x, y }
  })
  const make = () =>
    freezeRenderSnapshot({
      ...base,
      nodes: [place(0, -200, 0), place(1, 200, 0), place(2, 0, 20)],
      labels: [
        {
          ...base.labels[0],
          id: 'calls',
          ownerType: 'edge',
          ownerId: 'e',
          ownerKey: 'e',
          text: 'calls',
          position: { x: 0, y: 0 }
        }
      ],
      edges: [
        {
          id: 'e',
          key: 'e',
          sourceId: 0,
          targetId: 1,
          sourceKey: 'n0',
          targetKey: 'n1',
          sourcePoint: { x: -200, y: 0 },
          targetPoint: { x: 200, y: 0 },
          directed: true,
          attributes: {},
          style: { ...DEFAULT_RENDER_THEME.edge, visible: true }
        }
      ]
    })
  const draw = Object.assign(
    (text: string, label: RenderLabel) => measure(text, label),
    { layouts, visibleOnly: true }
  )
  /** Where the label is, in graph units along the edge. */
  const at = (snapshot: RenderSnapshot, zoom: number, visibleOnly = true) => {
    const { labels } = resolveRenderLabelLayouts(
      freezeRenderSnapshot({
        ...snapshot,
        viewport: { ...snapshot.viewport, zoom }
      }),
      visibleOnly ? draw : Object.assign(measure, { layouts })
    )
    return (labels[0].screenPoint.x - 450) / zoom
  }

  it('stays on its own line among many parallel edges', () => {
    const one = make()
    const ids = Array.from({ length: 40 }, (_, index) => `e${index}`)
    const snapshot = freezeRenderSnapshot({
      ...one,
      nodes: [place(0, 0, -120), place(1, 0, 120)],
      edges: ids.map((id) => ({
        ...one.edges[0],
        id,
        key: id,
        sourcePoint: { x: 0, y: -120 },
        targetPoint: { x: 0, y: 120 }
      })),
      labels: ids.map((id) => ({
        ...one.labels[0],
        id: `label ${id}`,
        ownerId: id,
        ownerKey: id
      }))
    })
    const lines = resolveEdgeGeometries(snapshot)
    const { labels } = resolveRenderLabelLayouts(snapshot, draw)
    expect(labels.length).toBeGreaterThan(5)
    for (const { ownerKey, screenPoint } of labels) {
      const line = lines.get(ownerKey)
      if (line?.kind !== 'quadratic') throw new Error('Expected a curve.')
      const distances = Array.from({ length: 101 }, (_, step) => {
        const { source, control, target } = line
        const point = quadraticPoint(source, control, target, step / 100)
        return Math.hypot(point.x - screenPoint.x, point.y - screenPoint.y)
      })
      // The label touches its line, and does not lie beyond the nodes.
      expect(Math.min(...distances)).toBeLessThan(9)
    }
  })

  it('keeps the place it had to take beside a node', () => {
    const snapshot = make()
    const beside = at(snapshot, 1)
    expect(Math.abs(beside)).toBeGreaterThan(20)
    for (const zoom of [1.1, 1.5, 2, 3])
      expect(at(snapshot, zoom)).toBeCloseTo(beside, 0)
    // An export draws it at the same place.
    expect(at(snapshot, 3, false)).toBeCloseTo(beside, 0)
  })

  it('starts in the middle if that is free', () => {
    const snapshot = make()
    expect(Math.abs(at(snapshot, 3))).toBeLessThan(5)
    // An export at another zoom does not move the label on screen.
    expect(Math.abs(at(snapshot, 1, false))).toBeGreaterThan(20)
    expect(Math.abs(at(snapshot, 3))).toBeLessThan(5)
  })
})

describe('shortcuts for many labels', () => {
  /** Its box is as wide as its text, and it has none without text. */
  const boxOf: LabelRangeBox = ({ position, text }, { radius }) =>
    text
      ? [position.x, position.y + radius, radius % 5, 3 + text.length * 4, 8]
      : undefined
  const zoomsOf = (
    find: typeof labelRanges,
    { labels, nodes, edges }: RenderSnapshot
  ) => find(labels, nodes, edges, boxOf)

  it('finds the same zooms as comparing all pairs', () => {
    for (let seed = 1; seed < 30; seed++) {
      const random = generator(seed)
      const base = graph(1 + Math.floor(random() * 300), seed)
      const spread = 10 ** (random() * 4 - 2)
      const at = (value: number) =>
        // Some share a column, a row or their place.
        (seed % 3 ? value : Math.round(value / 40) * 40) * spread
      const nodes = base.nodes.map((node) => ({
        ...node,
        position: { x: at(node.position.x), y: at(node.position.y) }
      }))
      const labels = base.labels.map((label, i) => ({
        ...label,
        position: nodes[i].position
      }))
      const snapshot = freezeRenderSnapshot({ ...base, nodes, labels })
      const zooms = zoomsOf(labelRanges, snapshot)
      expect(zoomsOf(manyLabelRanges, snapshot)).toEqual(zooms)
      if (nodes.length > 100) expect(Math.max(...zooms)).toBeGreaterThan(0)
    }
  })

  it.each([1, 2, 3, 4])('finds them again after changes, %i', (seed) => {
    const random = generator(seed)
    const base = graph(400, seed)
    let { nodes, labels } = base
    for (let step = 0; step < 80; step++) {
      const newNodes = new Map<number, RenderNode>()
      const newLabels = new Map<number, RenderLabel>()
      const count = step % 20 === 19 ? 60 : 1 + Math.floor(random() * 4)
      for (let i = 0; i < count; i++) {
        const at = Math.floor(random() * base.nodes.length)
        const kind = random()
        const node = nodes[at]
        const label = labels[at]
        if (kind < 0.5) {
          const position = {
            x: node.position.x + (random() - 0.5) * 200,
            y: node.position.y + (random() - 0.5) * 200
          }
          newNodes.set(at, { ...node, position })
          newLabels.set(at, { ...label, position })
        } else if (kind < 0.65) {
          // A larger node is more important, too.
          const size = { width: 90 * random() + 5, height: 30 }
          newNodes.set(at, { ...node, radius: size.width / 2, size })
        } else if (kind < 0.8)
          newLabels.set(at, {
            ...label,
            text: 'x'.repeat(Math.floor(random() * 12))
          })
        else if (kind < 0.9)
          newLabels.set(at, {
            ...label,
            style: { ...label.style, priority: Math.floor(random() * 3) }
          })
        else {
          newNodes.set(at, base.nodes[at])
          newLabels.set(at, base.labels[at])
        }
      }
      nodes = replaceRecords(nodes, newNodes)
      labels = replaceRecords(labels, newLabels)
      const now = { ...base, nodes, labels }
      expect(zoomsOf(manyLabelRanges, now)).toEqual(zoomsOf(labelRanges, now))
    }
  })

  it.each([1, 2, 3])('finds them again while the graph grows, %i', (seed) => {
    const random = generator(seed)
    // All items that come later. The last ones are nodes for the next steps.
    const all = graph(1200, seed)
    const edge = (index: number, count: number) =>
      prepareEdge({
        id: `e${index}`,
        key: `e${index}`,
        ...ends(random, count),
        directed: false,
        attributes: {},
        style: { ...DEFAULT_RENDER_THEME.edge, visible: true }
      })
    let nodes = frozen(all.nodes.slice(0, 400))
    let labels = frozen(all.labels.slice(0, 400))
    let edges = frozen(
      Array.from({ length: 800 }, (_, index) => edge(index, 400))
    )
    for (let step = 0; step < 80; step++) {
      const added = step % 20 === 19 ? 60 : Math.floor(random() * 6)
      const grow = <T extends object>(before: readonly T[], more: T[]) => {
        const after = frozen([...before, ...more])
        recordGrowth(before, after)
        return after
      }
      const count = nodes.length + added
      nodes = grow(nodes, all.nodes.slice(nodes.length, count))
      labels = grow(labels, all.labels.slice(labels.length, count))
      edges = grow(
        edges,
        Array.from({ length: Math.floor(random() * 4) }, (_, index) =>
          edge(edges.length + index, count)
        )
      )
      if (random() < 0.5) {
        const at = Math.floor(random() * count)
        const position = { x: random() * 400, y: random() * 400 }
        nodes = replaceRecords(
          nodes,
          new Map([[at, prepareNode({ ...nodes[at], position })]])
        )
        labels = replaceRecords(
          labels,
          new Map([[at, prepareLabel({ ...labels[at], position })]])
        )
      }
      // Raised edges have another order, as while they are selected.
      const shown = random() < 0.3 ? raiseRecords(edges, [3, 700]) : edges
      const now = { ...all, nodes, labels, edges: shown }
      expect(zoomsOf(manyLabelRanges, now)).toEqual(zoomsOf(labelRanges, now))
    }
  })

  it.each([
    ['names that wait for room', 1, {}],
    ['names that grow with the zoom', 2, { worldSize: {} }],
    ['names as large as their nodes', 3, { sizeToNode: { basis: 'screen' } }]
  ] as const)('shows the same in a growing graph: %s', (_, seed, options) => {
    const random = generator(seed)
    const all = graph(900, seed)
    const drawn = options as RenderLabelLayoutOptions
    let nodes = frozen(all.nodes.slice(0, 500))
    let labels = frozen(all.labels.slice(0, 500))
    let edges = frozen<RenderEdge>([])
    const grow = <T extends object>(before: readonly T[], more: T[]) => {
      const after = frozen([...before, ...more])
      recordGrowth(before, after)
      return after
    }
    for (let step = 0; step < 60; step++) {
      const count = nodes.length + Math.floor(random() * 6)
      nodes = grow(nodes, all.nodes.slice(nodes.length, count))
      labels = grow(labels, all.labels.slice(labels.length, count))
      edges = grow(
        edges,
        Array.from({ length: Math.floor(random() * 4) }, (_, index) => {
          const both = ends(random, count)
          return prepareEdge({
            id: `e${edges.length + index}`,
            key: `e${edges.length + index}`,
            ...both,
            sourcePoint: nodes[both.source].position,
            targetPoint: nodes[both.target].position,
            directed: false,
            attributes: {},
            style: { ...DEFAULT_RENDER_THEME.edge, visible: true }
          })
        })
      )
      if (random() < 0.3) {
        // Another weight, which can put the name before others.
        const at = Math.floor(random() * count)
        const radius = 4 + random() * 20
        const size = { width: radius * 2, height: radius * 2 }
        nodes = replaceRecords(
          nodes,
          new Map([[at, prepareNode({ ...nodes[at], radius, size })]])
        )
      }
      const zoom = [0.3, 1, 2][step % 3]
      const now = { ...all, nodes, labels, edges }
      const copy = {
        ...now,
        nodes: [...nodes],
        labels: [...labels],
        edges: [...edges]
      }
      const center = { x: random() * 200, y: random() * 200 }
      expect([...shown(now, zoom, center, drawn)]).toEqual([
        ...shown(copy, zoom, center, drawn)
      ])
    }
  })

  it('finds a label again that was gone for a while', () => {
    const base = graph(400)
    const { text } = base.labels[7]
    let { labels } = base
    for (const next of [text + 'x', '', text + 'x', '', '', text]) {
      labels = replaceRecords(
        labels,
        new Map([[7, { ...labels[7], text: next }]])
      )
      const now = { ...base, labels }
      expect(zoomsOf(manyLabelRanges, now)).toEqual(zoomsOf(labelRanges, now))
    }
    const start = freezeRenderSnapshot({
      ...base,
      labels: base.labels.map((label, i) =>
        i === 7 ? { ...label, text: '' } : label
      )
    })
    for (const shown of [start.labels, base.labels]) {
      const now = {
        ...start,
        labels: replaceRecords(start.labels, new Map([[7, shown[7]]]))
      }
      expect(zoomsOf(manyLabelRanges, now)).toEqual(zoomsOf(labelRanges, now))
    }
  })

  it.each([1, 2, 3, 4])('finds them again while nodes go, %i', (seed) => {
    const random = generator(seed)
    const all = graph(1200, seed)
    let made = 0
    const edge = (from: string, to: string) =>
      prepareEdge({
        id: `e${made}`,
        key: `e${made++}`,
        ...ends(random, 1200),
        source: from,
        target: to,
        sourceKey: from,
        targetKey: to,
        directed: false,
        attributes: {},
        style: { ...DEFAULT_RENDER_THEME.edge, visible: true }
      })
    let nodes = frozen(all.nodes.slice(0, 500))
    let labels = frozen(all.labels.slice(0, 500))
    let next = 500
    const anyKey = () => nodes[Math.floor(random() * nodes.length)].key
    let edges = frozen(
      Array.from({ length: 900 }, () => edge(anyKey(), anyKey()))
    )
    const step = <T extends object>(
      before: readonly T[],
      isGone: (item: T) => boolean,
      more: readonly T[]
    ) => {
      const removed = [...before.keys()].filter((at) => isGone(before[at]))
      const goneAt = new Set(removed)
      const after = frozen([
        ...before.filter((_, at) => !goneAt.has(at)),
        ...more
      ])
      if (removed.length > 0) recordRemoval(before, after, removed)
      else recordGrowth(before, after)
      return after
    }
    for (let round = 0; round < 80; round++) {
      const gone = new Set(
        Array.from({ length: Math.floor(random() * 5) }, () =>
          random() < 0.5 ? nodes[Math.floor(random() * 5)].key : anyKey()
        )
      )
      const added = random() < 0.5 ? Math.floor(random() * 4) : 0
      nodes = step(
        nodes,
        ({ key }) => gone.has(key),
        all.nodes.slice(next, next + added)
      )
      labels = step(
        labels,
        ({ ownerKey }) => gone.has(ownerKey),
        all.labels.slice(next, next + added)
      )
      next += added
      edges = step(
        edges,
        ({ sourceKey, targetKey }) =>
          gone.has(sourceKey) || gone.has(targetKey) || random() < 0.001,
        Array.from({ length: added }, () => edge(anyKey(), anyKey()))
      )
      if (random() < 0.5) {
        const at = Math.floor(random() * nodes.length)
        const position = { x: random() * 400, y: random() * 400 }
        nodes = replaceRecords(
          nodes,
          new Map([[at, prepareNode({ ...nodes[at], position })]])
        )
        labels = replaceRecords(
          labels,
          new Map([[at, prepareLabel({ ...labels[at], position })]])
        )
      }
      // Sometimes nobody asks for a while.
      if (random() < 0.2) continue
      const now = { ...all, nodes, labels, edges }
      expect(zoomsOf(manyLabelRanges, now)).toEqual(zoomsOf(labelRanges, now))
    }
  })

  it('chooses the same labels while all nodes are at one point', () => {
    const base = graph(400)
    const now = {
      ...base,
      nodes: base.nodes.map((node, i) =>
        i % 3 ? { ...node, position: { x: 0, y: 0 } } : node
      )
    }
    expect(zoomsOf(manyLabelRanges, now)).toEqual(zoomsOf(labelRanges, now))
  })

  it('sorts labels in the same order', () => {
    const random = generator(9)
    const weights = Array.from({ length: 500 }, () => ({
      priority: Math.floor(random() * 3) - 1,
      isEdge: random() > 0.7,
      size: Math.floor(random() * 4) * 7.5,
      edges: Math.floor(random() * 5)
    }))
    const places = [...weights.keys()].reverse()
    expect([...sortManyByWeight(places, (at) => weights[at])]).toEqual(
      sortByWeight(places, (at) => weights[at])
    )
  })
})
