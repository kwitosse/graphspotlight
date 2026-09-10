import { expect, test, type Locator } from '@playwright/test'

async function colorCount(canvas: Locator, hex: string): Promise<number> {
  return canvas.evaluate((element, color) => {
    const surface = element as HTMLCanvasElement
    const context = surface.getContext('2d')!
    const pixels = context.getImageData(
      0,
      0,
      surface.width,
      surface.height
    ).data
    const rgb = [1, 3, 5].map((offset) =>
      Number.parseInt(color.slice(offset, offset + 2), 16)
    )
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (
        pixels[i] === rgb[0] &&
        pixels[i + 1] === rgb[1] &&
        pixels[i + 2] === rgb[2]
      )
        count += 1
    }
    return count
  }, hex)
}

test('light and dark presets render defaults, preserve item fills and toggle readable highlights', async ({
  page
}) => {
  await page.goto('/vanilla/custom-styles/')
  for (const selector of ['#graph', '#dark-graph']) {
    await expect(page.locator(selector)).toHaveAttribute('data-ready', 'true')
  }
  const light = page.locator('#graph canvas')
  const dark = page.locator('#dark-graph canvas')
  for (const [canvas, background, fill, label] of [
    [light, '#ffffff', '#2563eb', '#0f172a'],
    [dark, '#0f172a', '#60a5fa', '#f1f5f9']
  ] as const) {
    await expect
      .poll(() => colorCount(canvas, background))
      .toBeGreaterThan(1000)
    await expect.poll(() => colorCount(canvas, fill)).toBeGreaterThan(100)
    await expect.poll(() => colorCount(canvas, label)).toBeGreaterThan(5)
    await expect.poll(() => colorCount(canvas, '#14b8a6')).toBeGreaterThan(100)
  }
  const initialDark = await dark.evaluate((element) =>
    (element as HTMLCanvasElement).toDataURL()
  )
  const toggle = page.getByRole('button', { name: 'Highlight path' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => colorCount(dark, '#5eead4')).toBeGreaterThan(100)
  await expect.poll(() => colorCount(dark, '#99f6e4')).toBeGreaterThan(5)
  await expect.poll(() => colorCount(light, '#0f766e')).toBeGreaterThan(100)
  await expect.poll(() => colorCount(dark, '#14b8a6')).toBeGreaterThan(100)
  await toggle.click()
  await expect
    .poll(() =>
      dark.evaluate((element) => (element as HTMLCanvasElement).toDataURL())
    )
    .toBe(initialDark)
})
