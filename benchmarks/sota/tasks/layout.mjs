// One layout on one graph: time, quality, and whether it repeats itself.
import { measureQuality } from '../quality.mjs'
import { measure } from '../timing.mjs'
import { prepareLayout } from './layout-libraries.mjs'

export async function run({ family, library, graph: name, runs, budgetMs }) {
  const { graph, run } = await prepareLayout(family, library, name)
  // Quality of the first run. Some libraries keep state between runs.
  const first = await run()
  const { result: last, timing } = await measure(run, {
    runs,
    warmup: 1,
    budgetMs
  })
  return {
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    ms: timing,
    repeats: [...first.positions].every(([id, { x, y }]) => {
      const other = last.positions.get(id)
      return other.x === x && other.y === y
    }),
    longestBlockMs: library.startsWith('graphspotlight')
      ? await typicalLongestBlock(run)
      : undefined,
    quality: measureQuality(graph, first.positions, first.routes)
  }
}

/** The middle of five runs. A single run also shows pauses of the machine. */
async function typicalLongestBlock(run) {
  const blocks = []
  for (let i = 0; i < 5; i += 1) blocks.push(await longestBlock(run))
  return blocks.sort((a, b) => a - b)[2]
}

/**
 * The longest time that the layout kept the event loop from other work. It runs
 * as in the engine, which lets the page go on in between.
 */
async function longestBlock(run) {
  let longest = 0
  let last = performance.now()
  let active = true
  const beat = () => {
    const now = performance.now()
    longest = Math.max(longest, now - last)
    last = now
    if (active) setImmediate(beat)
  }
  setImmediate(beat)
  await new Promise((resolve) => setImmediate(resolve))
  longest = 0
  last = performance.now()
  await run({ inSlices: true })
  longest = Math.max(longest, performance.now() - last)
  active = false
  return longest
}
