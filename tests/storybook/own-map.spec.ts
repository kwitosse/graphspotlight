import { expect, test } from '@playwright/test'

test('own-map: a graph follows a map without a library', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(
    '/storybook/iframe.html?id=own-map--connect-any-map&viewMode=story'
  )
  const map = page.getByRole('region', { name: 'Map of stations' })
  const status = page.getByRole('status').first()
  await expect(map.locator('canvas')).toHaveCount(2)
  await page.waitForTimeout(300)
  const { width, height } = (await map.boundingBox())!

  // Where a place is on screen, as the map of this story computes it.
  const world = (longitude: number, latitude: number) => ({
    x: longitude / 360,
    y: -Math.atanh(Math.sin((latitude * Math.PI) / 180)) / (2 * Math.PI)
  })
  const at = (
    longitude: number,
    latitude: number,
    center = world(10, 51),
    scale = 256 * 2 ** 5
  ) => {
    const { x, y } = world(longitude, latitude)
    return {
      x: width / 2 + (x - center.x) * scale,
      y: height / 2 + (y - center.y) * scale
    }
  }
  const munich = at(11.58, 48.14)
  await map.click({ position: munich })
  await expect(status).toHaveText('Station: Munich')

  // Hamburg and Bremen are too near to each other and share one mark.
  const hamburg = at(10, 53.55)
  const bremen = at(8.8, 53.08)
  await map.click({
    position: { x: (hamburg.x + bremen.x) / 2, y: (hamburg.y + bremen.y) / 2 }
  })
  await expect(status).toHaveText('2 stations')
  await page.getByRole('button', { name: /Bremen/ }).click()
  await expect(status).toHaveText('Station: Bremen')

  // After a drag of 120 pixels Munich answers at its new place only.
  const box = (await map.boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 60)
  await page.mouse.down()
  await page.mouse.move(box.x + 180, box.y + 60, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(200)
  await map.click({ position: { x: munich.x + 120, y: munich.y } })
  await expect(status).toHaveText('Station: Munich')

  await page.mouse.move(2, 2)
  await page.waitForTimeout(200)
  await page.getByRole('button', { name: 'Show the north' }).click()
  await page.waitForTimeout(700)
  // Closer, both have room for a mark of their own.
  const [start, end] = [world(8, 54), world(14, 52)]
  await map.click({
    position: at(
      10,
      53.55,
      { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      Math.min(
        (width - 80) / (end.x - start.x),
        (height - 80) / (end.y - start.y)
      )
    )
  })
  await expect(status).toHaveText('Station: Hamburg')
  expect(errors).toEqual([])
})
