import { createGraphStore } from '@graphspotlight/core'
import {
  createElkLayout,
  preflightElkLayout,
  type ElkJsonNode,
  type ElkJsonPoint,
  type ElkLayoutEngine
} from '@graphspotlight/layout-elk'

export type PortDirection = 'LR' | 'TB'
export type PortPlacementMode = 'fixed' | 'swapped' | 'alternative' | 'blocked'

const nodes = [
  { id: 'dispatch', width: 88, height: 64 },
  { id: 'review', width: 72, height: 42 },
  { id: 'archive', width: 72, height: 42 },
  { id: 'sink', width: 88, height: 64 }
] as const
const edges = [
  { id: 'payload', source: 'dispatch', target: 'review' },
  { id: 'retry', source: 'dispatch', target: 'review' },
  { id: 'copy', source: 'dispatch', target: 'archive' },
  { id: 'ready', source: 'review', target: 'sink' },
  { id: 'done', source: 'archive', target: 'sink' }
] as const
const snapshot = createGraphStore({
  nodes: [...nodes],
  edges: [...edges]
}).snapshot()

type Profile = 'review-first' | 'archive-first' | 'outer-side' | 'occupied-slot'
const profiles: Readonly<Record<PortPlacementMode, readonly Profile[]>> = {
  fixed: ['review-first'],
  swapped: ['archive-first'],
  alternative: ['occupied-slot', 'outer-side'],
  blocked: ['occupied-slot']
}
type Side = 'EAST' | 'WEST' | 'SOUTH' | 'NORTH'
type Port = ElkJsonPoint & { readonly id: string; readonly side: Side }
type PortNode = ElkJsonNode & {
  readonly ports?: readonly (ElkJsonPoint & { readonly id: string })[]
}
type PortGraph = Omit<ElkJsonNode, 'children'> & {
  readonly children?: readonly PortNode[]
}

function makePorts(direction: PortDirection, profile: Profile) {
  const across = direction === 'LR'
  const exit = across ? 'EAST' : 'SOUTH'
  const entry = across ? 'WEST' : 'NORTH'
  const [dispatch, review, archive, sink] = nodes
  function port(
    node: (typeof nodes)[number],
    id: string,
    side: Side,
    offset: number
  ): Port {
    return {
      id,
      side,
      x:
        side === 'WEST'
          ? 0
          : side === 'EAST'
            ? node.width
            : node.width * offset,
      y:
        side === 'NORTH'
          ? 0
          : side === 'SOUTH'
            ? node.height
            : node.height * offset
    }
  }
  const swapped = profile === 'archive-first'
  const outer = profile === 'outer-side'
  return [
    [
      port(dispatch, 'payload:out', exit, swapped ? 3 / 4 : 1 / 4),
      port(
        dispatch,
        'retry:out',
        exit,
        profile === 'occupied-slot' ? 1 / 4 : 1 / 2
      ),
      port(
        dispatch,
        'copy:out',
        outer ? (across ? 'NORTH' : 'WEST') : exit,
        outer ? 1 / 2 : swapped ? 1 / 4 : 3 / 4
      )
    ],
    [
      port(review, 'payload:in', entry, 1 / 3),
      port(review, 'retry:in', entry, 2 / 3),
      port(review, 'ready:out', exit, 1 / 2)
    ],
    [
      port(archive, 'copy:in', entry, 1 / 2),
      port(archive, 'done:out', exit, 1 / 2)
    ],
    [
      port(sink, 'ready:in', entry, swapped ? 2 / 3 : 1 / 3),
      port(sink, 'done:in', entry, swapped ? 1 / 3 : 2 / 3)
    ]
  ]
}

function equalPoint(a: ElkJsonPoint, b: ElkJsonPoint) {
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
}

function finite(value: number | undefined, label: string): number {
  if (value === undefined || !Number.isFinite(value))
    throw new Error('Missing or invalid ELK coordinate for ' + label)
  return value
}

