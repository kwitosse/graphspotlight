import { createLoadGraph } from '../load-graph.mjs'
import { adapters } from './adapters.mjs'

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const host = document.querySelector('#graph')

let graph
let start
let adapter
let step = 0

function fit(nodes) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { x, y } of nodes) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    zoom:
      0.95 *
      Math.min(
        host.clientWidth / (maxX - minX),
        host.clientHeight / (maxY - minY)
      )
  }
}

const actions = {
  pan(progress) {
    const swing = Math.sin(progress * 2 * Math.PI)
    return adapter.setCamera({
      ...start,
      x: start.x + (swing * 200) / start.zoom
    })
  },
  zoom: (progress) =>
    adapter.setCamera({
      ...start,
      zoom: start.zoom * 4 ** Math.sin(progress * Math.PI)
    }),
  /** Close enough that single nodes and labels are readable. */
  'pan-near'(progress) {
    const swing = Math.sin(progress * 2 * Math.PI)
    return adapter.setCamera({ x: start.x + swing * 200, y: start.y, zoom: 1 })
  },
  /** Moves so little that every label stays in view. */
  'pan-little'(progress) {
    const swing = Math.sin(progress * 2 * Math.PI)
    return adapter.setCamera({
      ...start,
      x: start.x + (swing * 8) / start.zoom
    })
  },
  'zoom-little': (progress) =>
    adapter.setCamera({
      ...start,
      zoom: start.zoom * (1 + 0.01 * Math.sin(progress * 2 * Math.PI))
    }),
  hover: () => adapter.hover(graph.nodes[(step * 37) % graph.nodes.length].id),
  drag(progress) {
    const { id, x, y } = graph.nodes[Math.floor(graph.nodes.length / 2)]
    return adapter.drag(id, x + progress * 200, y + progress * 100)
  }
}

/** Nodes in rows that fill the view, with room for a short name each. */
function createRows(count) {
  const { clientWidth, clientHeight } = host
  const columns = Math.round(
    Math.sqrt((count * clientWidth) / clientHeight / 1.8)
  )
  return {
    nodes: Array.from({ length: count }, (_, index) => ({
      id: `${1000 + index}`,
      x: ((index % columns) * clientWidth) / columns,
      y: (Math.floor(index / columns) * clientHeight * columns) / count
    })),
    edges: []
  }
}

window.bench = {
  prepare(nodes, edges) {
    graph = createLoadGraph(nodes, edges)
    start = fit(graph.nodes)
  },
  prepareRows(nodes) {
    graph = createRows(nodes)
    start = fit(graph.nodes)
  },
  async mount(library, options) {
    // Loading the code is not part of the measurement.
    await adapters[library](
      document.createElement('div'),
      { nodes: [], edges: [] },
      start,
      options
    ).then(
      (warm) => warm.destroy(),
      () => {}
    )
    await frame()
    const before = performance.now()
    adapter = await adapters[library](host, graph, start, options)
    // The frame with all nodes and edges, and the next one, which starts when
    // the browser has painted it.
    await (adapter.complete ?? frame())
    await frame()
    return performance.now() - before
  },
  /** Time between frames while every frame has one change to show. */
  async play(action, frames) {
    const intervals = []
    await actions[action](0)
    await frame()
    let last = await frame()
    for (let index = 1; index <= frames; index++) {
      step++
      await actions[action](index / frames)
      const now = await frame()
      intervals.push(now - last)
      last = now
    }
    return intervals
  },
  async reset() {
    await adapter.setCamera(start)
    await frame()
    await frame()
  },
  /** Pairs of drawn node labels that cover each other at a zoom level. */
  async labelOverlaps(zoom) {
    await adapter.setCamera({ ...start, zoom })
    for (let index = 0; index < 5; index++) await frame()
    await new Promise((resolve) => setTimeout(resolve, 400))
    const boxes = adapter
      .labels()
      .filter(
        ({ left, right, top, bottom }) =>
          right > 0 &&
          bottom > 0 &&
          left < host.clientWidth &&
          top < host.clientHeight
      )
    let overlaps = 0
    boxes.sort((a, b) => a.left - b.left)
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        if (boxes[j].left >= boxes[i].right - 0.5) break
        if (
          boxes[j].top < boxes[i].bottom - 0.5 &&
          boxes[i].top < boxes[j].bottom - 0.5
        )
          overlaps++
      }
    return { labels: boxes.length, overlaps }
  },
  /**
   * Zooms in step by step and counts names that disappear on the way, although
   * their place is in view and gets more room.
   */
  async labelsLost(steps) {
    const names = async (step) => {
      const zoom = 0.36 * (3 / 0.36) ** (step / steps)
      await adapter.setCamera({ ...start, zoom })
      await frame()
      await frame()
      return { zoom, shown: adapter.labelIds() }
    }
    let lost = 0
    let before = (await names(0)).shown
    for (let step = 1; step <= steps; step++) {
      const { zoom, shown } = await names(step)
      for (const { id, x, y } of graph.nodes)
        if (
          before.has(id) &&
          !shown.has(id) &&
          Math.abs(x - start.x) * zoom < host.clientWidth / 2 - 60 &&
          Math.abs(y - start.y) * zoom < host.clientHeight / 2 - 60
        )
          lost++
      before = shown
    }
    return { lost, shown: before.size }
  },
  async remount(library, options, times) {
    for (let index = 0; index < times; index++) {
      const one = await adapters[library](host, graph, start, options)
      await frame()
      one.destroy()
    }
    await frame()
    return document.querySelectorAll('canvas').length
  },
  destroy() {
    adapter?.destroy()
    adapter = undefined
  }
}
