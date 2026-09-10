import { expect, test } from '@playwright/test'

test('measured Dagre boxes stay separate in the Canvas example', async ({
  page
}) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/vanilla/layout-geometry/')

  const canvas = page.locator('#graph canvas')
  await expect(canvas).toBeVisible()
  await expect(page.locator('#layout-status')).toHaveText(
    'Measured boxes: 4 · overlaps: 0'
  )
  await expect(page.locator('#layout-status')).toHaveAttribute(
    'data-ready',
    'true'
  )
  const fills = await canvas.evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    const context = canvas.getContext('2d')!
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    const targets = {
      gateway: [15, 118, 110],
      identity: [37, 99, 235],
      payments: [124, 58, 237],
      audit: [217, 119, 6]
    } as const
    const result: Record<
      string,
      { minX: number; minY: number; maxX: number; maxY: number; count: number }
    > = {}
    for (const [name, color] of Object.entries(targets)) {
      let minX = canvas.width
      let minY = canvas.height
      let maxX = -1
      let maxY = -1
      let count = 0
      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          const offset = (y * canvas.width + x) * 4
          if (
            Math.abs(pixels[offset] - color[0]) <= 2 &&
            Math.abs(pixels[offset + 1] - color[1]) <= 2 &&
            Math.abs(pixels[offset + 2] - color[2]) <= 2 &&
            pixels[offset + 3] > 240
          ) {
            minX = Math.min(minX, x)
            minY = Math.min(minY, y)
            maxX = Math.max(maxX, x)
            maxY = Math.max(maxY, y)
            count += 1
          }
        }
      }
      result[name] = { minX, minY, maxX, maxY, count }
    }
    return result
  })

  for (const bounds of Object.values(fills)) {
    expect(bounds.count).toBeGreaterThan(100)
  }
  const width = (name: keyof typeof fills) =>
    fills[name].maxX - fills[name].minX + 1
  expect(width('gateway')).toBeGreaterThan(width('payments'))
  expect(width('payments')).toBeGreaterThan(width('identity'))
  expect(width('identity')).toBeGreaterThan(width('audit'))

  const boxes = Object.values(fills)
  for (let first = 0; first < boxes.length; first += 1) {
    for (let second = first + 1; second < boxes.length; second += 1) {
      const a = boxes[first]
      const b = boxes[second]
      const separated =
        a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY
      expect(separated).toBe(true)
    }
  }
  expect(errors).toEqual([])
})
