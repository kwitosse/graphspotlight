// Runs in Node.js and in the browser.

export function createRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 0x1_0000_0000
  }
}

/** Random links with about 2 edges per node, for loading and drawing. */
export function createLoadGraph(
  nodeCount,
  edgeCount = nodeCount * 2,
  seed = 7
) {
  const random = createRandom(seed)
  const side = Math.sqrt(nodeCount) * 40
  const nodes = Array.from({ length: nodeCount }, (_, index) => ({
    id: `n${index}`,
    x: random() * side,
    y: random() * side
  }))
  const edges = Array.from({ length: edgeCount }, (_, index) => ({
    id: `e${index}`,
    source: `n${index % nodeCount}`,
    // Mostly close ids, so that the picture is not one dense ball.
    target: `n${(index + 1 + Math.floor(random() ** 3 * nodeCount * 0.9)) % nodeCount}`
  }))
  return { nodes, edges }
}
