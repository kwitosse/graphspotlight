import type { GraphNode, Point } from '@graphspotlight/core'

import type {
  DescriptionParts,
  GraphDescriptionOptions,
  GraphSummary
} from './graph-description.js'
import type { GraphEngine } from './graph-engine.js'
import type { GraphViewSnapshot } from './view.js'

/** The graph has come to rest. A dragged node changes it with every frame. */
const REST_MS = 400
/** A graph that never rests gets a new text this often. */
const MOVING_MS = 5000
/** Enough arrows to know where most of them point. */
const MAX_ARROWS = 2000
const MAX_CONNECTED = 3
/** Below this many edges, a node does not stand out. */
const MIN_CONNECTED = 3
const MAX_GROUPS = 6

let nextId = 0
/** The descriptions of a graph. One that people see comes before a hidden one. */
const descriptions = new WeakMap<
  object,
  { readonly id: string; readonly isShown: boolean; link(): void }[]
>()

/** The part of a description that loads after the first picture. */
export function createDescription<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  getOptions: () => GraphDescriptionOptions,
  { shown, findReadingDirection }: DescriptionParts
) {
  // The graph can go away while this file loads.
  if (engine['state'].destroyed) return undefined
  const surface = engine['state'].mountOwner?.container
  const element =
    shown?.element ??
    // A test renderer has no document.
    surface?.ownerDocument?.createElement('div')
  if (!element) return { refresh() {}, remove() {} }
  if (!shown) {
    element.style.display = 'none'
    surface!.append(element)
  }
  element.id ||= `graphspotlight-description-${++nextId}`
  const { id } = element
  const all = descriptions.get(engine) ?? []
  descriptions.set(engine, all)
  let timer: ReturnType<typeof setTimeout> | undefined
  let seen: unknown
  let next: unknown
  let waitsSince = 0
  let styled: unknown
  let active = true

  const isFirst = () => (all.find(({ isShown }) => isShown) ?? all[0]) === own
  /** Puts the text into the description of the graph, next to any of the app. */
  function link(): void {
    if (!surface) return
    const others = (surface.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .filter((other) => other && other !== id)
    const next = active && isFirst() ? [...others, id] : others
    if (next.length > 0)
      surface.setAttribute('aria-describedby', next.join(' '))
    else surface.removeAttribute('aria-describedby')
  }
  const own = { id, isShown: shown !== null, link }
  all.push(own)

  function write(): void {
    clearTimeout(timer)
    timer = next = undefined
    const view = engine.getViewState()
    if (!active || view.status !== 'current' || !isFirst()) return
    seen = next = view.snapshot
    try {
      const summary = summarize(engine, view.snapshot, findReadingDirection)
      const text = getOptions().text?.(summary) ?? describe(summary)
      if (element!.textContent !== text) element!.textContent = text
    } catch (error) {
      const { onError } = getOptions()
      if (!onError) throw error
      onError(error)
    }
  }
  function look(): void {
    if (shown && styled !== engine.getTheme()) {
      styled = engine.getTheme()
      if (surface?.contains(element!)) shown.paint(engine.getTheme())
    }
    const view = engine.getViewState()
    // A hidden text catches up once nobody shows one anymore.
    if (view.status !== 'current' || view.snapshot === next || !isFirst())
      return
    next = view.snapshot
    const now = Date.now()
    if (timer === undefined) waitsSince = now
    else if (now - waitsSince > MOVING_MS) return
    clearTimeout(timer)
    timer = next === seen ? undefined : setTimeout(write, REST_MS)
  }
  const relink = () => {
    for (const description of all) description.link()
  }
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') {
      active = false
      clearTimeout(timer)
    } else if (type === 'render:after') look()
  })
  relink()
  write()
  look()

  return {
    refresh: write,
    remove() {
      active = false
      clearTimeout(timer)
      stopEvents()
      link()
      all.splice(all.indexOf(own), 1)
      element.textContent = ''
      if (shown) shown.restore()
      else element.remove()
      relink()
      if (!engine['state'].destroyed) engine.invalidateRender()
    }
  }
}

const nodeName = (node: GraphNode) => node.label || String(node.id)

