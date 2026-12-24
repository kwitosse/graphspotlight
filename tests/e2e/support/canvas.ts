import type { Locator } from '@playwright/test'

/**
 * The Canvas picture once it holds still. A graph paints in the next frame, so
 * a read right after a status text can still find the earlier or empty Canvas.
 */
export function settledPixels(canvas: Locator): Promise<string> {
  return canvas.evaluate(async (surface: HTMLCanvasElement) => {
    const frame = () =>
      new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
    let previous = ''
    let same = 0
    for (let count = 0; same < 5; count++) {
      if (count > 300) throw new Error('The Canvas never holds still.')
      await frame()
      const current = surface.toDataURL()
      same = current === previous ? same + 1 : 0
      previous = current
    }
    return previous
  })
}
