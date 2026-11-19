import { expect, test } from '@playwright/test'

test('successful and rejected batches update the canvas atomically', async ({
  page
}) => {
  await page.goto('/vanilla/batch-mutations/')
  const canvas = page.locator('#graph canvas')
  await expect(canvas).toBeVisible()
  const initial = await canvas.evaluate((element) =>
    (element as HTMLCanvasElement).toDataURL()
  )

  await page.getByRole('button', { name: 'Apply successful batch' }).click()
  await expect(page.locator('#graph')).toHaveAttribute('data-node-count', '3')
  const apply = page.getByRole('button', { name: 'Apply successful batch' })
  await expect(apply).toBeDisabled()
  await expect(page.locator('#batch-help')).toBeVisible()
  await expect(apply).toHaveAccessibleDescription(
    'The successful batch adds its fixture records once. After it commits, reload this example to run it again.'
  )
  await expect(page.locator('#status')).toContainText(
    'Committed 4 operations at version 2'
  )
  await expect
    .poll(() =>
      canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())
    )
    .not.toBe(initial)
  const committed = await canvas.evaluate((element) =>
    (element as HTMLCanvasElement).toDataURL()
  )

  await page.getByRole('button', { name: 'Try rejected batch' }).click()
  await expect(page.locator('#graph')).toHaveAttribute('data-rollback', 'true')
  await expect(apply).toHaveAccessibleDescription(
    'The successful batch adds its fixture records once. After it commits, reload this example to run it again.'
  )
  await expect(page.locator('#status')).toContainText(
    'graph and version are unchanged'
  )
  await page.evaluate(() => new Promise(requestAnimationFrame))
  expect(
    await canvas.evaluate((element) =>
      (element as HTMLCanvasElement).toDataURL()
    )
  ).toBe(committed)
})

test('collection traversal highlights only the direct downstream node on canvas', async ({
  page
}) => {
  await page.goto('/vanilla/batch-mutations/')
  const canvas = page.locator('#graph canvas')
  await expect(canvas).toBeVisible()
  const countPinkPixels = () =>
    canvas.evaluate((element) => {
      const surface = element as HTMLCanvasElement
      const pixels = surface
        .getContext('2d')!
        .getImageData(0, 0, surface.width, surface.height).data
      let count = 0
      for (let index = 0; index < pixels.length; index += 4) {
        if (
          pixels[index] === 219 &&
          pixels[index + 1] === 39 &&
          pixels[index + 2] === 119 &&
          pixels[index + 3] === 255
        )
          count += 1
      }
      return count
    })
  expect(await countPinkPixels()).toBe(0)
  await page.getByRole('button', { name: 'Highlight downstream' }).click()
  await expect(page.locator('#status')).toHaveText(
    'Highlighted worker from API: 1 collection update at version 2.'
  )
  await expect.poll(countPinkPixels).toBeGreaterThan(100)
  // Data added later is visible to a fresh traversal; a second hop is not included.
  await page.getByRole('button', { name: 'Apply successful batch' }).click()
  await page.getByRole('button', { name: 'Highlight downstream' }).click()
  await expect(page.locator('#status')).toHaveText(
    'Highlighted worker from API: 1 collection update at version 4.'
  )
  await expect.poll(countPinkPixels).toBeGreaterThan(100)
})
