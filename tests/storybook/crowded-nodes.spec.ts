import { expect, test } from '@playwright/test'

test('a largest size pulls crowded nodes apart', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=overview-names--crowded-nodes&viewMode=story'
  )
  const canvas = page
    .getByRole('region', { name: 'Survey answers' })
    .locator('canvas')
    .first()
  /** Share of the picture in the blue of the nodes about the price. */
  const blue = () =>
    canvas.evaluate((element: HTMLCanvasElement) => {
      const { data } = element
        .getContext('2d')!
        .getImageData(0, 0, element.width, element.height)
      let count = 0
      for (let at = 0; at < data.length; at += 4)
        if (data[at]! < 60 && data[at + 2]! > 200) count++
      return count / (data.length / 4)
    })
  await expect.poll(blue).toBeGreaterThan(0)
  const limited = await blue()
  await page.getByLabel('At most 24 px').uncheck()
  await expect.poll(blue).toBeGreaterThan(3 * limited)
  // From far away, no node has reached the limit.
  await page.getByRole('button', { name: 'Show all answers' }).click()
  await expect.poll(blue).toBeLessThan(limited)
  const overview = await blue()
  await page.getByLabel('At most 24 px').check()
  await page.waitForTimeout(300)
  expect(await blue()).toBeCloseTo(overview, 3)
})
