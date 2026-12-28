// Graphs for all measurements. The same name, size and seed always give the
// same graph: { nodes: [{ id, group? }], edges: [{ source, target }], size }.
import { readFileSync } from 'node:fs'
import { URL } from 'node:url'

import { createRandom } from './load-graph.mjs'

export { createLoadGraph, createRandom } from './load-graph.mjs'

const CIRCLE = { width: 32, height: 32 }
const BOX = { width: 100, height: 36 }

/** Collects edges and drops loops and repeated pairs. */
function edgeSet(directed = false) {
  const seen = new Set()
  const edges = []
  return {
    edges,
    add(source, target) {
      if (source === target) return false
      const key =
        directed || source < target
          ? `${source}-${target}`
          : `${target}-${source}`
      if (seen.has(key)) return false
      seen.add(key)
      edges.push({ source: String(source), target: String(target) })
      return true
    }
  }
}

const plainNodes = (count) =>
  Array.from({ length: count }, (_, index) => ({ id: String(index) }))

const generators = {
  /** Every node has a random earlier parent among the last levels. */
  tree(count, random) {
    const { edges, add } = edgeSet()
    for (let index = 1; index < count; index++) {
      const parent = Math.floor(((index - 1) / 3) * (0.6 + 0.4 * random()))
      add(parent, index)
    }
    return { nodes: plainNodes(count), edges, size: BOX }
  },
  /** Layers with links mostly to the next layer and some long ones. */
  dag(count, random) {
    const { edges, add } = edgeSet(true)
    const width = Math.max(3, Math.round(Math.sqrt(count) * 0.8))
    for (let index = width; index < count; index++) {
      const layer = Math.floor(index / width)
      const links = 1 + Math.floor(random() * 2)
      for (let link = 0; link < links; link++) {
        const back = random() < 0.85 ? 1 : 1 + Math.floor(random() * 4)
        const from = Math.max(0, layer - back) * width
        const near = (index % width) + Math.round((random() - 0.5) * 6)
        add(from + Math.min(width - 1, Math.max(0, near)), index)
      }
    }
    return { nodes: plainNodes(count), edges, size: BOX }
  },
  /** Steps of a process in groups of 12, which later groups build on. */
  grouped(count, random) {
    const { edges, add } = edgeSet(true)
    const size = 12
    const nodes = plainNodes(count).map((node, index) => ({
      ...node,
      group: `g${Math.floor(index / size)}`
    }))
    const before = (index, from) =>
      from + Math.floor(random() * Math.max(1, index - from))
    for (let index = 1; index < count; index++) {
      const start = Math.floor(index / size) * size
      add(before(index, index > start ? start : 0), index)
      if (random() < 0.15) add(before(index, start), index)
      if (random() < 0.2) add(before(index, 0), index)
    }
    return { nodes, edges, size: BOX, groupPadding: 28 }
  },
  /** Preferential attachment with two links per new node. */
  'scale-free'(count, random) {
    const { edges, add } = edgeSet()
    const ends = [0, 1]
    add(0, 1)
    for (let index = 2; index < count; index++)
      for (let link = 0; link < 2; link++) {
        const target = ends[Math.floor(random() * ends.length)]
        if (add(target, index)) ends.push(target, index)
      }
    return { nodes: plainNodes(count), edges, size: CIRCLE }
  },
  grid(count) {
    const { edges, add } = edgeSet()
    const width = Math.round(Math.sqrt(count))
    for (let index = 0; index < count; index++) {
      if (index % width > 0) add(index - 1, index)
      if (index >= width) add(index - width, index)
    }
    return { nodes: plainNodes(count), edges, size: CIRCLE }
  },
  /** Ten random links per node. */
  dense(count, random) {
    const { edges, add } = edgeSet()
    const wanted = Math.min(count * 10, (count * (count - 1)) / 4)
    while (edges.length < wanted)
      add(Math.floor(random() * count), Math.floor(random() * count))
    return { nodes: plainNodes(count), edges, size: CIRCLE }
  },
  /** Groups of about 25 nodes with many links inside and few outside. */
  clustered(count, random) {
    const { edges, add } = edgeSet()
    const size = 25
    const groups = Math.max(2, Math.round(count / size))
    const nodes = plainNodes(count).map((node, index) => ({
      ...node,
      group: `g${index % groups}`
    }))
    const member = (group) =>
      group + groups * Math.floor((random() * (count - group)) / groups)
    for (let index = 0; index < count; index++) {
      add(index, member(index % groups))
      add(index, member(index % groups))
      if (random() < 0.12)
        add(index, member((index + 1 + Math.floor(random() * 3)) % groups))
    }
    return { nodes, edges, size: CIRCLE }
  },
  /** Many separate small graphs and one that holds a third of the nodes. */
  components(count, random) {
    const { edges, add } = edgeSet()
    let start = 0
    while (start < count) {
      const rest = count - start
      const size =
        start === 0
          ? Math.max(1, Math.floor(count / 3))
          : Math.min(rest, 1 + Math.floor(random() * 12))
      for (let index = 1; index < size; index++) {
        add(start + Math.floor(random() * index), start + index)
        if (random() < 0.3)
          add(start + Math.floor(random() * index), start + index)
      }
      start += size
    }
    return { nodes: plainNodes(count), edges, size: CIRCLE }
  }
}

const read = (path) =>
  JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'))

/** Real graphs that this repository already contains. See README for sources. */
const real = {
  'real-hono-imports'() {
    const { files, imports } = read(
      'blog/tutorials/typescript-import-graph/src/graph.json'
    )
    return fromPairs(files, imports, BOX)
  },
  'real-adventureworks'() {
    const { tables, foreignKeys } = read(
      'blog/tutorials/postgres-schema-graph/src/schema.json'
    )
    return fromPairs(
      tables.map(({ id }) => id),
      foreignKeys,
      BOX
    )
  },
  'real-cra-packages'() {
    const { packages, requirements } = read(
      'examples/react/npm-explorer/src/sample.json'
    )
    return fromPairs(
      packages.map(({ id }) => id),
      requirements.map(({ source, target }) => ({ from: source, to: target })),
      BOX
    )
  },
  'real-graphspotlight-files'() {
    const { files, imports } = read('examples/react/repo-map/src/sample.json')
    return fromPairs(
      files.map((_, index) => index),
      imports.map(([from, to]) => ({ from, to })),
      CIRCLE
    )
  }
}

function fromPairs(ids, pairs, size) {
  const { edges, add } = edgeSet(true)
  const index = new Map(ids.map((id, position) => [id, position]))
  for (const { from, to } of pairs)
    if (index.has(from) && index.has(to)) add(index.get(from), index.get(to))
  return { nodes: plainNodes(ids.length), edges, size }
}

export const structures = Object.keys(generators)
export const realGraphs = Object.keys(real)

/** The nodes of every open group, or nothing for a graph without them. */
export function openGroups({ nodes, groupPadding }) {
  const groups = new Map()
  if (groupPadding === undefined) return groups
  for (const { id, group } of nodes)
    groups.set(group, [...(groups.get(group) ?? []), id])
  return groups
}

/** `name` is a structure with a size such as `tree-1000`, or a real graph. */
export function createGraph(name, seed = 7) {
  if (real[name]) return { name, ...real[name]() }
  const [, structure, count] = /^(.+)-(\d+)$/.exec(name) ?? []
  if (!generators[structure]) throw new Error(`Unknown graph ${name}`)
  return {
    name,
    ...generators[structure](Number(count), createRandom(seed))
  }
}
