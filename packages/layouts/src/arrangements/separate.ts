/** Passes before the picture grows to make room. */
const PASSES_PER_SIZE = 10
/** The least that it grows, and what is added when every node overlaps. */
const GROWTH = 1.05
const CROWDED_GROWTH = 0.4

/**
 * Moves boxes apart until none overlap, each as little as possible. When boxes
 * are packed too tightly for that, the whole picture grows in small steps, so
 * this always ends. Yields between passes.
 */
export function* separateNodes(
  x: Float64Array,
  y: Float64Array,
  width: Float64Array,
  height: Float64Array,
  space: number,
  /** Treats the boxes as circles that are `width` wide. */
  round = false
): Generator<void, void> {
  const count = x.length
  let widest = 0
  let highest = 0
  for (let node = 0; node < count; node++) {
    widest = Math.max(widest, width[node]! + space)
    highest = Math.max(highest, (round ? width : height)[node]! + space)
  }
  if (widest === 0 || highest === 0) return

  /** Moves two nodes apart and says whether they overlapped. */
  const part = (a: number, b: number): boolean => {
    const dx = x[b]! - x[a]!
    const roomX = (width[a]! + width[b]!) / 2 + space
    const overX = roomX - Math.abs(dx)
    if (overX <= 1e-6) return false
    const dy = y[b]! - y[a]!
    if (round) {
      const distance = Math.sqrt(dx * dx + dy * dy)
      if (distance >= roomX - 1e-6) return false
      const push = (roomX - distance) / 2 + 1e-3
      // Two nodes on the same spot part in a fixed direction.
      const angle = distance === 0 ? a * 2.4 + b : Math.atan2(dy, dx)
      x[a]! -= Math.cos(angle) * push
      y[a]! -= Math.sin(angle) * push
      x[b]! += Math.cos(angle) * push
      y[b]! += Math.sin(angle) * push
      return true
    }
    const overY = (height[a]! + height[b]!) / 2 + space - Math.abs(dy)
    if (overY <= 1e-6) return false
    if (overX < overY) {
      const push = (overX / 2 + 1e-3) * (dx < 0 ? -1 : 1)
      x[a]! -= push
      x[b]! += push
    } else {
      const push = (overY / 2 + 1e-3) * (dy < 0 ? -1 : 1)
      y[a]! -= push
      y[b]! += push
    }
    return true
  }

  // Overlapping nodes are in the same or in neighboring cells of a grid.
  const next = new Int32Array(count)
  const column = new Int32Array(count)
  const row = new Int32Array(count)
  for (let pass = 1; ; pass++) {
    const cells = new Map<number, number>()
    for (let node = 0; node < count; node++) {
      column[node] = Math.floor(x[node]! / widest)
      row[node] = Math.floor(y[node]! / highest)
      const cell = cellAt(column[node]!, row[node]!)
      next[node] = cells.get(cell) ?? -1
      cells.set(cell, node)
    }
    let overlaps = 0
    for (let node = 0; node < count; node++) {
      const partAll = (first: number) => {
        for (let other = first; other >= 0; other = next[other]!)
          if (part(node, other)) overlaps++
      }
      partAll(next[node]!)
      // Each pair of cells meets once.
      for (const [right, down] of NEXT_CELLS)
        partAll(
          cells.get(cellAt(column[node]! + right, row[node]! + down)) ?? -1
        )
    }
    if (overlaps === 0) return
    if (pass % PASSES_PER_SIZE === 0) {
      const growth = GROWTH + CROWDED_GROWTH * Math.min(1, overlaps / count)
      for (let node = 0; node < count; node++) {
        x[node]! *= growth
        y[node]! *= growth
      }
    }
    yield
  }
}

const NEXT_CELLS = [
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1]
] as const

/** One number for a cell. Far away cells can share it, which does no harm. */
const cellAt = (column: number, row: number) => column * 67_108_859 + row
