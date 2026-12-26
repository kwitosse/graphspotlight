import { expect, test } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

test('circle-pack arranges the folders again when file sizes change', async ({
  page
}) => {
  await page.goto('/storybook/iframe.html?id=circle-pack--arrange-by-folder')
  const canvas = page
    .getByRole('group', { name: 'Files inside their folders' })
    .locator('canvas')
  await expect(canvas).toBeVisible()
  const bitmap = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  const byLines = await pictureSettled(canvas)
  await page.getByLabel('Equal', { exact: true }).check()
  await expect.poll(bitmap).not.toBe(byLines)
  await page.getByLabel('Lines of code', { exact: true }).check()
  await expect.poll(bitmap).toBe(byLines)
})
