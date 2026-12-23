import { expect, test } from '@playwright/test'

interface FillBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
  readonly count: number
}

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
  // The status can be ready one frame before the drawing is.
  await expect
    .poll(async () =>
      Math.min(
        ...Object.values(await canvas.evaluate(readFillBounds)).map(
          ({ count }) => count
        )
      )
    )
    .toBeGreaterThan(100)
  const fills = await canvas.evaluate(readFillBounds)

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

  const initialPixels = await canvas.evaluate((element) =>
    (element as HTMLCanvasElement).toDataURL()
  )
  await page.getByRole('button', { name: 'Crowd nodes' }).click()
  await expect(page.locator('#layout-status')).toHaveAttribute(
    'data-state',
    'crowded'
  )
  await expect(page.locator('#layout-status')).toHaveText(
    'Measured boxes: 4 · overlaps: 6'
  )
  await expect
    .poll(() =>
      canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())
    )
    .not.toBe(initialPixels)
  const crowdedPixels = await canvas.evaluate((element) =>
    (element as HTMLCanvasElement).toDataURL()
  )

  await page.getByRole('button', { name: 'Remove overlaps' }).click()
  await expect(page.locator('#layout-status')).toHaveAttribute(
    'data-state',
    'separated'
  )
  await expect(page.locator('#layout-status')).toHaveText(
    'Measured boxes: 4 · overlaps: 0'
  )
  await expect
    .poll(() =>
      canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())
    )
    .not.toBe(crowdedPixels)

  const separatedFills = await canvas.evaluate(readFillBounds)
  for (const bounds of Object.values(separatedFills)) {
    expect(bounds.count).toBeGreaterThan(100)
  }
  const separatedBoxes = Object.values(separatedFills)
  for (let first = 0; first < separatedBoxes.length; first += 1) {
    for (let second = first + 1; second < separatedBoxes.length; second += 1) {
      const a = separatedBoxes[first]
      const b = separatedBoxes[second]
      expect(
        a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY
      ).toBe(true)
    }
  }
  expect(errors).toEqual([])
})

function readFillBounds(canvas: HTMLCanvasElement): Record<string, FillBounds> {
  const context = canvas.getContext('2d')!
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  const targets = {
    gateway: [198, 217, 255],
    identity: [171, 200, 255],
    payments: [215, 228, 255],
    audit: [141, 182, 255]
  } as const
  const result: Record<string, FillBounds> = {}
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
}

test('packing separates rendered component bounds', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/layout-geometry/')
  const status = page.locator('#layout-status')
  await expect(status).toHaveAttribute('data-ready', 'true')
  const pack = page.getByRole('button', {
    name: 'Pack separate groups',
    exact: true
  })
  await expect(pack).toBeDisabled()
  await expect(page.locator('#pack-help')).toBeVisible()
  await expect(pack).toHaveAccessibleDescription(
    'Pack separate groups becomes available after Overlap separate groups.'
  )
  await page
    .getByRole('button', { name: 'Overlap separate groups', exact: true })
    .click()
  await expect(status).toHaveAttribute('data-state', 'components-overlap')
  await page
    .getByRole('button', { name: 'Pack separate groups', exact: true })
    .click()
  await expect(status).toHaveText('Packed components: 2')
  await expect
    .poll(async () => {
      const fills = await page.locator('#graph canvas').evaluate(readFillBounds)
      if (Object.values(fills).some((fill) => fill.count < 100)) return false
      const bounds = (keys: string[]) => ({
        minX: Math.min(...keys.map((key) => fills[key].minX)),
        maxX: Math.max(...keys.map((key) => fills[key].maxX)),
        minY: Math.min(...keys.map((key) => fills[key].minY)),
        maxY: Math.max(...keys.map((key) => fills[key].maxY))
      })
      const a = bounds(['gateway', 'identity'])
      const b = bounds(['payments', 'audit'])
      return (
        a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY
      )
    })
    .toBe(true)
  expect(errors).toEqual([])
})

test('Canvas renders accepted route stages, picks their path and invalidates after movement', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/layout-geometry/')
  const status = page.locator('#layout-status')
  const canvas = page.locator('#graph canvas')
  await expect(status).toHaveAttribute('data-ready', 'true')
  const move = page.getByRole('button', { name: 'Move gateway', exact: true })
  await expect(move).toBeDisabled()
  await expect(page.locator('#move-help')).toBeVisible()
  await expect(move).toHaveAccessibleDescription(
    'Move gateway becomes available after the first Route edges.'
  )
  await page.getByRole('button', { name: 'Route edges', exact: true }).click()
  await expect(status).toHaveAttribute('data-state', 'artifacts-ready')
  await expect(status).toHaveAttribute('data-route-x', /.+/)
  const x = Number(await status.getAttribute('data-route-x'))
  const y = Number(await status.getAttribute('data-route-y'))
  // Inspect actual pixel color along the routed segment, then send a real click.
  await expect
    .poll(() =>
      canvas.evaluate(
        (element, point) => {
          const canvas = element as HTMLCanvasElement
          const rect = canvas.getBoundingClientRect()
          const pixel = canvas
            .getContext('2d')!
            .getImageData(
              Math.round((point.x * canvas.width) / rect.width),
              Math.round((point.y * canvas.height) / rect.height),
              1,
              1
            ).data
          return pixel[0] < 245 || pixel[1] < 245 || pixel[2] < 245
        },
        { x, y }
      )
    )
    .toBe(true)
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + x, box.y + y)
  await expect(status).toHaveAttribute(
    'data-picked-edge',
    (await status.getAttribute('data-route-id'))!
  )
  const routedPixels = await canvas.evaluate((element) =>
    (element as HTMLCanvasElement).toDataURL()
  )
  await page.getByRole('button', { name: 'Move gateway', exact: true }).click()
  await expect(status).toHaveAttribute('data-state', 'artifacts-cleared')
  await expect
    .poll(() =>
      canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())
    )
    .not.toBe(routedPixels)
  await page.mouse.click(box.x + x, box.y + y)
  await expect(status).toHaveAttribute('data-picked-edge', '')
  expect(errors).toEqual([])
})
