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