function summarize<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  findReadingDirection: DescriptionParts['findReadingDirection']
): GraphSummary {
  const { nodes, groups = [], provenance, mergedEdges } = view
  // A line that stands for several edges counts as all of them.
  const edges = mergedEdges
    ? view.edges.flatMap((edge) => mergedEdges.get(edge.key)?.edges ?? [edge])
    : view.edges
  const places = new Map(nodes.map(({ key }, index) => [key, index]))
  const degrees = new Int32Array(nodes.length)
  // Union-find: every node points towards the first node of its part.
  const parents = Int32Array.from(nodes, (_, index) => index)
  const partOf = (node: number) => {
    while (parents[node] !== node)
      node = parents[node] = parents[parents[node]!]!
    return node
  }
  const arriving = new Int32Array(nodes.length)
  const arrowEnds: number[] = []
  for (const { sourceKey, targetKey, directed } of edges) {
    const from = places.get(sourceKey)
    const to = places.get(targetKey)
    if (from === undefined || to === undefined) continue
    degrees[from]!++
    if (from === to) continue
    degrees[to]!++
    parents[partOf(from)] = partOf(to)
    if (!directed) continue
    arrowEnds.push(from, to)
    arriving[to]!++
  }
  const arrows: { from: Point; to: Point }[] = []
  const every = Math.ceil(arrowEnds.length / 2 / MAX_ARROWS) * 2
  for (let at = 0; at < arrowEnds.length; at += every) {
    const from = nodes[arrowEnds[at]!]!.position
    const to = nodes[arrowEnds[at + 1]!]!.position
    if (from && to) arrows.push({ from, to })
  }
  // The targets of all arrows, those of one node next to each other.
  const starts = new Int32Array(nodes.length + 1)
  for (let at = 0; at < arrowEnds.length; at += 2) starts[arrowEnds[at]! + 1]!++
  for (let node = 0; node < nodes.length; node++)
    starts[node + 1]! += starts[node]!
  const targets = new Int32Array(arrowEnds.length / 2)
  const free = starts.slice()
  for (let at = 0; at < arrowEnds.length; at += 2)
    targets[free[arrowEnds[at]!]!++] = arrowEnds[at + 1]!

  let nodesWithoutEdges = 0
  const parts = new Set<number>()
  nodes.forEach((_, node) => {
    if (degrees[node] === 0) nodesWithoutEdges++
    else parts.add(partOf(node))
  })

  const ranked = nodes
    .map((_, node) => node)
    .filter((node) => degrees[node]! >= MIN_CONNECTED)
    .sort((a, b) => degrees[b]! - degrees[a]! || a - b)
  const isEven =
    ranked.length > MAX_CONNECTED &&
    degrees[ranked[0]!] === degrees[ranked[MAX_CONNECTED]!]

  // Nodes in the order of the arrows, each with the longest way to it.
  const steps = new Int32Array(nodes.length)
  const previous = new Int32Array(nodes.length).fill(-1)
  const ready = nodes.map((_, node) => node).filter((node) => !arriving[node])
  let last = -1
  for (const node of ready) {
    if (last < 0 || steps[node]! > steps[last]!) last = node
    for (let at = starts[node]!; at < starts[node + 1]!; at++) {
      const next = targets[at]!
      if (previous[next]! < 0 || steps[node]! + 1 > steps[next]!) {
        steps[next] = steps[node]! + 1
        previous[next] = node
      }
      if (--arriving[next]! === 0) ready.push(next)
    }
  }
  const hasLoops = ready.length < nodes.length
  let first = last
  while (first >= 0 && previous[first]! >= 0) first = previous[first]!

  const reading = findReadingDirection(arrows)
  return {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    partCount: parts.size,
    nodesWithoutEdges,
    groups: groups.map(({ label, collapsed, sourceNodeKeys }) => ({
      label,
      isClosed: collapsed,
      nodeCount: sourceNodeKeys.length
    })),
    mostConnected: (isEven ? [] : ranked.slice(0, MAX_CONNECTED)).map(
      (node) => ({ label: nodeName(nodes[node]!), edgeCount: degrees[node]! })
    ),
    direction: !reading
      ? null
      : reading.axis === 'x'
        ? reading.sign > 0
          ? 'right'
          : 'left'
        : reading.sign > 0
          ? 'down'
          : 'up',
    longestChain:
      arrowEnds.length > 0 && !hasLoops
        ? {
            from: nodeName(nodes[first]!),
            to: nodeName(nodes[last]!),
            steps: steps[last]!
          }
        : null,
    hasLoops,
    hiddenNodeCount: provenance.nodes.reduce(
      (count, { sourceNodeKeys }) => count - sourceNodeKeys.length,
      engine.snapshot().nodes.length
    )
  }
}

/** The English text. */
function describe(summary: GraphSummary): string {
  const { nodeCount, edgeCount, groups, longestChain } = summary
  const amount = (count: number, one: string, many = `${one}s`) =>
    `${count} ${count === 1 ? one : many}`
  const { partCount, nodesWithoutEdges, mostConnected, direction } = summary
  const { hasLoops, hiddenNodeCount } = summary
  const sentences = [
    nodeCount === 0
      ? 'No nodes'
      : `${amount(nodeCount, 'node')} and ${amount(edgeCount, 'edge')}${partCount > 1 ? ` in ${partCount} separate parts` : ''}`
  ]
  if (nodesWithoutEdges > 0 && edgeCount > 0)
    sentences.push(
      `${amount(nodesWithoutEdges, 'node has', 'nodes have')} no edges`
    )
  if (groups.length > 0) {
    const names = groups
      .slice(0, MAX_GROUPS)
      .map(
        ({ label, isClosed, nodeCount }) =>
          `${label} (${isClosed ? 'closed, ' : ''}${amount(nodeCount, 'node')})`
      )
    if (groups.length > MAX_GROUPS)
      names.push(`${groups.length - MAX_GROUPS} more`)
    sentences.push(`${amount(groups.length, 'group')}: ${names.join(', ')}`)
  }
  if (mostConnected.length > 0)
    sentences.push(
      `Most connected: ${mostConnected
        .map(
          ({ label, edgeCount }) => `${label} (${amount(edgeCount, 'edge')})`
        )
        .join(', ')}`
    )
  if (direction) sentences.push(`Most arrows point ${direction}`)
  if (longestChain && longestChain.steps > 1)
    sentences.push(
      `The longest chain has ${longestChain.steps} steps, from ${longestChain.from} to ${longestChain.to}`
    )
  if (hasLoops) sentences.push('Some arrows form a loop')
  if (hiddenNodeCount > 0)
    sentences.push(`${amount(hiddenNodeCount, 'node is', 'nodes are')} hidden`)
  return `${sentences.join('. ')}.`
}
