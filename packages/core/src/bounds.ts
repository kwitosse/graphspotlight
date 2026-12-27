import type { GraphBounds, GraphNode, Point } from './types.js'

export function calculateBounds(
  nodes: readonly GraphNode<unknown>[]
): GraphBounds | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let hasPosition = false

  for (const { position } of nodes) {
    if (!position) continue
    hasPosition = true
    minX = Math.min(minX, position.x)
    minY = Math.min(minY, position.y)
    maxX = Math.max(maxX, position.x)
    maxY = Math.max(maxY, position.y)
  }

  return hasPosition ? createBounds(minX, minY, maxX, maxY) : null
}

function createBounds(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): GraphBounds {
  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

/** The box around all node positions. Only a node on its border can shrink it. */
export class BoundsTracker {
  /** `undefined` when the next read has to look at every node. */
  private value: GraphBounds | null | undefined

  constructor(private readonly nodes: () => readonly GraphNode<unknown>[]) {}

  read(): GraphBounds | null {
    if (this.value === undefined) this.value = calculateBounds(this.nodes())
    return this.value
  }

  move(before: Point | null, after: Point | null): void {
    if (before === after) return
    if (before) this.leave(before)
    if (after) this.enter(after)
  }

  private leave({ x, y }: Point): void {
    const bounds = this.value
    if (
      bounds &&
      x > bounds.minX &&
      x < bounds.maxX &&
      y > bounds.minY &&
      y < bounds.maxY
    )
      return
    this.value = undefined
  }

  private enter({ x, y }: Point): void {
    const bounds = this.value
    if (bounds === undefined) return
    if (bounds === null) this.value = createBounds(x, y, x, y)
    else if (
      x < bounds.minX ||
      x > bounds.maxX ||
      y < bounds.minY ||
      y > bounds.maxY
    )
      this.value = createBounds(
        Math.min(bounds.minX, x),
        Math.min(bounds.minY, y),
        Math.max(bounds.maxX, x),
        Math.max(bounds.maxY, y)
      )
  }
}
