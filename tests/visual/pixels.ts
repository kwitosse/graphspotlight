/**
 * Whether a picture has the color of a pixel in another one, at most one pixel
 * away. Smoothed edges differ a little between renderers and clipped areas.
 */
export function hasNear(
  from: ImageData,
  to: ImageData,
  x: number,
  y: number
): boolean {
  const { width, height } = from
  const at = (y * width + x) * 4
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (x + dx < 0 || y + dy < 0 || x + dx >= width || y + dy >= height)
        continue
      const other = ((y + dy) * width + x + dx) * 4
      if (
        Math.abs(from.data[at] - to.data[other]) < 40 &&
        Math.abs(from.data[at + 1] - to.data[other + 1]) < 40 &&
        Math.abs(from.data[at + 2] - to.data[other + 2]) < 40
      )
        return true
    }
  return false
}
