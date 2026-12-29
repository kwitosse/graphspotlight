import { expect, test } from '@playwright/test'

test('leaflet-map: a graph follows Leaflet', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(
    '/storybook/iframe.html?id=leaflet-map--draw-on-leaflet&viewMode=story'
  )
  const map = page.getByRole('region', { name: 'Map of harbors' })
  const status = page.getByRole('status').first()
  await expect(map.locator('canvas')).toHaveCount(1)
  await page.waitForTimeout(300)
  const { width, height } = (await map.boundingBox())!

  // Where a place is on screen in Web Mercator.
  const world = (longitude: number, latitude: number) => ({
    x: longitude / 360,
    y: -Math.atanh(Math.sin((latitude * Math.PI) / 180)) / (2 * Math.PI)
  })
  const at = (
    [longitude, latitude]: [number, number],
    center: [number, number],
    zoom: number
  ) => {
    const place = world(longitude, latitude)
    const middle = world(...center)
    return {
      x: width / 2 + (place.x - middle.x) * 256 * 2 ** zoom,
      y: height / 2 + (place.y - middle.y) * 256 * 2 ** zoom
    }
  }
  const stockholm: [number, number] = [18.07, 59.33]
  await map.click({ position: at(stockholm, [17, 57.5], 5) })
  await expect(status).toHaveText('Harbor: Stockholm')

  await map.getByRole('button', { name: 'Zoom in' }).click()
  await page.waitForTimeout(600)
  const riga: [number, number] = [24.11, 56.95]
  await map.click({ position: at(riga, [17, 57.5], 6) })
  await expect(status).toHaveText('Harbor: Riga')

  await page.mouse.move(2, 2)
  await page.waitForTimeout(200)
  await page.getByRole('button', { name: 'Go to Kiel' }).click()
  await page.waitForTimeout(900)
  await map.click({ position: { x: width / 2, y: height / 2 } })
  await expect(status).toHaveText('Harbor: Kiel')
  expect(errors).toEqual([])
})
