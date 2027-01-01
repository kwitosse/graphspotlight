import { expect, test, type Page } from '@playwright/test'

/** How many pixels of the graph have about this color. */
const count = (page: Page, color: readonly [number, number, number]) =>
  page
    .getByLabel('Parts of a web shop', { exact: true })
    .locator('canvas')
    .first()
    .evaluate((element: HTMLCanvasElement, [red, green, blue]) => {
      const { data } = element
        .getContext('2d')!
        .getImageData(0, 0, element.width, element.height)
      let found = 0
      for (let at = 0; at < data.length; at += 4)
        if (
          Math.abs(data[at]! - red) +
            Math.abs(data[at + 1]! - green) +
            Math.abs(data[at + 2]! - blue) <
          12
        )
          found++
      return found
    }, color)

test('types have colors, and one node can have its own', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    '/storybook/iframe.html?id=react-building-blocks--automatic-look&viewMode=story'
  )
  const blue = [37, 125, 224] as const
  const orange = [244, 114, 48] as const
  const red = [220, 38, 38] as const
  await expect.poll(() => count(page, blue)).toBeGreaterThan(500)
  await expect.poll(() => count(page, orange)).toBeGreaterThan(100)
  expect(await count(page, red)).toBe(0)

  // The whole graph is still there in a narrow place, only smaller.
  const wide = await count(page, blue)
  await page.getByLabel('Narrow').check()
  await expect.poll(() => count(page, blue)).toBeLessThan(wide * 0.8)
  expect(await count(page, blue)).toBeGreaterThan(0)
  await page.getByLabel('Narrow').uncheck()
  await expect.poll(() => count(page, blue)).toBeGreaterThan(wide * 0.9)

  // A single color changes nothing else.
  await page.getByLabel('Payments are down').check()
  await expect.poll(() => count(page, red)).toBeGreaterThan(500)
  expect(await count(page, orange)).toBeGreaterThan(100)
  expect(errors).toEqual([])
})