function readPlacement(response: PortGraph, portsByNode?: readonly Port[][]) {
  const ports = new Map<string, Port>()
  const boxes = nodes.map(({ id, width, height }, index) => {
    const node = response.children?.find(
      (candidate) => candidate.id === 'n' + index
    )
    if (node?.width !== width || node.height !== height)
      throw new Error('ELK changed or omitted the expected box for ' + id)
    const x = finite(node?.x, id)
    const y = finite(node?.y, id)
    for (const expected of portsByNode?.[index] ?? []) {
      // Shape coordinates are node-relative. Edge coordinates are root-relative.
      const returned = node?.ports?.find((port) => port.id === expected.id)
      if (!returned || !equalPoint(returned, expected))
        throw new Error('ELK moved or omitted fixed port ' + expected.id)
      ports.set(expected.id, {
        ...expected,
        x: x + returned.x,
        y: y + returned.y
      })
    }
    return { id, x, y, width, height }
  })
  const paths = edges.map(({ id, source, target }, index) => {
    const edge = response.edges?.find(
      (candidate) => candidate.id === 'e' + index
    )
    if (edge?.sections?.length !== 1)
      throw new Error('Expected one ELK section for ' + id)
    const { startPoint, bendPoints, endPoint } = edge.sections[0]
    const from = ports.get(id + ':out')
    const to = ports.get(id + ':in')
    if (
      portsByNode &&
      (!from ||
        !to ||
        edge.sources.length !== 1 ||
        edge.sources[0] !== from.id ||
        edge.targets.length !== 1 ||
        edge.targets[0] !== to.id ||
        !equalPoint(startPoint, from) ||
        !equalPoint(endPoint, to))
    )
      throw new Error('ELK changed the endpoint assignment for ' + id)
    const points = [startPoint, ...(bendPoints ?? []), endPoint].map(
      ({ x, y }) => ({
        x: finite(x, id),
        y: finite(y, id)
      })
    )
    return { id, source, target, from, to, points }
  })
  return {
    boxes,
    paths,
    width: finite(response.width, 'diagram width'),
    height: finite(response.height, 'diagram height')
  }
}

export type PortPlacement = ReturnType<typeof readPlacement>

/** Closed host recipe. The stock adapter still rejects requested port support. */
export async function qualifyHierarchicalPortPlacement(
  elk: ElkLayoutEngine,
  direction: PortDirection,
  mode: PortPlacementMode
) {
  const rejected: { profile: Profile; reason: string }[] = []
  for (const profile of profiles[mode]) {
    const ports = makePorts(direction, profile)
    if (
      ports.some(
        (list) =>
          new Set(list.map(({ x, y }) => x + ',' + y)).size < list.length
      )
    ) {
      rejected.push({
        profile,
        reason: 'Payload and retry require separate physical outlets.'
      })
      continue
    }

    const base = createElkLayout({
      elk,
      direction,
      rankSpacing: 70,
      nodeSpacing: 44
    }).createElkGraph(snapshot, nodes)
    const layoutOptions = {
      ...base.layoutOptions,
      'elk.json.shapeCoords': 'PARENT',
      'elk.json.edgeCoords': 'ROOT'
    }
    const unbound = { ...base, layoutOptions }
    const request: PortGraph = {
      ...unbound,
      children: base.children?.map((node, index) => ({
        ...node,
        layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
        ports: ports[index].map(({ id, x, y, side }) => ({
          id,
          x,
          y,
          width: 0,
          height: 0,
          layoutOptions: { 'elk.port.side': side }
        }))
      })),
      edges: base.edges?.map((edge, index) => ({
        ...edge,
        sources: [edges[index].id + ':out'],
        targets: [edges[index].id + ':in']
      }))
    }
    const control = readPlacement(await elk.layout(unbound))
    const placed = readPlacement(await elk.layout(request), ports)
    return {
      status: 'applied' as const,
      direction,
      mode,
      profile,
      rejected,
      control,
      placed
    }
  }
  return { status: 'unsupported' as const, direction, mode, rejected }
}

export const stockPortSupport = preflightElkLayout(snapshot, { ports: true })
