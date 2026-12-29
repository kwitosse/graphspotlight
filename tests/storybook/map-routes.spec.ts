import { expect, test } from '@playwright/test'

test('map-routes: edges follow their route', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(
    '/storybook/iframe.html?id=map-routes--follow-a-route&viewMode=story'
  )
  const map = page.getByRole('region', { name: 'Map of shipping lanes' })
  const status = page.getByRole('status').first()
  await expect(map.locator('canvas').first()).toBeVisible()
  await page.waitForTimeout(300)
  const { width, height } = (await map.boundingBox())!

  // Where a place is on screen in Web Mercator.
  const world = (longitude: number, latitude: number) => ({
    x: longitude / 360,
    y: -Math.atanh(Math.sin((latitude * Math.PI) / 180)) / (2 * Math.PI)
  })
  const at = (longitude: number, latitude: number) => {
    const place = world(longitude, latitude)
    const middle = world(20, 18)
    return {
      x: width / 2 + (place.x - middle.x) * 256 * 2 ** 1.5,
      y: height / 2 + (place.y - middle.y) * 256 * 2 ** 1.5
    }
  }
  // A bend south of Africa, far from the straight line between the two ports.
  await map.click({ position: at(18, -35.4) })
  await expect(status).toHaveText('Lane: Cape lane')
  await map.click({ position: at(-46.3, -24) })
  await expect(status).toHaveText('Port: Santos')

  // The rings spread until someone pauses them.
  const moving = () =>
    page.evaluate(
      () =>
        document
          .getAnimations()
          .filter(({ playState }) => playState === 'running').length
    )
  await expect.poll(moving).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Pause the rings' }).click()
  await expect.poll(moving).toBe(0)
  await page.getByRole('button', { name: 'Pause the rings' }).click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(moving).toBe(0)

  await page.getByRole('button', { name: 'Go to the Suez Canal' }).click()
  await page.waitForTimeout(900)
  // The middle of the area that the button shows lies on the Red Sea.
  const box = (await map.boundingBox())!
  const center = { x: box.width / 2, y: box.height / 2 }
  let hit = ''
  for (let x = center.x - 60; x <= center.x + 60 && !hit; x += 6) {
    await map.click({ position: { x, y: center.y } })
    const text = (await status.textContent())!
    if (text.startsWith('Lane')) hit = text
  }
  expect(hit).toBe('Lane: Suez lane')
  expect(errors).toEqual([])
})
