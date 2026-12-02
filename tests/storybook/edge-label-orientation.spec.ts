import { expect, test } from '@playwright/test'

test('path-midpoint toggles the painted dependency label', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=edge-label-orientation--path-midpoint&viewMode=story'
  )
  const toggle = page.getByRole('checkbox', {
    name: 'Align the label with the edge'
  })
  await expect(toggle).toBeChecked()
  const canvas = page.locator('[aria-label="A request from UI to API"] canvas')
  await expect(canvas).toBeVisible()
  const pixels = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  const diagonal = await pixels()
  await toggle.uncheck()
  await expect.poll(pixels).not.toBe(diagonal)
  await toggle.check()
  await expect.poll(pixels).toBe(diagonal)
})
