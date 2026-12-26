import { expect, test } from '@playwright/test'

test('important-first shows names by priority in an overview', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=overview-names--important-first&viewMode=story'
  )
  const names = page.getByRole('status', { name: 'Names in view' })
  // The names of services with an incident.
  for (const id of [215, 530, 868])
    await expect(names).toContainText(`Service ${id}`)

  await page.getByLabel('Incidents first').uncheck()
  await expect(names).not.toContainText('Service 215')
  // Large services keep their names without any priority.
  await expect(names).toContainText('Service 50')

  const canvas = page
    .getByRole('region', { name: 'Services' })
    .locator('canvas')
    .first()
  /** Pixels in the color of a service with an incident. */
  const redPixels = () =>
    canvas.evaluate((element: HTMLCanvasElement) => {
      const { data } = element
        .getContext('2d')!
        .getImageData(0, 0, element.width, element.height)
      let count = 0
      for (let at = 0; at < data.length; at += 4)
        if (data[at] > 200 && data[at + 1] < 80 && data[at + 2] < 80) count++
      return count
    })
  const usual = await redPixels()
  expect(usual).toBeGreaterThan(0)
  await page.getByLabel('Smallest node').fill('10')
  await expect.poll(redPixels).toBeGreaterThan(2 * usual)
})
