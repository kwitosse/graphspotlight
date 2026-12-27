import type { Point, RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import type { GraphLayout } from '@graphspotlight/layouts'

/** Seeded graphs and simple counts to compare the quality of layered layouts. */

type Pair = readonly [source: string, target: string, label?: string]

export function seededRandom(seed: number): () => number {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function graphOf(
  names: readonly string[],
  pairs: readonly Pair[],
  size?: (name: string) => { width: number; height: number }
): RawGraph {
  return {
    nodes: names.map((id) => ({
      id,
      label: id,
      ...(size && { attributes: { 'graphora:nodeSize': size(id) } })
    })),
    edges: pairs.map(([source, target, label], index) => ({
      id: `e${index}`,
      source,
      target,
      directed: true,
      ...(label && { label })
    }))
  }
}

const card = (name: string) => ({
  width: Math.max(80, name.length * 7.2 + 28),
  height: 40
})

/** Services in five tiers. Few edges skip a tier, and one pair is a cycle. */
export function serviceMap(sized = true): RawGraph {
  const random = seededRandom(4)
  const tiers = [
    'Web shop,Mobile app,Partner portal,Admin console',
    'API gateway,GraphQL gateway,Auth proxy',
    'Checkout,Catalog,Search,Orders,Payments,Pricing,Inventory,Shipping,Users,Reviews,Recommendations,Notifications,Promotions,Returns',
    'Email worker,SMS worker,Fraud check,Tax calculation,Invoice generator,Indexer,Image resizer,Analytics ingest',
    'Orders DB,Catalog DB,Users DB,Payments DB,Redis cache,Kafka,Elasticsearch,S3 bucket,Data warehouse,Stripe,Mailgun'
  ].map((tier) => tier.split(','))
  const pairs: Pair[] = []
  tiers.slice(1).forEach((tier, index) => {
    for (const name of tier) {
      const count = 1 + Math.floor(random() * 2.2)
      const sources = new Set<string>()
      for (let at = 0; at < count; at++) {
        const from = tiers[random() < 0.2 && index > 0 ? index - 1 : index]
        sources.add(from[Math.floor(random() * from.length)])
      }
      for (const source of sources) pairs.push([source, name])
    }
  })
  pairs.push(
    ['Orders', 'Payments'],
    ['Payments', 'Orders'],
    ['Checkout', 'Pricing'],
    ['Kafka', 'Analytics ingest']
  )
  return graphOf(tiers.flat(), pairs, sized ? card : undefined)
}

/** A build pipeline where nearly every edge has a label. */
export function ciPipeline(): RawGraph {
  const tests = [1, 2, 3, 4, 5, 6].map((shard) => `Unit tests ${shard}/6`)
  const builds = ['Build linux x64', 'Build macOS arm64', 'Build Windows']
  const e2e = ['E2E Chromium', 'E2E Firefox', 'E2E WebKit']
  return graphOf(
    [
      ...['Checkout', 'Install', 'Lint', 'Typecheck', ...tests, ...builds],
      ...[...e2e, 'Quality gate', 'Deploy staging', 'Smoke test'],
      ...['Manual approval', 'Deploy production', 'Notify Slack']
    ],
    [
      ['Checkout', 'Install', '12 s'],
      ['Install', 'Lint', 'cache hit'],
      ['Install', 'Typecheck', 'cache hit'],
      ...tests.map((name, at): Pair => ['Install', name, `shard ${at + 1}`]),
      ...builds.flatMap((name): Pair[] => [
        ['Typecheck', name, 'on success'],
        ['Lint', name, 'on success']
      ]),
      ...e2e.map((name, at): Pair => [builds[at], name, 'artifact: dist.zip']),
      ...[...tests, ...e2e].map((name): Pair => [
        name,
        'Quality gate',
        'must pass'
      ]),
      ['Quality gate', 'Deploy staging', 'main branch only'],
      ['Deploy staging', 'Smoke test'],
      ['Smoke test', 'Manual approval', 'all green'],
      ['Manual approval', 'Deploy production', 'approved by release manager'],
      ['Smoke test', 'Deploy staging', 'retry on failure'],
      ['Deploy production', 'Notify Slack'],
      ['Checkout', 'Notify Slack', 'always']
    ],
    card
  )
}

/** Random layers of equal cards, as in the seed sweep of the layout audit. */
export function randomLayers(
  seed: number,
  widths: readonly number[],
  degree: number
): RawGraph {
  const random = seededRandom(seed)
  const layers: string[][] = []
  const pairs: Pair[] = []
  let count = 0
  widths.forEach((width, index) => {
    layers.push(Array.from({ length: width }, () => `n${count++}`))
    if (index === 0) return
    for (const name of layers[index]) {
      const sources = new Set<string>()
      const wanted = 1 + Math.floor(random() * degree)
      for (let at = 0; at < wanted; at++) {
        const from =
          layers[random() < 0.15 && index > 1 ? index - 2 : index - 1]
        sources.add(from[Math.floor(random() * from.length)])
      }
      for (const source of sources) pairs.push([source, name])
    }
  })
  return graphOf(layers.flat(), pairs, () => ({ width: 110, height: 40 }))
}

export const SWEEP: readonly (readonly [string, readonly number[], number])[] =
  [
    ['20 nodes', [3, 5, 7, 5], 2],
    ['40 nodes', [4, 6, 12, 10, 8], 2],
    ['60 nodes', [2, 6, 14, 20, 18], 1.4],
    ['90 nodes', [20, 25, 20, 15, 10], 2]
  ]

/** Eleven trees of different sizes and twenty single cards. */
export function manyComponents(): RawGraph {
  const random = seededRandom(5)
  const names: string[] = []
  const pairs: Pair[] = []
  for (const size of [30, 14, 9, 6, 5, 4, 3, 3, 2, 2, 2]) {
    const first = names.length
    for (let at = 0; at < size; at++) {
      names.push(`Item ${first + at}`)
      if (at > 0)
        pairs.push([
          names[first + Math.floor(random() * at)],
          names[first + at]
        ])
    }
  }
  for (let at = 0; at < 20; at++) names.push(`Alone ${at}`)
  return graphOf(names, pairs, card)
}

/** Thirty cards from 60 x 36 to 340 x 90. */
export function mixedCards(tree = false, seed = 9): RawGraph {
  const random = seededRandom(seed)
  const sizes = [
    [60, 36],
    [260, 160],
    [180, 60],
    [120, 220],
    [340, 90],
    [90, 90]
  ]
  const names: string[] = []
  const pairs: Pair[] = []
  const picked = new Map<string, { width: number; height: number }>()
  for (let at = 0; at < 30; at++) {
    const [width, height] = sizes[Math.floor(random() * 6)]
    const name = `Card ${at}`
    names.push(name)
    picked.set(name, { width, height })
    if (at === 0) continue
    pairs.push([names[Math.floor(random() * Math.min(at, 12))], name])
    if (!tree && random() < 0.35 && at > 4)
      pairs.push([names[Math.floor(random() * (at - 1))], name])
  }
  return graphOf(names, pairs, (name) => picked.get(name)!)
}

/** A team of people, each with up to seven reports. */
export function orgChart(count: number): RawGraph {
  const random = seededRandom(7)
  const names = ['Person 0']
  const pairs: Pair[] = []
  const queue = [0]
  while (names.length < count) {
    const parent = queue.shift()!
    const reports =
      parent === 0 ? 7 : Math.floor(random() * 7) + (queue.length ? 0 : 2)
    for (let at = 0; at < reports && names.length < count; at++) {
      queue.push(names.length)
      names.push(`Person ${names.length}`)
      pairs.push([names[parent], names[names.length - 1]])
    }
  }
  return graphOf(names, pairs, () => ({ width: 150, height: 48 }))
}

/** Circles with long names, without sizes of their own. */
export function longNames(): RawGraph {
  const names = [
    'Customer identity and access management service',
    'Payment authorization orchestration',
    'Real-time inventory reconciliation worker',
    'Notification preference center',
    'Order fulfillment state machine',
    'Data protection and retention policy engine',
    'Warehouse management integration adapter',
    'Fraud detection feature store'
  ]
  const links = '0-1,0-2,0-3,1-4,2-4,1-5,4-6,5-7,3-7,2-6'
  return graphOf(
    names,
    links.split(',').map((link): Pair => {
      const [source, target] = link.split('-').map(Number)
      return [names[source], names[target]]
    })
  )
}

/** The same graph without any text. */
export function withoutLabels(graph: RawGraph): RawGraph {
  const strip = <Item extends object>(item: Item) =>
    Object.fromEntries(
      Object.entries(item).filter(([field]) => field !== 'label')
    )
  return {
    nodes: graph.nodes.map(strip),
    edges: graph.edges?.map(strip)
  } as unknown as RawGraph
}

interface Box {
  readonly key: string
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

export interface LayoutCounts {
  /** Pairs of nodes on top of each other. */
  readonly overlaps: number
  /** Edge and node pairs where the edge runs behind a node it does not end at. */
  readonly behind: number
  readonly crossings: number
  /** Edge labels that touch a node, with an estimated text size. */
  readonly labelsOnNodes: number
  /** Pairs of edge labels that touch, with an estimated text size. */
  readonly labelsTouching: number
  /** Pairs of node names that touch, with an estimated text size. */
  readonly namesTouching: number
  /** Edges with a slanted segment. */
  readonly slanted: number
  readonly width: number
  readonly height: number
  readonly milliseconds: number
}

export async function layoutCounts(
  graph: RawGraph,
  layout: GraphLayout,
  options: Parameters<
    ReturnType<typeof createGraphEngine>['startLayout']
  >[1] = {}
): Promise<LayoutCounts> {
  const engine = createGraphEngine({ graph })
  try {
    const started = performance.now()
    await engine.startLayout(layout, options).finished
    const milliseconds = performance.now() - started
    const { nodes, edges } = engine.viewSnapshot()
    const sizes = new Map(
      engine
        .createLayoutGeometry()
        .nodes.map(({ key, size }) => [key, size] as const)
    )
    const boxAt = (
      key: string,
      { x, y }: Point,
      width: number,
      height: number
    ): Box => ({
      key,
      left: x - width / 2,
      right: x + width / 2,
      top: y - height / 2,
      bottom: y + height / 2
    })
    const boxes = nodes.map(({ key, position }) =>
      boxAt(key, position!, sizes.get(key)!.width, sizes.get(key)!.height)
    )
    const centers = new Map(nodes.map(({ key, position }) => [key, position!]))
    const routes = new Map(
      engine
        .getLayoutArtifacts()
        .edgeRoutes?.map(({ key, points }) => [key, points] as const)
    )
    const lines = edges
      .filter(({ sourceKey, targetKey }) => sourceKey !== targetKey)
      .map((edge) => ({
        edge,
        points: routes.get(edge.key) ?? [
          centers.get(edge.sourceKey)!,
          centers.get(edge.targetKey)!
        ]
      }))
    let behind = 0
    let crossings = 0
    let slanted = 0
    lines.forEach(({ edge, points }, index) => {
      for (const box of boxes)
        if (
          box.key !== edge.sourceKey &&
          box.key !== edge.targetKey &&
          points.some(
            (point, at) => at > 0 && enters(points[at - 1], point, box)
          )
        )
          behind++
      if (
        points.some(
          (point, at) =>
            at > 0 &&
            Math.abs(point.x - points[at - 1].x) > 1e-6 &&
            Math.abs(point.y - points[at - 1].y) > 1e-6
        )
      )
        slanted++
      for (const other of lines.slice(index + 1))
        for (let a = 1; a < points.length; a++)
          for (let b = 1; b < other.points.length; b++)
            if (
              cross(
                points[a - 1],
                points[a],
                other.points[b - 1],
                other.points[b]
              )
            )
              crossings++
    })
    const names = nodes
      .filter(({ label }) => label)
      .map(({ key, label, position }) => {
        const below = sizes.get(key)!.height / 2 + 14
        return boxAt(
          key,
          { x: position!.x, y: position!.y + below },
          label!.length * 7.2,
          15
        )
      })
    const labels = lines
      .filter(({ edge }) => edge.label)
      .map(({ edge, points }) =>
        boxAt(edge.key, middleOf(points), edge.label!.length * 6.2, 14)
      )
    return {
      overlaps: pairsTouching(boxes, 0.5),
      behind,
      crossings,
      labelsOnNodes: labels.filter((label) =>
        boxes.some((box) => touch(label, box, 0))
      ).length,
      labelsTouching: pairsTouching(labels, 0),
      namesTouching: pairsTouching(names, 0),
      slanted,
      width: Math.round(
        Math.max(...boxes.map(({ right }) => right)) -
          Math.min(...boxes.map(({ left }) => left))
      ),
      height: Math.round(
        Math.max(...boxes.map(({ bottom }) => bottom)) -
          Math.min(...boxes.map(({ top }) => top))
      ),
      milliseconds
    }
  } finally {
    engine.destroy()
  }
}

function pairsTouching(boxes: readonly Box[], slack: number): number {
  return boxes.reduce(
    (sum, box, index) =>
      sum +
      boxes.slice(index + 1).filter((other) => touch(box, other, slack)).length,
    0
  )
}

function touch(a: Box, b: Box, slack: number): boolean {
  return (
    a.left < b.right - slack &&
    b.left < a.right - slack &&
    a.top < b.bottom - slack &&
    b.top < a.bottom - slack
  )
}

function enters(from: Point, to: Point, box: Box): boolean {
  let first = 0
  let last = 1
  const dx = to.x - from.x
  const dy = to.y - from.y
  for (const [direction, room] of [
    [-dx, from.x - box.left - 1],
    [dx, box.right - 1 - from.x],
    [-dy, from.y - box.top - 1],
    [dy, box.bottom - 1 - from.y]
  ]) {
    if (direction === 0) {
      if (room < 0) return false
    } else if (direction < 0) first = Math.max(first, room / direction)
    else last = Math.min(last, room / direction)
  }
  return first < last
}

function cross(a: Point, b: Point, c: Point, d: Point): boolean {
  // Distance of a point from the line. Touching lines do not cross.
  const side = (p: Point, q: Point, r: Point) =>
    ((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)) /
    (Math.hypot(q.x - p.x, q.y - p.y) || 1)
  const opposite = (one: number, other: number) =>
    Math.min(one, other) < -0.01 && Math.max(one, other) > 0.01
  return (
    opposite(side(a, b, c), side(a, b, d)) &&
    opposite(side(c, d, a), side(c, d, b))
  )
}

export function middleOf(points: readonly Point[]): Point {
  const lengths = points
    .slice(1)
    .map((point, at) =>
      Math.hypot(point.x - points[at].x, point.y - points[at].y)
    )
  let rest = lengths.reduce((sum, length) => sum + length, 0) / 2
  for (const [at, length] of lengths.entries()) {
    if (rest <= length && length > 0) {
      const share = rest / length
      return {
        x: points[at].x + (points[at + 1].x - points[at].x) * share,
        y: points[at].y + (points[at + 1].y - points[at].y) * share
      }
    }
    rest -= length
  }
  return points[0]
}
