/** Width divided by height, close to that of most graph views. */
const ASPECT_RATIO = 1.6

/** An arranged part of the graph, which packing moves as one piece. */
export interface PackablePart {
  readonly box: {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
  }
  moved: { readonly x: number; readonly y: number }
}

interface Place {
  readonly x: number
  readonly y: number
}

/**
 * Moves the parts into rows, the highest first. Small parts fill the space
 * below others in a row. The width that needs the smallest view wins.
 */
export function packParts(
  parts: readonly PackablePart[],
  gap: number,
  aspectRatio = ASPECT_RATIO
): void {
  // The order of the input decides between parts of the same height.
  const sorted = [...parts].sort((a, b) => b.box.height - a.box.height)
  const widest = Math.max(...parts.map(({ box }) => box.width))
  const area = parts.reduce(
    (sum, { box }) => sum + (box.width + gap) * (box.height + gap),
    0
  )
  let best: { readonly places: Place[]; readonly size: number } | undefined
  for (const factor of [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 2]) {
    const width = Math.max(widest, Math.sqrt(area * aspectRatio) * factor)
    const packed = placeInRows(sorted, width, gap)
    const size = Math.max(packed.width / aspectRatio, packed.height)
    if (best === undefined || size < best.size - 1e-6)
      best = { places: packed.places, size }
  }
  sorted.forEach((part, index) => {
    const { x, y } = best!.places[index]
    part.moved = { x: x - part.box.x, y: y - part.box.y }
  })
}

function placeInRows(
  parts: readonly PackablePart[],
  limit: number,
  gap: number
): { places: Place[]; width: number; height: number } {
  const places: Place[] = []
  let width = 0
  let top = 0
  let rowHeight = 0
  let right = 0
  /** The last column of the row and the line of parts at its lower end. */
  let column = { left: 0, width: 0, bottom: 0, lineTop: 0, lineRight: 0 }
  for (const { box } of parts) {
    const room = top + rowHeight
    if (
      rowHeight > 0 &&
      column.lineTop > top &&
      column.lineRight + gap + box.width <= column.left + column.width &&
      column.lineTop + box.height <= room
    ) {
      // Beside the last part in the same line.
      places.push({ x: column.lineRight + gap, y: column.lineTop })
      column.lineRight += gap + box.width
      column.bottom = Math.max(column.bottom, column.lineTop + box.height)
      continue
    }
    if (
      rowHeight > 0 &&
      box.width <= column.width &&
      column.bottom + gap + box.height <= room
    ) {
      const y = column.bottom + gap
      places.push({ x: column.left, y })
      column.lineTop = y
      column.lineRight = column.left + box.width
      column.bottom = y + box.height
      continue
    }
    if (rowHeight > 0 && right + gap + box.width > limit) {
      top += rowHeight + gap
      rowHeight = 0
      right = 0
    }
    const left = rowHeight === 0 ? 0 : right + gap
    places.push({ x: left, y: top })
    rowHeight = Math.max(rowHeight, box.height)
    right = left + box.width
    column = {
      left,
      width: box.width,
      bottom: top + box.height,
      lineTop: top,
      lineRight: right
    }
    width = Math.max(width, right)
  }
  return { places, width, height: top + rowHeight }
}
