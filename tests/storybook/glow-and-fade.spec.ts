import { expect, test } from '@playwright/test'

test('select-and-hover changes the glow, theme and fade', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=glow-and-fade--select-and-hover&viewMode=story'
  )
  const canvas = page
    .getByRole('region', { name: 'Shop services' })
    .locator('canvas')
    .first()
  await expect(canvas).toBeVisible()
  await page.getByLabel('Fade between states').uncheck()

  /** The pixel right of the selected node, where only the glow can be. */
  const beside = () =>
    canvas.evaluate((element: HTMLCanvasElement) => {
      const { clientWidth, clientHeight } = element
      const scale = element.width / clientWidth
      const pixel = element
        .getContext('2d')!
        .getImageData(
          Math.round((clientWidth / 2) * scale),
          Math.round((clientHeight / 2 - 60 - 16 - 5) * scale),
          1,
          1
        ).data
      return Array.from(pixel).join()
    })
  const glowing = await beside()
  await page.getByLabel('Glow').fill('0')
  await expect.poll(beside).not.toBe(glowing)
  const plain = await beside()
  await page.getByLabel('Glow').fill('6')
  await expect.poll(beside).toBe(glowing)
  await page.getByRole('button', { name: 'Stock' }).click()
  await expect.poll(beside).toBe(plain)
  await page.getByLabel('Dark theme').check()
  await expect.poll(beside).not.toBe(plain)

  await page.getByLabel('Fade between states').check()
  await page.getByRole('button', { name: 'Orders' }).click()
  await expect(page.getByRole('button', { name: 'Orders' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.getByLabel('Dark theme').uncheck()
  await expect.poll(beside).toBe(glowing)
})
